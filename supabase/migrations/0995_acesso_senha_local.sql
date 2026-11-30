-- 0995 · Acesso: senha local de quem não tem conta no Auth, grants por coluna e cidade na sessão.
-- (Numerada no fim para rodar depois de todas as que chamam interno.aplicar_grants.)
-- A senha do sistema é a do Auth (bcrypt do GoTrue). Enquanto o usuário não tem conta no Auth (auth_id nulo:
-- usuário recém-criado no H19 ou de teste), vale a senha local (bcrypt), usada no Abrir caixa e na Senha do supervisor.
-- Quem não tem conta no Auth não entra no sistema (não há sessão); só autoriza e abre caixa no terminal de outro.

alter table public.usuarios add column if not exists senha_hash text;
comment on column public.usuarios.senha_hash is 'Senha local (bcrypt) só para usuário sem conta no Auth. Com auth_id, vale a senha do Auth.';

create or replace function interno.senha_confere(p_usuario uuid, p_senha text)
returns boolean
language sql stable
security definer
set search_path = ''
as $$
  select case
    when p_senha is null or p_senha = '' then false
    when u.auth_id is not null then coalesce((
      select au.encrypted_password = extensions.crypt(p_senha, au.encrypted_password)
      from auth.users au where au.id = u.auth_id and coalesce(au.encrypted_password, '') <> ''), false)
    else coalesce(u.senha_hash = extensions.crypt(p_senha, u.senha_hash), false)
  end
  from public.usuarios u where u.id = p_usuario
$$;

-- Lista de autorizadores: aceita quem tem conta no Auth ou senha local.
create or replace function public.autorizadores(p_acao text, p_loja_id uuid default null)
returns table (id uuid, nome text, perfil text)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  perm public.permissoes;
begin
  select * into perm from public.permissoes where chave = p_acao;
  if not found then perform interno.erro('acao_invalida', 'Ação de autorização desconhecida', p_acao); end if;
  return query
    select a.id, a.nome, p.nome
    from public.usuarios a join public.perfis p on p.id = a.perfil_id
    where a.ativo and (a.auth_id is not null or a.senha_hash is not null)
      and interno.tem_permissao(a.id, p_acao)
      and (case when perm.tipo_senha = 'administrador' then a.principal or p.eh_administrador
                else a.principal or p.eh_administrador or p.autoriza_caixa end)
      and (p_loja_id is null or a.principal or a.loja_id is null or a.loja_id = p_loja_id)
    order by p.ordem, a.nome;
end
$$;

-- Sessão: cidade em cada loja (pedido do pdv-retaguarda).
create or replace function public.minha_sessao()
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  r jsonb;
begin
  select jsonb_build_object(
    'usuario', jsonb_build_object('id', u.id, 'nome', u.nome, 'login', u.login, 'email', u.email, 'principal', u.principal),
    'perfil', (select jsonb_build_object('id', p.id, 'codigo', p.codigo, 'nome', p.nome, 'eh_administrador', p.eh_administrador,
                                          'autoriza_caixa', p.autoriza_caixa, 'limite_desconto', p.limite_desconto)
               from public.perfis p where p.id = u.perfil_id),
    'loja_id', u.loja_id,
    'lojas', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'codigo', l.codigo, 'nome', l.nome, 'cidade', l.cidade, 'uf', l.uf) order by l.codigo), '[]')
              from public.lojas l where interno.pode_ver_loja(u.id, l.id)),
    'terminal_fixo', (select jsonb_build_object('id', t.id, 'numero', t.numero, 'nome', t.nome, 'loja_id', t.loja_id, 'serie_nfce', t.serie_nfce)
                      from public.terminais t where t.id = u.terminal_fixo_id),
    'permissoes', (select coalesce(jsonb_agg(pm.chave order by pm.ordem), '[]') from public.permissoes pm where interno.tem_permissao(u.id, pm.chave)),
    'agora', public.agora()
  ) into r;
  return r;
end
$$;
comment on function public.minha_sessao() is 'area=acesso; telas=todas; situacao=pronta; retorno=MinhaSessao; Usuário logado, perfil, lojas visíveis (com cidade e UF), terminal fixo e permissões efetivas.';

-- Colunas que nenhum cliente lê: aplicar_grants dá select por coluna nessas tabelas, sem elas.
create table if not exists interno.colunas_privadas (tabela text not null, coluna text not null, primary key (tabela, coluna));
insert into interno.colunas_privadas values ('usuarios', 'senha_hash') on conflict do nothing;
create table if not exists interno.tabelas_privadas (tabela text primary key);

create or replace function interno.aplicar_grants()
returns void
language plpgsql
set search_path = ''
as $f$
declare
  r record;
  assinatura text;
  nivel text;
  cols text;
begin
  for r in select c.oid::regclass as t, c.oid, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p') loop
    execute format('revoke all on %s from anon', r.t);
    execute format('revoke insert, update, delete, truncate, references, trigger on %s from authenticated', r.t);
    if exists (select 1 from interno.tabelas_privadas tp where tp.tabela = r.relname) then
      execute format('revoke select on %s from authenticated', r.t);
    elsif exists (select 1 from interno.colunas_privadas cp where cp.tabela = r.relname) then
      execute format('revoke select on %s from authenticated', r.t);
      select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into cols
      from pg_attribute a where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
        and a.attname not in (select cp.coluna from interno.colunas_privadas cp where cp.tabela = r.relname);
      execute format('grant select (%s) on %s to authenticated', cols, r.t);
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
