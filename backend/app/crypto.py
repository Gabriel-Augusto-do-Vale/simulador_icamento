"""Criptografia do sistema.

* AES-256-GCM (simétrica) para a encriptação em repouso do histórico de simulações;
* Ed25519 (assimétrica) para a assinatura digital dos tokens de sessão e dos registros do histórico;
* SHA-256 para a integridade das tabelas de carga e o encadeamento do histórico.

As chaves podem ser informadas explicitamente (DATA_ENCRYPTION_KEY e SIGNING_KEY_FILE). Se não forem,
são derivadas da SECRET_KEY com HKDF-SHA256, com rótulos diferentes para cada finalidade.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
from functools import lru_cache
from pathlib import Path

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.exceptions import InvalidSignature, InvalidTag

from .config import get_settings

GENESIS = "0" * 64


def canonical_json(obj) -> bytes:
    """Serialização determinística (mesma entrada => mesmos bytes => mesmo hash)."""
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str).encode()


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _derive(label: bytes) -> bytes:
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=b"simulador-icamento",
                info=label).derive(get_settings().secret_key.encode())


# ---------------------------------------------------------------- AES-256-GCM
@lru_cache
def _aes() -> AESGCM:
    raw = get_settings().data_encryption_key
    key = base64.b64decode(raw) if raw else _derive(b"aes-256-gcm/historico")
    if len(key) != 32:
        raise ValueError("DATA_ENCRYPTION_KEY deve ter 32 bytes em base64 (AES-256).")
    return AESGCM(key)


def encrypt(plaintext: bytes, aad: bytes = b"") -> str:
    nonce = os.urandom(12)
    return base64.b64encode(nonce + _aes().encrypt(nonce, plaintext, aad)).decode()


def decrypt(token: str, aad: bytes = b"") -> bytes | None:
    try:
        raw = base64.b64decode(token)
        return _aes().decrypt(raw[:12], raw[12:], aad)
    except (InvalidTag, ValueError):
        return None


# ---------------------------------------------------------------- Ed25519
@lru_cache
def signing_key() -> Ed25519PrivateKey:
    path = get_settings().signing_key_file
    if path and Path(path).is_file():
        key = serialization.load_pem_private_key(Path(path).read_bytes(), password=None)
        if not isinstance(key, Ed25519PrivateKey):
            raise ValueError("SIGNING_KEY_FILE deve conter uma chave privada Ed25519 (PEM).")
        return key
    return Ed25519PrivateKey.from_private_bytes(_derive(b"ed25519/assinatura"))


@lru_cache
def verify_key() -> Ed25519PublicKey:
    return signing_key().public_key()


def public_key_pem() -> str:
    return verify_key().public_bytes(serialization.Encoding.PEM,
                                     serialization.PublicFormat.SubjectPublicKeyInfo).decode()


def sign(data: bytes) -> str:
    return base64.b64encode(signing_key().sign(data)).decode()


def verify_signature(data: bytes, signature: str) -> bool:
    try:
        verify_key().verify(base64.b64decode(signature), data)
        return True
    except (InvalidSignature, ValueError):
        return False
