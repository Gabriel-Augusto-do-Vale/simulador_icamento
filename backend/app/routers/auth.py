from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from ..config import get_settings
from ..crypto import public_key_pem
from ..db import get_db
from ..deps import audit, client_ip, current_user_allow_pwd_change
from ..models import RefreshToken, User
from ..schemas import ChangePasswordIn, LoginIn, TokenOut, UserOut
from ..security import (create_access_token, hash_password, hash_token, login_limiter, new_refresh_token,
                        password_problems, verify_password)

router = APIRouter(prefix="/api/auth", tags=["auth"])
COOKIE = "rt"
COOKIE_PATH = "/api/auth"
INVALID = HTTPException(status.HTTP_401_UNAUTHORIZED, "E-mail ou senha inválidos.")


def _utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _issue(db: Session, response: Response, request: Request, user: User) -> TokenOut:
    s = get_settings()
    raw, digest = new_refresh_token()
    db.add(RefreshToken(user_id=user.id, token_hash=digest,
                        expires_at=datetime.now(timezone.utc) + timedelta(days=s.refresh_token_days),
                        user_agent=(request.headers.get("user-agent") or "")[:255]))
    response.set_cookie(COOKIE, raw, httponly=True, secure=s.cookie_secure, samesite="strict",
                        path=COOKIE_PATH, max_age=s.refresh_token_days * 86400)
    return TokenOut(access_token=create_access_token(user.id, user.token_version, user.role),
                    expires_in=s.access_token_minutes * 60, user=UserOut.model_validate(user))


def revoke_all(db: Session, user_id) -> None:
    db.execute(update(RefreshToken).where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
               .values(revoked_at=datetime.now(timezone.utc)))


@router.post("/login", response_model=TokenOut)
def login(data: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    s = get_settings()
    if not login_limiter.hit(client_ip(request)):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Muitas tentativas. Aguarde alguns minutos.")
    user = db.scalar(select(User).where(func.lower(User.email) == data.email.lower()))
    now = datetime.now(timezone.utc)
    if user and user.locked_until and _utc(user.locked_until) > now:
        verify_password(data.password, None)
        raise HTTPException(status.HTTP_423_LOCKED, "Conta temporariamente bloqueada por tentativas inválidas.")
    ok = verify_password(data.password, user.password_hash if user else None)
    if not user or not ok or not user.is_active:
        if user:
            user.failed_logins += 1
            if user.failed_logins >= s.login_max_attempts:
                user.locked_until = now + timedelta(minutes=s.login_lock_minutes)
                user.failed_logins = 0
            audit(db, request, user.id, "login_falhou")
            db.commit()
        raise INVALID
    user.failed_logins, user.locked_until, user.last_login_at = 0, None, now
    out = _issue(db, response, request, user)
    audit(db, request, user.id, "login")
    db.commit()
    return out


@router.post("/refresh", response_model=TokenOut)
def refresh(request: Request, response: Response, db: Session = Depends(get_db)):
    raw = request.cookies.get(COOKIE)
    if not raw:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sessão expirada.")
    tok = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(raw)))
    now = datetime.now(timezone.utc)
    if not tok:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sessão expirada.")
    if tok.revoked_at is not None:
        # token já usado => possível roubo de sessão: derruba todas as sessões do usuário
        revoke_all(db, tok.user_id)
        audit(db, request, tok.user_id, "refresh_reutilizado")
        db.commit()
        response.delete_cookie(COOKIE, path=COOKIE_PATH)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sessão expirada.")
    user = db.get(User, tok.user_id)
    if _utc(tok.expires_at) < now or not user or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sessão expirada.")
    tok.revoked_at = now  # rotação: cada refresh token só vale uma vez
    out = _issue(db, response, request, user)
    db.commit()
    return out


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    raw = request.cookies.get(COOKIE)
    if raw:
        tok = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(raw)))
        if tok and not tok.revoked_at:
            tok.revoked_at = datetime.now(timezone.utc)
            audit(db, request, tok.user_id, "logout")
            db.commit()
    response.delete_cookie(COOKIE, path=COOKIE_PATH)
    response.status_code = 204
    return response


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user_allow_pwd_change)):
    return user


@router.post("/change-password", response_model=TokenOut)
def change_password(data: ChangePasswordIn, request: Request, response: Response,
                    user: User = Depends(current_user_allow_pwd_change), db: Session = Depends(get_db)):
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Senha atual incorreta.")
    if problem := password_problems(data.new_password):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, problem)
    if data.new_password == data.current_password:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "A nova senha deve ser diferente da atual.")
    user.password_hash = hash_password(data.new_password)
    user.must_change_password = False
    user.token_version += 1  # invalida tokens de acesso emitidos antes
    revoke_all(db, user.id)
    out = _issue(db, response, request, user)
    audit(db, request, user.id, "senha_alterada")
    db.commit()
    return out


@router.get("/public-key")
def public_key():
    """Chave pública Ed25519 que verifica a assinatura dos tokens de sessão e do histórico de simulações."""
    return {"algorithm": "Ed25519", "public_key_pem": public_key_pem()}
