import unicodedata
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from ..db import get_db
from ..deps import audit, current_user
from ..models import Project, ProjectShare, User
from ..report import build_report
from ..schemas import (ProjectCreateIn, ProjectListItem, ProjectOut, ProjectUpdateIn, ReportIn, SceneIn,
                       ShareIn, ShareOut, ShareUpdateIn, UserBrief)
from .. import history
from ..services import resolve, run_simulation, summary

router = APIRouter(prefix="/api/projects", tags=["projetos"])
NOT_FOUND = HTTPException(404, "Projeto não encontrado.")


def _permission(db: Session, project: Project, user: User) -> str | None:
    if project.owner_id == user.id:
        return "owner"
    share = db.scalar(select(ProjectShare).where(ProjectShare.project_id == project.id,
                                                 ProjectShare.user_id == user.id))
    return share.permission if share else None


def load_with_access(db: Session, project_id: uuid.UUID, user: User, need: str = "view"):
    """Carrega o projeto verificando permissão. Sem acesso => 404 (não revela que o projeto existe)."""
    project = db.get(Project, project_id)
    if not project:
        raise NOT_FOUND
    perm = _permission(db, project, user)
    if perm is None:
        raise NOT_FOUND
    rank = {"view": 0, "edit": 1, "owner": 2}
    if rank[perm] < rank[need]:
        raise HTTPException(403, "Você não tem permissão para esta ação neste projeto."
                            if need != "owner" else "Apenas o dono do projeto pode fazer isso.")
    return project, perm


def _item(p: Project, perm: str, cls=ProjectListItem):
    data = dict(id=p.id, name=p.name, description=p.description, crane_model_id=p.crane_model_id,
                config_id=p.config_id, owner=UserBrief.model_validate(p.owner), my_permission=perm,
                result_summary=p.result_summary, shared_count=len(p.shares), updated_at=p.updated_at,
                updated_by=UserBrief.model_validate(p.updated_by) if p.updated_by else None)
    if cls is ProjectOut:
        data.update(scene=SceneIn.model_validate(p.scene), version=p.version, created_at=p.created_at)
    return cls(**data)


@router.get("", response_model=list[ProjectListItem])
def list_projects(scope: str = "mine", q: str = "", user: User = Depends(current_user),
                  db: Session = Depends(get_db)):
    stmt = select(Project).options(selectinload(Project.shares)).order_by(Project.updated_at.desc())
    if scope == "shared":
        stmt = stmt.join(ProjectShare, ProjectShare.project_id == Project.id).where(ProjectShare.user_id == user.id)
    else:
        stmt = stmt.where(Project.owner_id == user.id)
    if q.strip():
        like = f"%{q.strip()[:100]}%"
        stmt = stmt.where(or_(Project.name.ilike(like), Project.description.ilike(like)))
    out = []
    for p in db.scalars(stmt).unique().all():
        perm = "owner" if p.owner_id == user.id else next(s.permission for s in p.shares if s.user_id == user.id)
        out.append(_item(p, perm))
    return out


