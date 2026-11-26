from functools import lru_cache

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Simulador de Içamento"
    environment: str = "development"  # development | production
    secret_key: str = Field(min_length=32)
    database_url: str = "postgresql+psycopg://guindaste:guindaste@db:5432/guindaste"
    # conexão do dono do banco, usada só na inicialização (criar tabelas, cadastrar tabelas de carga e
    # conceder privilégios). Vazia = usa a mesma DATABASE_URL (SQLite / desenvolvimento).
    migration_database_url: str = ""
    # papel de banco de menor privilégio usado pela API em execução (PostgreSQL)
    app_db_role: str = ""

    # chave AES-256 (32 bytes em base64) para os dados encriptados em repouso; vazia = derivada da SECRET_KEY
    data_encryption_key: str = ""
    # chave privada Ed25519 (PEM) que assina tokens e o histórico; vazia = derivada da SECRET_KEY
    signing_key_file: str = ""
    # WAF da própria API (defesa em profundidade; a borda principal é o nginx)
    waf_enabled: bool = True

    access_token_minutes: int = 15
    refresh_token_days: int = 7
    cookie_secure: bool = True

    # primeiro administrador (criado na primeira inicialização, troca de senha obrigatória)
    admin_email: str = "admin@empresa.com"
    admin_password: str = Field(min_length=10)
    admin_name: str = "Administrador"

    login_max_attempts: int = 5
    login_lock_minutes: int = 15
    cors_origins: list[str] = []
    # quando preenchido, a própria API serve o frontend compilado (modo desktop / .exe, sem nginx)
    frontend_dir: str = ""

    @field_validator("secret_key")
    @classmethod
    def _no_default_secret(cls, v: str) -> str:
        if any(w in v.lower() for w in ("troque", "change", "cole-aqui")):
            raise ValueError("Defina uma SECRET_KEY aleatória (ex.: openssl rand -hex 32).")
        return v


@lru_cache
def get_settings() -> Settings:
    return Settings()
