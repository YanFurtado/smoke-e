-- 0001 · Base: extensões, fuso, relógio controlável, utilitários e regras de acesso às funções.
--
-- Faixas de numeração das migrações (uma por área, para instâncias paralelas não colidirem):
--   0001-0099 base            0500 clientes        0900 loja (e-commerce)
--   0100 empresa e acesso     0600 prazo           0950 retaguarda (chamados, integrações, backup)
--   0200 produtos e estoque   0700 financeiro      0990 tempo real e agendamentos
--   0300 vendas               0800 fiscal
--   0400 caixa
-- Funções PL/pgSQL podem citar tabelas de faixas posteriores (o corpo só é checado ao rodar).

-- Extensões ---------------------------------------------------------------
create extension if not exists pgcrypto with schema extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;
-- pg_cron só existe no banco configurado em cron.database_name (postgres); no pdv_teste fica sem.
do $do$
begin
  if current_database() = coalesce(nullif(current_setting('cron.database_name', true), ''), 'postgres') then
    create extension if not exists pg_cron;
  end if;
end
$do$;

-- Fuso do banco (as regras de data usam America/Recife explicitamente; isto é para leitura humana).
do $do$ begin execute format('alter database %I set timezone to %L', current_database(), 'America/Recife'); end $do$;

-- Esquema interno: funções auxiliares e tabelas que a API não expõe.
create schema if not exists interno;
revoke all on schema interno from public;
grant usage on schema interno to authenticated, service_role;

-- Relógio ------------------------------------------------------------------
-- Toda regra de data e prazo usa agora(), nunca now() direto.
-- Nos testes: set local app.agora = '2026-11-30 23:59:00-03';
create or replace function public.agora()
returns timestamptz
language sql stable
set search_path = ''
as $$
  select coalesce(nullif(current_setting('app.agora', true), '')::timestamptz, now())
$$;
comment on function public.agora() is 'area=base; telas=todas; situacao=pronta; Hora do servidor (controlável nos testes com set local app.agora).';

create or replace function public.hoje()
returns date
language sql stable
set search_path = ''
as $$
  select (public.agora() at time zone 'America/Recife')::date
$$;
comment on function public.hoje() is 'area=base; telas=todas; situacao=pronta; Data de hoje no fuso da loja (America/Recife).';

-- Converte uma data local + hora local em timestamptz do fuso da loja.
create or replace function interno.local_ts(p_data date, p_hora time)
returns timestamptz
language sql immutable
set search_path = ''
as $$
  select (p_data + p_hora) at time zone 'America/Recife'
$$;

create or replace function interno.data_local(p_ts timestamptz)
returns date
language sql immutable
set search_path = ''
as $$
  select (p_ts at time zone 'America/Recife')::date
$$;

