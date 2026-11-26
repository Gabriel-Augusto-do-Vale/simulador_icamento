"""Senhas (Argon2id), tokens JWT de acesso e refresh tokens opacos com rotação."""
import hashlib
import re
import secrets
import threading
import time
import uuid
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError, InvalidHashError

from .config import get_settings
from .crypto import signing_key, verify_key

_ph = PasswordHasher()  # Argon2id com parâmetros padrão recomendados
ALGORITHM = "EdDSA"  # tokens assinados digitalmente com Ed25519 (chave privada só no servidor)
# hash "falso" para gastar o mesmo tempo quando o e-mail não existe (evita enumeração de usuários)
_DUMMY_HASH = _ph.hash(secrets.token_urlsafe(16))


def hash_password(password: str) -> str:
    return _ph.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    try:
        return _ph.verify(password_hash or _DUMMY_HASH, password)
    except (VerificationError, InvalidHashError):
        return False


def password_problems(password: str) -> str | None:
    if len(password) < 10:
        return "A senha deve ter pelo menos 10 caracteres."
    if not re.search(r"[A-Za-z]", password) or not re.search(r"\d", password):
        return "A senha deve conter letras e números."
    if len(password) > 128:
        return "Senha muito longa."
    return None


def create_access_token(user_id: uuid.UUID, token_version: int, role: str) -> str:
    s = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id), "ver": token_version, "role": role, "type": "access",
        "iat": now, "exp": now + timedelta(minutes=s.access_token_minutes),
        "jti": secrets.token_hex(8),
    }
    return jwt.encode(payload, signing_key(), algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict | None:
    try:
        data = jwt.decode(token, verify_key(), algorithms=[ALGORITHM],
                          options={"require": ["exp", "sub", "type"]})
    except jwt.PyJWTError:
        return None
    return data if data.get("type") == "access" else None


def new_refresh_token() -> tuple[str, str]:
    raw = secrets.token_urlsafe(48)
    return raw, hash_token(raw)


def hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


class RateLimiter:
    """Limite simples por chave (ex.: IP) em janela deslizante. Protege contra força bruta."""

    def __init__(self, max_hits: int, window_s: int):
        self.max_hits, self.window = max_hits, window_s
        self._hits: dict[str, deque] = defaultdict(deque)
        self._lock = threading.Lock()

    def hit(self, key: str) -> bool:
        now = time.monotonic()
        with self._lock:
            q = self._hits[key]
            while q and now - q[0] > self.window:
                q.popleft()
            if len(q) >= self.max_hits:
                return False
            q.append(now)
            return True


login_limiter = RateLimiter(max_hits=20, window_s=300)
