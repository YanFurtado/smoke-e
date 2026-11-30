#!/usr/bin/env bash
# Roda um arquivo SQL (ou o stdin) no banco da VPS, como postgres.
# Para testes, envolva o arquivo em begin; ... rollback;
#
# Uso:
#   scripts/db/sql.sh arquivo.sql
#   echo "select agora();" | scripts/db/sql.sh

source "$(dirname "$0")/_comum.sh"

if [ $# -ge 1 ]; then
  psql_remoto < "$1"
else
  psql_remoto
fi
