from contextlib import asynccontextmanager
from pathlib import Path

import re

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func, make_url, select, text
from sqlalchemy.orm import sessionmaker

from .config import get_settings
from .db import Base, engine, make_engine
from .engine.charts import load_models
from .engine.registry import register_catalog
from .models import User
from .routers import admin, auth, cranes, projects, users
from .security import hash_password
from .waf import waf_middleware

# privilégios do papel da API (PostgreSQL): o histórico, o registro de atividades e as tabelas de carga
# não podem ser alterados nem apagados pela aplicação em execução
APP_GRANTS = {
    "SELECT, INSERT, UPDATE, DELETE": ["users", "refresh_tokens", "projects", "project_shares"],
    "SELECT, INSERT": ["audit_logs", "simulation_history"],
    "SELECT": ["crane_models", "crane_configurations", "load_charts"],
}


def _grant_app_role(conn, role: str) -> None:
    if not re.fullmatch(r"[a-z_][a-z0-9_]{0,62}", role):
        raise ValueError("APP_DB_ROLE inválido.")
    # banco criado antes desta versão: o script de db/init não rodou, então o papel é criado aqui
    if not conn.execute(text("SELECT 1 FROM pg_roles WHERE rolname = :r"), {"r": role}).scalar():
        url = make_url(get_settings().database_url)
        pwd = (url.password or "").replace("'", "''")
        conn.execute(text(f"CREATE ROLE {role} LOGIN PASSWORD '{pwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE"))
        conn.execute(text(f'GRANT CONNECT ON DATABASE "{url.database}" TO {role}'))
    conn.execute(text("REVOKE CREATE ON SCHEMA public FROM PUBLIC"))
    conn.execute(text(f"GRANT USAGE ON SCHEMA public TO {role}"))
    for privs, tables in APP_GRANTS.items():
        names = ", ".join(tables)
        conn.execute(text(f"REVOKE ALL ON {names} FROM {role}"))
        conn.execute(text(f"GRANT {privs} ON {names} TO {role}"))
    conn.execute(text(f"GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO {role}"))


def init_db() -> None:
    """Cria as tabelas, cadastra as tabelas de carga (com SHA-256) e o primeiro administrador.

    Roda com a conexão do dono do banco (MIGRATION_DATABASE_URL); a API em execução usa um papel
    de menor privilégio (DATABASE_URL / APP_DB_ROLE).
    """
    s = get_settings()
    owner = make_engine(s.migration_database_url) if s.migration_database_url else engine
    Base.metadata.create_all(owner)
    with sessionmaker(bind=owner, expire_on_commit=False)() as db:
        register_catalog(db)
        if not db.scalar(select(func.count()).select_from(User).where(User.role == "admin")):
            db.add(User(email=s.admin_email.lower(), name=s.admin_name, role="admin",
                        password_hash=hash_password(s.admin_password), must_change_password=True))
            db.commit()
    if s.app_db_role and owner.dialect.name == "postgresql":
        with owner.begin() as conn:
            _grant_app_role(conn, s.app_db_role)
    if owner is not engine:
        owner.dispose()


@asynccontextmanager
async def lifespan(_: FastAPI):
    load_models()  # valida a estrutura dos arquivos de tabela antes do cadastro
    init_db()
    yield


settings = get_settings()
dev = settings.environment != "production"
app = FastAPI(title=settings.app_name, lifespan=lifespan,
              docs_url="/api/docs" if dev else None, redoc_url=None,
              openapi_url="/api/openapi.json" if dev else None)

if settings.cors_origins:
    app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_credentials=True,
                       allow_methods=["*"], allow_headers=["*"])


if settings.waf_enabled:
    app.middleware("http")(waf_middleware)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("Cache-Control", "no-store")
    if request.headers.get("x-forwarded-proto") == "https" or request.url.scheme == "https":
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    if settings.frontend_dir and not request.url.path.startswith("/api/"):
        # mesma política que o nginx aplica no modo servidor
        response.headers.setdefault("Content-Security-Policy", CSP)
    return response


for r in (auth.router, admin.router, users.router, cranes.router, projects.router):
    app.include_router(r)


@app.get("/api/health")
def health():
    return {"status": "ok", "app": "simulador-icamento"}


CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
       "connect-src 'self'; worker-src 'self' blob:; font-src 'self' data:; frame-ancestors 'none'; "
       "base-uri 'self'; form-action 'self'")

if settings.frontend_dir:
    _dist = Path(settings.frontend_dir).resolve()

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        """Serve os arquivos do React; rotas desconhecidas devolvem o index.html (SPA)."""
        if full_path.startswith("api/"):
            raise HTTPException(404, "Não encontrado.")
        target = (_dist / full_path).resolve()
        if full_path and target.is_file() and _dist in target.parents:
            return FileResponse(target)
        return FileResponse(_dist / "index.html")