@router.post("", response_model=ProjectOut, status_code=201)
def create_project(data: ProjectCreateIn, request: Request, user: User = Depends(current_user),
                   db: Session = Depends(get_db)):
    resolve(db, data.crane_model_id, data.config_id)
    result = run_simulation(db, data.crane_model_id, data.config_id, data.scene, with_map=False)
    p = Project(owner_id=user.id, name=data.name.strip(), description=data.description,
                crane_model_id=data.crane_model_id, config_id=data.config_id,
                scene=data.scene.model_dump(), result_summary=summary(result), updated_by_id=user.id)
    db.add(p)
    db.flush()
    history.record(db, p, user, "criacao", result)
    audit(db, request, user.id, "projeto_criado", str(p.id))
    db.commit()
    db.refresh(p)
    return _item(p, "owner", ProjectOut)


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(project_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p, perm = load_with_access(db, project_id, user)
    return _item(p, perm, ProjectOut)


@router.put("/{project_id}", response_model=ProjectOut)
def update_project(project_id: uuid.UUID, data: ProjectUpdateIn, request: Request,
                   user: User = Depends(current_user), db: Session = Depends(get_db)):
    p, perm = load_with_access(db, project_id, user, need="edit")
    if data.version != p.version:
        who = p.updated_by.name if p.updated_by else "outro usuário"
        raise HTTPException(409, f"Este projeto foi alterado por {who} enquanto você editava. "
                                 "Recarregue para ver a versão mais recente.")
    for field in ("name", "description", "crane_model_id", "config_id"):
        if (v := getattr(data, field)) is not None:
            setattr(p, field, v.strip() if field == "name" else v)
    if data.scene is not None:
        p.scene = data.scene.model_dump()
    resolve(db, p.crane_model_id, p.config_id)
    result = run_simulation(db, p.crane_model_id, p.config_id, SceneIn.model_validate(p.scene), with_map=False)
    p.result_summary = summary(result)
    p.version += 1
    p.updated_at = datetime.now(timezone.utc)
    p.updated_by_id = user.id
    history.record(db, p, user, "salvamento", result)
    audit(db, request, user.id, "projeto_salvo", str(p.id), {"versao": p.version})
    db.commit()
    db.refresh(p)
    return _item(p, perm, ProjectOut)


@router.delete("/{project_id}", status_code=204)
def delete_project(project_id: uuid.UUID, request: Request, user: User = Depends(current_user),
                   db: Session = Depends(get_db)):
    p, _ = load_with_access(db, project_id, user, need="owner")
    audit(db, request, user.id, "projeto_excluido", str(p.id), {"nome": p.name})
    db.delete(p)
    db.commit()
    return Response(status_code=204)


@router.post("/{project_id}/duplicate", response_model=ProjectOut, status_code=201)
def duplicate_project(project_id: uuid.UUID, request: Request, user: User = Depends(current_user),
                      db: Session = Depends(get_db)):
    src, _ = load_with_access(db, project_id, user)
    p = Project(owner_id=user.id, name=f"Cópia de {src.name}"[:150], description=src.description,
                crane_model_id=src.crane_model_id, config_id=src.config_id, scene=src.scene,
                result_summary=src.result_summary, updated_by_id=user.id)
    db.add(p)
    db.flush()
    audit(db, request, user.id, "projeto_duplicado", str(p.id), {"origem": str(src.id)})
    db.commit()
    db.refresh(p)
    return _item(p, "owner", ProjectOut)


# ------------------------------------------------------------------ compartilhamento

@router.get("/{project_id}/shares", response_model=list[ShareOut])
def list_shares(project_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p, _ = load_with_access(db, project_id, user)
    return sorted(p.shares, key=lambda s: s.user.name.lower())


@router.post("/{project_id}/shares", response_model=ShareOut, status_code=201)
def add_share(project_id: uuid.UUID, data: ShareIn, request: Request, user: User = Depends(current_user),
              db: Session = Depends(get_db)):
    p, _ = load_with_access(db, project_id, user, need="owner")
    target = db.scalar(select(User).where(func.lower(User.email) == data.email.lower(), User.is_active.is_(True)))
    if not target:
        raise HTTPException(404, "Nenhum usuário ativo com este e-mail.")
    if target.id == user.id:
        raise HTTPException(400, "Você já é o dono deste projeto.")
    share = db.scalar(select(ProjectShare).where(ProjectShare.project_id == p.id,
                                                 ProjectShare.user_id == target.id))
    if share:
        share.permission = data.permission
    else:
        share = ProjectShare(project_id=p.id, user_id=target.id, permission=data.permission)
        db.add(share)
    audit(db, request, user.id, "projeto_compartilhado", str(p.id),
          {"com": target.email, "permissao": data.permission})
    db.commit()
    db.refresh(share)
    return share


@router.patch("/{project_id}/shares/{user_id}", response_model=ShareOut)
def update_share(project_id: uuid.UUID, user_id: uuid.UUID, data: ShareUpdateIn, request: Request,
                 user: User = Depends(current_user), db: Session = Depends(get_db)):
    p, _ = load_with_access(db, project_id, user, need="owner")
    share = db.scalar(select(ProjectShare).where(ProjectShare.project_id == p.id, ProjectShare.user_id == user_id))
    if not share:
        raise HTTPException(404, "Compartilhamento não encontrado.")
    share.permission = data.permission
    audit(db, request, user.id, "permissao_alterada", str(p.id), {"usuario": str(user_id), "permissao": data.permission})
    db.commit()
    return share


@router.delete("/{project_id}/shares/{user_id}", status_code=204)
def remove_share(project_id: uuid.UUID, user_id: uuid.UUID, request: Request,
                 user: User = Depends(current_user), db: Session = Depends(get_db)):
    # o dono remove qualquer pessoa; quem recebeu pode remover a si mesmo ("sair do projeto")
    p, perm = load_with_access(db, project_id, user)
    if perm != "owner" and user_id != user.id:
        raise HTTPException(403, "Apenas o dono do projeto pode remover pessoas.")
    share = db.scalar(select(ProjectShare).where(ProjectShare.project_id == p.id, ProjectShare.user_id == user_id))
    if not share:
        raise HTTPException(404, "Compartilhamento não encontrado.")
    db.delete(share)
    audit(db, request, user.id, "compartilhamento_removido", str(p.id), {"usuario": str(user_id)})
    db.commit()
    return Response(status_code=204)


# ------------------------------------------------------------------ relatório PDF

@router.post("/{project_id}/report")
def report(project_id: uuid.UUID, data: ReportIn, request: Request, user: User = Depends(current_user),
           db: Session = Depends(get_db)):
    p, _ = load_with_access(db, project_id, user)
    model, cfg = resolve(db, p.crane_model_id, p.config_id)
    scene = SceneIn.model_validate(p.scene)
    result = run_simulation(db, p.crane_model_id, p.config_id, scene, with_map=False)
    rec = history.record(db, p, user, "relatorio", result)
    pdf = build_report(p, model, cfg, scene, result, user, data.snapshot_png, rec)
    audit(db, request, user.id, "relatorio_gerado", str(p.id))
    db.commit()
    ascii_name = unicodedata.normalize("NFKD", p.name).encode("ascii", "ignore").decode()
    safe = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in ascii_name)[:60] or "projeto"
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="plano-icamento-{safe}.pdf"'})


# ------------------------------------------------------------------ histórico de simulações

@router.get("/{project_id}/history")
def project_history(project_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Registros do histórico deste projeto (decifrados), com a conferência de hash e assinatura de cada um."""
    p, _ = load_with_access(db, project_id, user)
    return history.list_for_project(db, p.id)
