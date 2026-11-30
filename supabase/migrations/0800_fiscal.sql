-- 0800 · Fiscal: NFC-e (série por terminal, P8), eventos (cancelamento, inutilização), tabelas da reforma (RTC)
-- e configuração por loja. A emissão real é do serviço fiscal (pdv-fiscal), que grava pelo service_role.

create table public.nfce (
  id                  uuid primary key default gen_random_uuid(),
  venda_id            uuid not null unique references public.vendas(id),
  loja_id             uuid not null references public.lojas(id),
  terminal_id         uuid references public.terminais(id),
  serie               smallint not null,
  numero              bigint not null,
  chave               char(44),
  protocolo           text,
  situacao            text not null default 'pendente' check (situacao in ('pendente', 'autorizada', 'contingencia', 'rejeitada', 'cancelada', 'denegada', 'inutilizada')),
  tp_emis             smallint not null default 1 check (tp_emis in (1, 9)),  -- 9 = contingência offline
  ambiente            smallint not null default 2 check (ambiente in (1, 2)), -- 1 produção, 2 homologação
  dh_emi              timestamptz,
  dh_cont             timestamptz,
  motivo_contingencia text,
  cstat               text,
  xmotivo             text,
  xml_path            text,
  danfe_path          text,
  valor_total         numeric(12,2) not null,
  tributos_aprox      numeric(12,2),
  criado_em           timestamptz not null default public.agora(),
  atualizado_em       timestamptz not null default public.agora(),
  unique (loja_id, serie, numero)
);
create trigger nfce_atualizado before update on public.nfce for each row execute function interno.tocar_atualizado_em();

create table public.eventos_fiscais (
  id             uuid primary key default gen_random_uuid(),
  nfce_id        uuid references public.nfce(id),
  loja_id        uuid not null references public.lojas(id),
  tipo           text not null check (tipo in ('cancelamento', 'cancelamento_substituicao', 'inutilizacao', 'consulta')),
  justificativa  text,
  protocolo      text,
  cstat          text,
  xmotivo        text,
  xml_path       text,
  usuario_id     uuid references public.usuarios(id),
  autorizador_id uuid references public.usuarios(id),
  criado_em      timestamptz not null default public.agora()
);

create table public.inutilizacoes (
  id             uuid primary key default gen_random_uuid(),
  loja_id        uuid not null references public.lojas(id),
  serie          smallint not null,
  numero_inicial bigint not null,
  numero_final   bigint not null,
  justificativa  text not null check (length(justificativa) >= 15),
  situacao       text not null default 'pendente' check (situacao in ('pendente', 'homologada', 'rejeitada')),
  protocolo      text,
  usuario_id     uuid references public.usuarios(id),
  criado_em      timestamptz not null default public.agora(),
  check (numero_final >= numero_inicial)
);

create table public.tabelas_rtc (
  id              uuid primary key default gen_random_uuid(),
  tabela          text not null check (tabela in ('cclass_trib', 'cst', 'ncm')),
  codigo          text not null,
  descricao       text,
  dados           jsonb,
  versao          text not null,
  vigencia_inicio date,
  vigencia_fim    date,
  unique (tabela, codigo, versao)
);

create table public.fiscal_config (
  loja_id               uuid primary key references public.lojas(id),
  ambiente              smallint not null default 2 check (ambiente in (1, 2)),
  csc_id                text,
  certificado_validade  date,
  certificado_titular   text,
  ibscbs_opcao          text not null default 'dentro_das' check (ibscbs_opcao in ('dentro_das', 'por_fora')),  -- P2
  rtc_versao            text,
  atualizado_em         timestamptz not null default public.agora(),
  atualizado_por        uuid references public.usuarios(id)
);
insert into public.fiscal_config (loja_id) select id from public.lojas;

-- Segredos (CSC, senha do certificado): sem política de leitura; só o serviço fiscal (service_role).
create table public.fiscal_segredos (
  loja_id            uuid primary key references public.lojas(id),
  csc                text,
  certificado_path   text,
  certificado_senha  text,  -- cifrada pelo serviço fiscal com chave fora do banco
  atualizado_em      timestamptz not null default public.agora()
);

-- RPCs ------------------------------------------------------------------------

