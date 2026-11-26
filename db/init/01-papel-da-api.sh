#!/bin/sh
# Executado pelo PostgreSQL só na criação do banco (pasta /docker-entrypoint-initdb.d).
# Cria o papel de MENOR PRIVILÉGIO usado pela API em execução. Os privilégios em cada tabela são
# concedidos pela API na inicialização (app/main.py: APP_GRANTS), depois de criar as tabelas.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
     -v app_user="$APP_DB_USER" -v app_pass="$APP_DB_PASSWORD" -v db="$POSTGRES_DB" <<'EOSQL'
CREATE ROLE :"app_user" LOGIN PASSWORD :'app_pass' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db" TO :"app_user";
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO :"app_user";
EOSQL
