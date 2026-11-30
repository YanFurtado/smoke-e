#!/usr/bin/env bash
# Roda um arquivo SQL (ou o stdin) no banco da VPS, como postgres.
# Para testes, envolva o arquivo em begin; ... rollback;
#
# Uso:
#   scripts/db/sql.sh arquivo.sql [opções do psql]
#   echo "select agora();" | scripts/db/sql.sh [opções do psql]   (ex.: -At)

source "$(dirname "$0")/_comum.sh"

if [ $# -ge 1 ] && [ -f "$1" ]; then
  f="$1"; shift
  psql_remoto "$@" < "$f"
else
  psql_remoto "$@"
fi