-- Erros ----------------------------------------------------------------------
-- Toda recusa de regra sai por aqui: message = texto da especificação (o que a tela mostra),
-- hint = código estável (o que o código da tela testa). PostgREST devolve os dois.
create or replace function interno.erro(p_codigo text, p_mensagem text, p_detalhe text default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = 'P0001', message = p_mensagem, hint = p_codigo, detail = coalesce(p_detalhe, '');
end
$$;

-- Texto e documentos ---------------------------------------------------------
create or replace function interno.so_digitos(p text)
returns text
language sql immutable
set search_path = ''
as $$
  select nullif(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '')
$$;

-- Busca sem acento: "essencia" encontra "Essência".
create or replace function interno.normalizar(p text)
returns text
language sql stable
set search_path = ''
as $$
  select lower(extensions.unaccent(coalesce(p, '')))
$$;

create or replace function interno.cpf_valido(p text)
returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
  s int; r int; i int;
begin
  if length(d) <> 11 or d ~ '^(\d)\1{10}$' then return false; end if;
  s := 0;
  for i in 1..9 loop s := s + substr(d, i, 1)::int * (11 - i); end loop;
  r := (s * 10) % 11; if r = 10 then r := 0; end if;
  if r <> substr(d, 10, 1)::int then return false; end if;
  s := 0;
  for i in 1..10 loop s := s + substr(d, i, 1)::int * (12 - i); end loop;
  r := (s * 10) % 11; if r = 10 then r := 0; end if;
  return r = substr(d, 11, 1)::int;
end
$$;

create or replace function interno.cnpj_valido(p text)
returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
  p1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  p2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
  s int; r int; i int;
begin
  if length(d) <> 14 or d ~ '^(\d)\1{13}$' then return false; end if;
  s := 0;
  for i in 1..12 loop s := s + substr(d, i, 1)::int * p1[i]; end loop;
  r := s % 11; r := case when r < 2 then 0 else 11 - r end;
  if r <> substr(d, 13, 1)::int then return false; end if;
  s := 0;
  for i in 1..13 loop s := s + substr(d, i, 1)::int * p2[i]; end loop;
  r := s % 11; r := case when r < 2 then 0 else 11 - r end;
  return r = substr(d, 14, 1)::int;
end
$$;

-- Código de barras GTIN-8/12/13/14 com dígito verificador.
create or replace function interno.gtin_valido(p text)
returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
  n int; s int := 0; i int; peso int;
begin
  n := length(d);
  if n not in (8, 12, 13, 14) or d <> coalesce(p, '') then return false; end if;
  for i in 1..n-1 loop
    peso := case when ((n - 1 - i) % 2) = 0 then 3 else 1 end;
    s := s + substr(d, i, 1)::int * peso;
  end loop;
  return ((10 - (s % 10)) % 10) = substr(d, n, 1)::int;
end
$$;

-- Dados de teste (BD-08) ------------------------------------------------------
-- Com "set local app.seed = 'on'", toda linha inserida nas tabelas com id uuid fica registrada aqui,
-- para supabase/seed/limpar.sql apagar só o que é de teste.
create table if not exists interno.dados_teste (
  tabela text not null,
  id     uuid not null,
  primary key (tabela, id)
);

create or replace function interno.registrar_teste()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_setting('app.seed', true) = 'on' then
    insert into interno.dados_teste (tabela, id) values (tg_table_name, new.id) on conflict do nothing;
  end if;
  return new;
end
$$;

-- Liga o registro de teste numa tabela (chamado pelas migrações).
create or replace function interno.marcar_tabela_teste(p_tabela regclass)
returns void
language plpgsql
set search_path = ''
as $$
begin
  execute format('drop trigger if exists zz_dados_teste on %s', p_tabela);
  execute format('create trigger zz_dados_teste after insert on %s for each row execute function interno.registrar_teste()', p_tabela);
end
$$;

-- atualizado_em automático
create or replace function interno.tocar_atualizado_em()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em := public.agora();
  return new;
end
$$;

-- Acesso às funções e tabelas -------------------------------------------------
-- Quem pode chamar cada RPC. Sem linha aqui = só usuário logado (authenticated).
create table if not exists interno.rpc_acesso (
  nome  text primary key,
  nivel text not null check (nivel in ('publico', 'servico'))
);

-- Reaplica as permissões padrão: chamada no fim de cada migração.
--  * tabelas de public: anon não lê nada; authenticated só lê (filtrado por RLS); escrita só por RPC.
--  * funções de public: authenticated executa; 'publico' também anon; 'servico' só service_role.
--  * funções interno.rls_*: authenticated executa (usadas nas políticas de RLS).
create or replace function interno.aplicar_grants()
returns void
language plpgsql
set search_path = ''
as $$
declare
  r record;
  assinatura text;
  nivel text;
begin
  for r in select c.oid::regclass as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p') loop
    execute format('revoke all on %s from anon', r.t);
    execute format('revoke insert, update, delete, truncate, references, trigger on %s from authenticated', r.t);
    execute format('grant select on %s to authenticated', r.t);
    execute format('grant all on %s to service_role', r.t);
  end loop;

  for r in select c.oid::regclass as s from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'S' loop
    execute format('revoke all on %s from anon, authenticated', r.s);
  end loop;

  for r in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' loop
    assinatura := r.oid::regprocedure::text;
    select a.nivel into nivel from interno.rpc_acesso a where a.nome = r.proname;
    execute format('revoke all on function %s from public, anon, authenticated', assinatura);
    execute format('grant execute on function %s to service_role', assinatura);
    if nivel is distinct from 'servico' then
      execute format('grant execute on function %s to authenticated', assinatura);
    end if;
    if nivel = 'publico' then
      execute format('grant execute on function %s to anon', assinatura);
    end if;
  end loop;

  for r in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'interno' and p.prokind = 'f' loop
    assinatura := r.oid::regprocedure::text;
    execute format('revoke all on function %s from public, anon', assinatura);
  end loop;
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'interno' and p.prokind = 'f' and p.proname like 'rls\_%' loop
    execute format('grant execute on function %s to authenticated', r.oid::regprocedure::text);
  end loop;
end
$$;

insert into interno.rpc_acesso (nome, nivel) values ('agora', 'publico'), ('hoje', 'publico')
on conflict (nome) do update set nivel = excluded.nivel;

select interno.aplicar_grants();
