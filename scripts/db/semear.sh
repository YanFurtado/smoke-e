#!/usr/bin/env bash
# Grava os dados de teste (BD-08) no banco: usuários de teste (senha local), produtos, clientes, vendas de 01/08/2026 até agora,
# títulos vencidos e em dia, pedidos do site. Tudo numa transação; recusa se já houver dados de teste.
# As senhas e PINs vêm de supabase/seed/usuarios-teste.md (gerado por scripts/db/usuarios-teste.mjs).
#
# Uso:
#   scripts/db/semear.sh            grava no banco padrão (postgres)
#   scripts/db/semear.sh --limpar   apaga só os dados de teste (supabase/seed/limpar.sql)
#   DB_NAME=pdv_teste scripts/db/semear.sh

source "$(dirname "$0")/_comum.sh"

if [ "${1:-}" = "--limpar" ]; then
  psql_remoto -1 < "$RAIZ/supabase/seed/limpar.sql"
  exit 0
fi

MD="$RAIZ/supabase/seed/usuarios-teste.md"
[ -f "$MD" ] || node "$RAIZ/scripts/db/usuarios-teste.mjs"

{
  echo "create temp table seed_senhas (login text primary key, senha text not null) on commit drop;"
  echo "create temp table seed_pins (slug text primary key, pin text not null) on commit drop;"
  grep -E '^\| `[^`]+` \|.*@teste\.smokehouse\.local' "$MD" | sed -E 's/^\| `([^`]+)` \|.*\| `([0-9]+)` \|$/insert into seed_senhas values (\x27\1\x27, \x27\2\x27);/'
  grep -E '^\| colaborador `' "$MD" | sed -E 's/^\| colaborador `([^`]+)` \|.*\| `([0-9]+)` \|$/insert into seed_pins values (\x27\1\x27, \x27\2\x27);/'
  cat "$RAIZ"/supabase/seed/[0-9][0-9][0-9][0-9]_*.sql
} | psql_remoto -1
