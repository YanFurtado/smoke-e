#!/usr/bin/env bash
# Aplica na VPS, em ordem, as migrações de supabase/migrations/*.sql ainda não aplicadas.
# Cada arquivo roda numa transação só (psql -1): ou entra inteiro, ou nada muda.
# O registro fica em controle.migracoes (nome, checksum, quando, quem).
#
# Uso:
#   scripts/db/aplicar.sh            aplica as pendentes
#   scripts/db/aplicar.sh --listar   mostra aplicadas e pendentes, sem aplicar
#   scripts/db/aplicar.sh --ate 0400 aplica as pendentes até esse prefixo (inclusive)
#
# Variáveis: SSH_HOST (smokehousevps), DB_CONTAINER (apps_supabase-db-1).
# CHECAR_CORPOS=0 desliga a checagem do corpo das funções na criação (check_function_bodies): só para recriar o banco de teste do zero,
# onde uma migração antiga (0320) declara tipos de tabelas que só nascem numa migração de número maior (0400). Na VPS fica ligada.

source "$(dirname "$0")/_comum.sh"

LISTAR=0
ATE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --listar) LISTAR=1 ;;
    --ate) ATE="$2"; shift ;;
    *) echo "opção desconhecida: $1" >&2; exit 2 ;;
  esac
  shift
done

# Tabela de controle (idempotente). Fica fora do esquema exposto pela API.
psql_remoto <<'SQL'
set client_min_messages = warning;
create schema if not exists controle;
revoke all on schema controle from public;
create table if not exists controle.migracoes (
  nome        text primary key,
  checksum    text not null,
  aplicada_em timestamptz not null default now(),
  aplicada_por text
);
SQL

APLICADAS="$(sql_valor "select nome || '|' || checksum from controle.migracoes order by nome")"

pendentes=()
for f in "$RAIZ"/supabase/migrations/[0-9][0-9][0-9][0-9]_*.sql; do
  [ -e "$f" ] || continue
  nome="$(basename "$f")"
  prefixo="${nome:0:4}"
  soma="$(sha "$f")"
  linha="$(printf '%s\n' "$APLICADAS" | grep -E "^${nome}\|" || true)"
  if [ -n "$linha" ]; then
    antigo="${linha#*|}"
    if [ "$antigo" != "$soma" ]; then
      echo "AVISO: $nome já foi aplicada, mas o arquivo mudou depois (checksum diferente). Crie uma migração nova em vez de editar a antiga." >&2
    fi
    [ $LISTAR -eq 1 ] && echo "aplicada  $nome"
    continue
  fi
  if [ -n "$ATE" ] && [[ "$prefixo" > "$ATE" ]]; then
    [ $LISTAR -eq 1 ] && echo "pendente  $nome (depois de --ate)"
    continue
  fi
  [ $LISTAR -eq 1 ] && echo "pendente  $nome"
  pendentes+=("$f")
done

[ $LISTAR -eq 1 ] && exit 0

if [ ${#pendentes[@]} -eq 0 ]; then
  echo "Nenhuma migração pendente."
  exit 0
fi

quem="${USER:-dev}@$(hostname -s 2>/dev/null || echo maquina)"
for f in "${pendentes[@]}"; do
  nome="$(basename "$f")"
  soma="$(sha "$f")"
  echo "→ aplicando $nome"
  {
    echo "set client_min_messages = warning;"
    [ "${CHECAR_CORPOS:-1}" = "0" ] && echo "set check_function_bodies = off;"
    echo "\\set QUIET on"
    cat "$f"
    echo
    echo "insert into controle.migracoes (nome, checksum, aplicada_por) values ('$nome', '$soma', '$quem');"
  } | psql_remoto -1 -o /dev/null
  echo "  ok"
done

echo "Pronto. Gere os tipos com scripts/db/tipos.sh"