create or replace function public.proxima_nfce(p_terminal_id uuid)
returns table (serie smallint, numero bigint)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  t public.terminais;
begin
  select * into t from public.terminais where id = p_terminal_id;
  if not found then perform interno.erro('terminal_inexistente', 'Terminal não encontrado'); end if;
  perform interno.exigir_loja(u.id, t.loja_id);
  return query select t.serie_nfce, coalesce((select n.ultimo from public.numeracoes n where n.loja_id = t.loja_id and n.tipo = 'nfce' and n.serie = t.serie_nfce), 0) + 1;
end
$$;
comment on function public.proxima_nfce(uuid) is 'area=fiscal; telas=N01,N08; situacao=pronta; Série do terminal e o próximo número (só mostra; o número é tirado em finalizar_venda/importar_dav_nfce).';

create or replace function public.config_fiscal(p_loja_id uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.exigir_permissao(u.id, 'fiscal.configurar');
  return (select to_jsonb(f) || jsonb_build_object(
      'tem_csc', exists (select 1 from public.fiscal_segredos s where s.loja_id = f.loja_id and s.csc is not null),
      'tem_certificado', exists (select 1 from public.fiscal_segredos s where s.loja_id = f.loja_id and s.certificado_path is not null),
      'series', (select jsonb_agg(jsonb_build_object('terminal', t.nome, 'serie', t.serie_nfce,
                 'ultimo', coalesce((select n.ultimo from public.numeracoes n where n.loja_id = t.loja_id and n.tipo = 'nfce' and n.serie = t.serie_nfce), 0)) order by t.numero)
                 from public.terminais t where t.loja_id = f.loja_id),
      'contingencias_pendentes', (select count(*) from public.nfce n where n.loja_id = f.loja_id and n.situacao = 'contingencia'))
    from public.fiscal_config f where f.loja_id = p_loja_id);
end
$$;
comment on function public.config_fiscal(uuid) is 'area=fiscal; telas=H25; situacao=pronta; Ambiente, CSC (só se existe), certificado (validade), séries por terminal, opção IBS/CBS, versão RTC e contingências pendentes.';

create or replace function public.salvar_config_fiscal(p_loja_id uuid, p_dados jsonb, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.autorizacao('fiscal.configurar', p_token, 'fiscal_config', null, p_dados - 'csc', p_loja_id);
  update public.fiscal_config set
    ambiente = coalesce((p_dados ->> 'ambiente')::smallint, ambiente),
    csc_id = case when p_dados ? 'csc_id' then nullif(p_dados ->> 'csc_id', '') else csc_id end,
    ibscbs_opcao = coalesce(p_dados ->> 'ibscbs_opcao', ibscbs_opcao),
    atualizado_por = u.id
  where loja_id = p_loja_id;
  if p_dados ? 'csc' then
    insert into public.fiscal_segredos (loja_id, csc) values (p_loja_id, nullif(p_dados ->> 'csc', ''))
    on conflict (loja_id) do update set csc = excluded.csc, atualizado_em = public.agora();
  end if;
end
$$;
comment on function public.salvar_config_fiscal(uuid, jsonb, uuid) is 'area=fiscal; telas=H25; situacao=pronta; Ambiente (1 produção, 2 homologação), CSC e id, opção IBS/CBS (dentro_das, por_fora). O certificado A1 vai pelo serviço fiscal.';

-- Serviço fiscal (service_role): fila de notas a transmitir e retorno da SEFAZ.
create or replace function public.nfce_pendentes(p_limite integer default 50)
returns setof public.nfce
language sql stable
security definer
set search_path = ''
as $$
  select * from public.nfce where situacao in ('pendente', 'contingencia') order by criado_em limit greatest(coalesce(p_limite, 50), 1)
$$;
comment on function public.nfce_pendentes(integer) is 'area=fiscal; telas=servico-fiscal; situacao=pronta; Só service_role: notas pendentes e em contingência para transmitir.';

create or replace function public.nfce_atualizar(
  p_nfce_id uuid, p_situacao text, p_chave text default null, p_protocolo text default null, p_cstat text default null,
  p_xmotivo text default null, p_tp_emis smallint default null, p_xml_path text default null, p_danfe_path text default null,
  p_tributos_aprox numeric default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.nfce set situacao = p_situacao, chave = coalesce(p_chave, chave), protocolo = coalesce(p_protocolo, protocolo),
    cstat = coalesce(p_cstat, cstat), xmotivo = coalesce(p_xmotivo, xmotivo), tp_emis = coalesce(p_tp_emis, tp_emis),
    dh_emi = coalesce(dh_emi, public.agora()), dh_cont = case when p_tp_emis = 9 then coalesce(dh_cont, public.agora()) else dh_cont end,
    xml_path = coalesce(p_xml_path, xml_path), danfe_path = coalesce(p_danfe_path, danfe_path), tributos_aprox = coalesce(p_tributos_aprox, tributos_aprox)
  where id = p_nfce_id;
  if not found then perform interno.erro('nfce_inexistente', 'NFC-e não encontrada'); end if;
end
$$;
comment on function public.nfce_atualizar(uuid, text, text, text, text, text, smallint, text, text, numeric) is 'area=fiscal; telas=servico-fiscal; situacao=pronta; Só service_role: grava o retorno da SEFAZ (autorizada, contingência, rejeitada…).';

create or replace function public.cancelar_nfce(p_nfce_id uuid, p_justificativa text, p_token uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform interno.erro('nao_implementado', 'nao_implementado: cancelar_nfce (depende do serviço fiscal e do prazo da UF)');
  return null;
end
$$;
comment on function public.cancelar_nfce(uuid, text, uuid) is 'area=fiscal; telas=N06; situacao=nao_implementada; Justificativa com 15+ caracteres, prazo da UF, token de fiscal.cancelar_nfce; evento 110111/110112.';

create or replace function public.inutilizar_numeracao(p_loja_id uuid, p_serie smallint, p_numero_inicial bigint, p_numero_final bigint, p_justificativa text, p_token uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform interno.erro('nao_implementado', 'nao_implementado: inutilizar_numeracao (depende do serviço fiscal)');
  return null;
end
$$;
comment on function public.inutilizar_numeracao(uuid, smallint, bigint, bigint, text, uuid) is 'area=fiscal; telas=N07,H25; situacao=nao_implementada; Inutiliza faixa de números da série (rejeição abandonada, P15).';

alter table public.nfce enable row level security;
alter table public.eventos_fiscais enable row level security;
alter table public.inutilizacoes enable row level security;
alter table public.tabelas_rtc enable row level security;
alter table public.fiscal_config enable row level security;
alter table public.fiscal_segredos enable row level security;  -- sem política
create policy nfce_ler on public.nfce for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy eventos_fiscais_ler on public.eventos_fiscais for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy inutilizacoes_ler on public.inutilizacoes for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy tabelas_rtc_ler on public.tabelas_rtc for select to authenticated using ((select interno.rls_eh_usuario()));
create policy fiscal_config_ler on public.fiscal_config for select to authenticated
  using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]) and (select interno.rls_tem_permissao('fiscal.configurar')));

select interno.marcar_tabela_teste(t) from unnest(array['public.nfce', 'public.eventos_fiscais', 'public.inutilizacoes']::regclass[]) t;

insert into interno.rpc_acesso (nome, nivel) values ('nfce_pendentes', 'servico'), ('nfce_atualizar', 'servico')
on conflict (nome) do update set nivel = excluded.nivel;

-- Tabelas que nenhum cliente lê (nem com RLS): aplicar_grants passa a tirar o select delas.
create table if not exists interno.tabelas_privadas (tabela text primary key);
insert into interno.tabelas_privadas values ('fiscal_segredos'), ('autorizacao_tokens') on conflict do nothing;

create or replace function interno.aplicar_grants()
returns void
language plpgsql
set search_path = ''
as $f$
declare
  r record;
  assinatura text;
  nivel text;
begin
  for r in select c.oid::regclass as t, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p') loop
    execute format('revoke all on %s from anon', r.t);
    execute format('revoke insert, update, delete, truncate, references, trigger on %s from authenticated', r.t);
    if exists (select 1 from interno.tabelas_privadas tp where tp.tabela = r.relname) then
      execute format('revoke select on %s from authenticated', r.t);
    else
      execute format('grant select on %s to authenticated', r.t);
    end if;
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
    execute format('revoke all on function %s from public, anon', r.oid::regprocedure::text);
  end loop;
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'interno' and p.prokind = 'f' and p.proname like 'rls\_%' loop
    execute format('grant execute on function %s to authenticated', r.oid::regprocedure::text);
  end loop;
end
$f$;

do $$ begin perform interno.aplicar_grants(); end $$;
