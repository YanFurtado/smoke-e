#!/usr/bin/env bash
# Recria o banco de testes (padrão pdv_teste) no mesmo Postgres da VPS: drop + create, esquema auth mínimo, extensões,
# pgTAP, todas as migrações e os dados de teste (BD-08). É onde rodam os testes com duas sessões (200 finalizações
# concorrentes do BD-04, reserva entre terminais). Nunca mexe no banco postgres (produção).
#
# O que o pdv_teste tem de diferente do banco real:
#  - roles anon, authenticated, service_role: são do cluster, já existem;
#  - auth: esquema mínimo criado aqui (auth.users com id, email, encrypted_password, raw_user_meta_data; auth.uid(), auth.role(), auth.jwt()).
#    Os testes simulam o usuário com: set local request.jwt.claims = '{"sub": "<auth_id>", "role": "authenticated"}';
#  - pg_cron: não existe (só no banco postgres); o job da meia-noite é testado chamando interno.fechar_caixas_meia_noite();
#  - Realtime: a publicação supabase_realtime é criada vazia de serviço (sem o servidor Realtime ligado a ele);
#  - search_path do banco inclui o esquema extensions (pgTAP: plan(), ok(), is() sem prefixo).
#
# Uso: scripts/db/recriar-teste.sh            (DB_TESTE=pdv_teste por padrão)

source "$(dirname "$0")/_comum.sh"

DB_TESTE="${DB_TESTE:-pdv_teste}"
if [ "$DB_TESTE" = "postgres" ] || [ -z "$DB_TESTE" ]; then
  echo "Recusado: o banco de teste não pode ser o postgres." >&2
  exit 2
fi

echo "→ recriando $DB_TESTE"
printf '%s\n' "drop database if exists $DB_TESTE with (force);" "create database $DB_TESTE;" | DB_NAME=postgres psql_remoto

DB_NAME="$DB_TESTE" psql_remoto <<SQL
set client_min_messages = warning;
alter database $DB_TESTE set search_path = "\$user", public, extensions;
create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role;
create extension if not exists pgtap with schema extensions;

create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role;
create table if not exists auth.users (
  id                 uuid primary key default gen_random_uuid(),
  email              text unique,
  encrypted_password text,
  raw_user_meta_data jsonb not null default '{}',
  created_at         timestamptz not null default now()
);
create or replace function auth.uid() returns uuid language sql stable as \$\$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid
\$\$;
create or replace function auth.role() returns text language sql stable as \$\$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'))
\$\$;
create or replace function auth.jwt() returns jsonb language sql stable as \$\$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
\$\$;
grant execute on all functions in schema auth to anon, authenticated, service_role;
SQL

DB_NAME="$DB_TESTE" CHECAR_CORPOS=0 "$RAIZ/scripts/db/aplicar.sh"
echo "→ dados de teste"
DB_NAME="$DB_TESTE" "$RAIZ/scripts/db/semear.sh" | tail -8
echo "Pronto: $DB_TESTE recriado. Testes: PDV_DB=$DB_TESTE (tests/rpc/executar.ts) ou DB_NAME=$DB_TESTE scripts/db/sql.sh arquivo.sql"
