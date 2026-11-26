from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import current_user
from ..models import User
from ..schemas import UserBrief

router = APIRouter(prefix="/api/users", tags=["usuários"])


@router.get("/lookup", response_model=UserBrief)
def lookup(email: str, _: User = Depends(current_user), db: Session = Depends(get_db)):
    """Busca exata por e-mail (para compartilhar). Não existe listagem aberta de usuários."""
    user = db.scalar(select(User).where(func.lower(User.email) == email.strip().lower()[:254],
                                        User.is_active.is_(True)))
    if not user:
        raise HTTPException(404, "Nenhum usuário ativo com este e-mail.")
    return user
