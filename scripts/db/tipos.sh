#!/usr/bin/env bash
# Gera src/lib/supabase/tipos.ts a partir do banco da VPS, pelo postgres-meta
# (o mesmo gerador do `supabase gen types typescript`), só com o esquema public.
#
# Uso: scripts/db/tipos.sh

source "$(dirname "$0")/_comum.sh"

# O postgres-meta da VPS está ligado ao banco principal (postgres) e não troca de banco por pedido: com DB_NAME=pdv_teste ele devolveria
# os tipos do banco errado, sem as migrações ainda não aplicadas no principal. Então recusa em vez de gravar tipos enganosos.
# Migração só aplicada no pdv_teste: ajuste src/lib/supabase/tipos.ts à mão (mesmo formato do gerador) e rode este script depois que
# o orquestrador aplicar no principal; a diferença que sobrar é o que o ajuste manual errou.
if [ "$DB_NAME" != "postgres" ]; then
  echo "Recusado: tipos.sh só gera do banco principal (postgres); DB_NAME=$DB_NAME não é suportado pelo postgres-meta da VPS." >&2
  echo "Para wrappers a partir do banco de teste use: DB_NAME=$DB_NAME node scripts/db/gerar-rpc.mjs" >&2
  exit 2
fi

DESTINO="$RAIZ/src/lib/supabase/tipos.ts"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT

ssh "$SSH_HOST" "docker exec $META_CONTAINER node -e \"fetch('http://localhost:8080/generators/typescript?included_schemas=public').then(async r=>{if(!r.ok){console.error('postgres-meta respondeu',r.status,await r.text());process.exit(1)}process.stdout.write(await r.text())})\"" > "$TMP"

if ! grep -q "export type Database" "$TMP"; then
  echo "Saída inesperada do postgres-meta:" >&2
  head -20 "$TMP" >&2
  exit 1
fi

{
  echo "// Gerado a partir do banco pelo pdv-banco (scripts/db/tipos.sh). Não editar à mão."
  echo "// Fonte: postgres-meta da VPS, esquema public."
  echo
  cat "$TMP"
} > "$DESTINO"

echo "Tipos gravados em ${DESTINO#$RAIZ/} ($(wc -l < "$DESTINO" | tr -d ' ') linhas)."
