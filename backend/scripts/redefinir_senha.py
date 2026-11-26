"""Redefine a senha de um usuário direto no banco (para quando ninguém consegue entrar como admin).

Uso com Docker (PowerShell, na pasta do projeto):
    Get-Content backend\\scripts\\redefinir_senha.py | docker compose exec -T api python - EMAIL SENHA_TEMPORARIA

Uso sem Docker (na pasta backend, com o .env configurado):
    python scripts/redefinir_senha.py EMAIL SENHA_TEMPORARIA

A senha informada vira temporária: no próximo login o sistema obriga a trocar.
Também desbloqueia a conta e encerra as sessões abertas desse usuário.
"""
import os
import sys
from datetime import datetime, timezone

sys.path.insert(0, os.getcwd())
if "__file__" in globals():
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import func, select, update  # noqa: E402

from app.db import SessionLocal  # noqa: E402
from app.models import AuditLog, RefreshToken, User  # noqa: E402
from app.security import hash_password, password_problems  # noqa: E402


def main() -> int:
    if len(sys.argv) != 3:
        print("Uso: redefinir_senha.py EMAIL SENHA_TEMPORARIA")
        return 2
    email, senha = sys.argv[1].strip().lower(), sys.argv[2]
    if problema := password_problems(senha):
        print(f"Senha recusada: {problema}")
        return 1
    with SessionLocal() as db:
        user = db.scalar(select(User).where(func.lower(User.email) == email))
        if not user:
            print(f"Nenhum usuário com o e-mail {email}.")
            return 1
        user.password_hash = hash_password(senha)
        user.must_change_password = True
        user.failed_logins = 0
        user.locked_until = None
        user.is_active = True
        user.token_version += 1
        db.execute(update(RefreshToken).where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
                   .values(revoked_at=datetime.now(timezone.utc)))
        db.add(AuditLog(user_id=user.id, action="senha_redefinida_via_script", target=str(user.id)))
        db.commit()
        print(f"Pronto: senha de {user.name} <{user.email}> redefinida e conta desbloqueada. "
              "No próximo login será pedida uma senha nova.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
