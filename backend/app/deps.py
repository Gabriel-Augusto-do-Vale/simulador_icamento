import uuid

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .db import get_db
from .models import AuditLog, User
from .security import decode_access_token

bearer = HTTPBearer(auto_error=False)

UNAUTHORIZED = HTTPException(status.HTTP_401_UNAUTHORIZED, "Sessão inválida ou expirada.",
                             headers={"WWW-Authenticate": "Bearer"})


def current_user_allow_pwd_change(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)
) -> User:
    if not creds:
        raise UNAUTHORIZED
    data = decode_access_token(creds.credentials)
    if not data:
        raise UNAUTHORIZED
    try:
        user = db.get(User, uuid.UUID(data["sub"]))
    except ValueError:
        raise UNAUTHORIZED
    # usuário desativado ou senha trocada/resetada => tokens antigos deixam de valer na hora
    if not user or not user.is_active or user.token_version != data.get("ver"):
        raise UNAUTHORIZED
    return user


def current_user(user: User = Depends(current_user_allow_pwd_change)) -> User:
    if user.must_change_password:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Troque sua senha para continuar.")
    return user


def require_admin(user: User = Depends(current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Acesso restrito a administradores.")
    return user


def client_ip(request: Request) -> str:
    # atrás do nginx do docker-compose, o IP real vem em X-Real-IP
    return request.headers.get("x-real-ip") or (request.client.host if request.client else "?")


def audit(db: Session, request: Request | None, user_id, action: str, target: str | None = None,
          details: dict | None = None) -> None:
    db.add(AuditLog(user_id=user_id, action=action, target=target,
                    ip=client_ip(request) if request else None, details=details))
