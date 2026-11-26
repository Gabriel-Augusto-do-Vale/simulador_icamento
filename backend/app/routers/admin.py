import uuid

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import audit, require_admin
from .. import history
from ..engine.registry import integrity_report
from ..models import AuditLog, User
from ..schemas import ResetPasswordIn, UserCreateIn, UserOut, UserUpdateIn
from ..security import hash_password, password_problems
from .auth import revoke_all

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/users", response_model=list[UserOut])
def list_users(_: User = Depends(require_admin), db: Session = Depends(get_db)):
    return db.scalars(select(User).order_by(User.name)).all()


@router.post("/users", response_model=UserOut, status_code=201)
def create_user(data: UserCreateIn, request: Request, admin: User = Depends(require_admin),
                db: Session = Depends(get_db)):
    if db.scalar(select(User).where(func.lower(User.email) == data.email.lower())):
        raise HTTPException(409, "Já existe um usuário com este e-mail.")
    if problem := password_problems(data.temporary_password):
        raise HTTPException(400, problem)
    user = User(email=data.email.lower(), name=data.name.strip(), role=data.role,
                password_hash=hash_password(data.temporary_password), must_change_password=True)
    db.add(user)
    db.flush()
    audit(db, request, admin.id, "usuario_criado", str(user.id), {"email": user.email, "role": user.role})
    db.commit()
    return user


def _get(db: Session, user_id: uuid.UUID) -> User:
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "Usuário não encontrado.")
    return user


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(user_id: uuid.UUID, data: UserUpdateIn, request: Request,
                admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    user = _get(db, user_id)
    if user.id == admin.id and (data.is_active is False or data.role == "user"):
        raise HTTPException(400, "Você não pode desativar ou rebaixar a si mesmo.")
    changes = data.model_dump(exclude_none=True)
    for k, v in changes.items():
        setattr(user, k, v)
    if data.is_active is False or data.role is not None:
        user.token_version += 1  # efeito imediato nas sessões abertas
        revoke_all(db, user.id)
    audit(db, request, admin.id, "usuario_alterado", str(user.id), changes)
    db.commit()
    return user


@router.post("/users/{user_id}/reset-password", response_model=UserOut)
def reset_password(user_id: uuid.UUID, data: ResetPasswordIn, request: Request,
                   admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    user = _get(db, user_id)
    if problem := password_problems(data.temporary_password):
        raise HTTPException(400, problem)
    user.password_hash = hash_password(data.temporary_password)
    user.must_change_password = True
    user.failed_logins, user.locked_until = 0, None
    user.token_version += 1
    revoke_all(db, user.id)
    audit(db, request, admin.id, "senha_resetada", str(user.id))
    db.commit()
    return user


@router.get("/audit")
def audit_log(limit: int = 100, _: User = Depends(require_admin), db: Session = Depends(get_db)):
    limit = max(1, min(limit, 500))
    rows = db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(limit)).all()
    names = {u.id: u.name for u in db.scalars(select(User)).all()}
    return [{"id": r.id, "user": names.get(r.user_id), "action": r.action, "target": r.target,
             "ip": r.ip, "details": r.details, "created_at": r.created_at} for r in rows]


@router.get("/integrity")
def integrity(request: Request, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Confere agora o SHA-256 de todas as tabelas de carga e a cadeia do histórico de simulações."""
    tables = integrity_report(db)
    chain = history.verify_chain(db)
    audit(db, request, admin.id, "integridade_verificada", None,
          {"tabelas_ok": sum(t["ok"] for t in tables), "tabelas": len(tables), "historico_ok": chain["ok"]})
    db.commit()
    return {"tables": tables, "history": chain}
