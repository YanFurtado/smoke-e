#!/usr/bin/env bash
# Funções comuns aos scripts de banco. Não rode direto: é carregado pelos outros scripts.
# O banco é o Supabase self-hosted da VPS (Easypanel). Não há psql na máquina dos devs:
# tudo passa por ssh + docker exec no container do Postgres.

set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SSH_HOST="${SSH_HOST:-smokehousevps}"
DB_CONTAINER="${DB_CONTAINER:-apps_supabase-db-1}"
META_CONTAINER="${META_CONTAINER:-apps_supabase-meta-1}"
DB_USER="${DB_USER:-postgres}"
DB_NAME="${DB_NAME:-postgres}"

# psql_remoto [opções do psql]  < arquivo.sql
psql_remoto() {
  ssh "$SSH_HOST" "docker exec -i $DB_CONTAINER psql -U $DB_USER -d $DB_NAME -v ON_ERROR_STOP=1 -X -q $*"
}

# sql_valor "select ..."  -> imprime o resultado sem cabeçalho
sql_valor() {
  printf '%s\n' "$1" | psql_remoto -At
}

sha() {
  if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | cut -d' ' -f1; else sha256sum "$1" | cut -d' ' -f1; fi
}
