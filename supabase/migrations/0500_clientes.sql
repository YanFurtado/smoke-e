-- 0500 · Clientes (CRM): cadastro, busca do F1, ficha, histórico, etiquetas automáticas, crédito do cliente e exclusão.

create table public.clientes (
  id                uuid primary key default gen_random_uuid(),
  nome              text not null,
  documento         text check (documento is null or documento ~ '^(\d{11}|\d{14})$'),  -- CPF 11 ou CNPJ 14
  telefone          text check (telefone is null or telefone ~ '^\d{10,11}$'),       -- com DDD
  email             text,
  nascimento        date,
  cidade            text,
  uf                char(2),
  aceita_ofertas    boolean not null default false,
  observacao        text,   -- aparece no F1
  sempre_vip        boolean not null default false,
  bloqueado         boolean not null default false,   -- "Vendas bloqueadas, fale com o gerente"
  limite_prazo      numeric(12,2) not null default 0 check (limite_prazo >= 0),  -- zero = não compra a prazo
  bloqueado_prazo   boolean not null default false,
  credito_saldo     numeric(12,2) not null default 0 check (credito_saldo >= 0),
  loja_cadastro_id  uuid references public.lojas(id),
  busca             text not null default '',
  criado_em         timestamptz not null default public.agora(),
  criado_por        uuid references public.usuarios(id),
  atualizado_em     timestamptz not null default public.agora(),
  check (documento is not null or telefone is not null)
);
create unique index clientes_documento_unico on public.clientes (documento) where documento is not null;
create index clientes_telefone on public.clientes (telefone);
create index clientes_busca_trgm on public.clientes using gin (busca extensions.gin_trgm_ops);

create or replace function interno.cliente_busca()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.busca := interno.normalizar(new.nome);
  return new;
end
$$;
create trigger clientes_busca before insert or update of nome on public.clientes for each row execute function interno.cliente_busca();
create trigger clientes_atualizado before update on public.clientes for each row execute function interno.tocar_atualizado_em();

create table public.cliente_etiquetas (
  cliente_id   uuid not null references public.clientes(id) on delete cascade,
  etiqueta     text not null check (etiqueta in ('vip', 'recorrente', 'sumido', 'inativo', 'novo', 'aniversario')),
  calculada_em timestamptz not null default public.agora(),
  primary key (cliente_id, etiqueta)
);

create table public.credito_movimentos (
  id             uuid primary key default gen_random_uuid(),
  cliente_id     uuid not null references public.clientes(id) on delete cascade,
  valor          numeric(12,2) not null check (valor <> 0),  -- + entra, − sai
  saldo_depois   numeric(12,2) not null check (saldo_depois >= 0),
  origem         text not null check (origem in ('sobra_troca', 'devolucao', 'estorno_cancelamento', 'lancamento_caixa', 'ajuste_host', 'uso_pagamento')),
  documento      text,
  venda_id       uuid references public.vendas(id),
  caixa_id       uuid references public.caixas(id),
  forma_id       uuid,
  motivo         text,
  usuario_id     uuid references public.usuarios(id),
  autorizador_id uuid references public.usuarios(id),
  criado_em      timestamptz not null default public.agora()
);
create index credito_movimentos_cliente on public.credito_movimentos (cliente_id, criado_em desc);

-- Exclusão de cliente: fica só quem excluiu, quando e o motivo (regra da especificação, LGPD).
create table public.clientes_excluidos (
  id           uuid primary key default gen_random_uuid(),
  excluido_por uuid not null references public.usuarios(id),
  excluido_em  timestamptz not null default public.agora(),
  motivo       text not null check (motivo in ('cadastro_duplicado', 'cliente_pediu', 'cadastro_erro', 'outro')),
  descricao    text
);

alter table public.vendas add constraint vendas_cliente_fk foreign key (cliente_id) references public.clientes(id) on delete set null;
alter table public.devolucoes add constraint devolucoes_cliente_fk foreign key (cliente_id) references public.clientes(id) on delete set null;
alter table public.movimentos_caixa add constraint movimentos_caixa_cliente_fk foreign key (cliente_id) references public.clientes(id) on delete set null;

-- Funções internas ---------------------------------------------------------------

-- Movimenta o crédito do cliente (trava o cliente; saldo nunca negativo).
create or replace function interno.mover_credito(
  p_cliente uuid, p_valor numeric, p_origem text, p_documento text, p_venda uuid, p_caixa uuid, p_forma uuid,
  p_motivo text, p_usuario uuid, p_autorizacao uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  saldo numeric;
  mid uuid;
begin
  select credito_saldo into saldo from public.clientes where id = p_cliente for update;
  if not found then perform interno.erro('cliente_inexistente', 'Cliente não encontrado'); end if;
  if saldo + p_valor < 0 then
    perform interno.erro('credito_insuficiente', 'Não dá para retirar mais do que o saldo (R$ ' || to_char(saldo, 'FM999G990D00') || ')');
  end if;
  update public.clientes set credito_saldo = saldo + p_valor where id = p_cliente;
  insert into public.credito_movimentos (cliente_id, valor, saldo_depois, origem, documento, venda_id, caixa_id, forma_id, motivo, usuario_id, autorizador_id)
  values (p_cliente, p_valor, saldo + p_valor, p_origem, p_documento, p_venda, p_caixa, p_forma, p_motivo, p_usuario,
          case when p_autorizacao is not null then interno.autorizador_de(p_autorizacao) end)
  returning id into mid;
  return mid;
end
$$;

-- Dias até o próximo aniversário (0 = hoje). 29/02 conta como 28/02 em ano não bissexto.
create or replace function interno.dias_aniversario(p_nascimento date, p_hoje date)
returns integer
language plpgsql immutable
set search_path = ''
as $$
declare
  prox date;
  ano int := extract(year from p_hoje)::int;
begin
  if p_nascimento is null then return null; end if;
  prox := make_date(ano, extract(month from p_nascimento)::int, least(extract(day from p_nascimento)::int,
          extract(day from (make_date(ano, extract(month from p_nascimento)::int, 1) + interval '1 month - 1 day'))::int));
  if prox < p_hoje then
    ano := ano + 1;
    prox := make_date(ano, extract(month from p_nascimento)::int, least(extract(day from p_nascimento)::int,
            extract(day from (make_date(ano, extract(month from p_nascimento)::int, 1) + interval '1 month - 1 day'))::int));
  end if;
  return prox - p_hoje;
end
$$;

-- Compras que contam para o CRM: finalizadas ou importadas (a NFC-e espelho de um DAV não conta duas vezes).
create or replace function interno.compras_cliente(p_cliente uuid)
returns setof public.vendas
language sql stable
security definer
set search_path = ''
as $$
  select * from public.vendas v
  where v.cliente_id = p_cliente and v.situacao in ('finalizada', 'importada') and v.origem_dav_id is null and v.numero is not null
$$;

-- Etiquetas automáticas (regras em config_geral). Sem cliente: recalcula todos (job diário).
create or replace function interno.recalcular_etiquetas(p_cliente uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.config_geral;
  h date := public.hoje();
  n integer;
begin
  select * into g from public.config_geral where id;
  delete from public.cliente_etiquetas where p_cliente is null or cliente_id = p_cliente;
  with base as (
    select c.id, c.sempre_vip, c.nascimento, c.criado_em,
           (select max(interno.data_local(v.finalizada_em)) from public.vendas v
            where v.cliente_id = c.id and v.situacao in ('finalizada', 'importada') and v.origem_dav_id is null and v.numero is not null) as ultima,
           (select coalesce(sum(v.total), 0) from public.vendas v
            where v.cliente_id = c.id and v.situacao in ('finalizada', 'importada') and v.origem_dav_id is null and v.numero is not null
              and interno.data_local(v.finalizada_em) > h - g.etiqueta_vip_dias) as gasto_vip,
           (select count(distinct (h - interno.data_local(v.finalizada_em)) / 7) from public.vendas v
            where v.cliente_id = c.id and v.situacao in ('finalizada', 'importada') and v.origem_dav_id is null and v.numero is not null
              and interno.data_local(v.finalizada_em) > h - 7 * g.etiqueta_recorrente_semanas and interno.data_local(v.finalizada_em) <= h) as semanas
    from public.clientes c where p_cliente is null or c.id = p_cliente
  ),
  etq as (
    select id, 'vip' as e from base where sempre_vip or gasto_vip >= g.etiqueta_vip_valor
    union all select id, 'recorrente' from base where semanas >= g.etiqueta_recorrente_semanas
    union all select id, 'inativo' from base where ultima is not null and h - ultima > g.etiqueta_inativo_dias
    union all select id, 'sumido' from base where ultima is not null and h - ultima > g.etiqueta_sumido_dias and h - ultima <= g.etiqueta_inativo_dias
    union all select id, 'novo' from base where date_trunc('month', interno.data_local(criado_em)) = date_trunc('month', h)
    union all select id, 'aniversario' from base where interno.dias_aniversario(nascimento, h) <= g.etiqueta_aniversario_dias
  )
  insert into public.cliente_etiquetas (cliente_id, etiqueta) select id, e from etq on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end
$$;

-- RPCs ------------------------------------------------------------------------

-- F1: busca por CPF, CNPJ, telefone ou nome. Vazio = últimos atendidos. Só nome e telefone; documento só "confere".
create or replace function public.buscar_clientes(p_texto text, p_limite integer default 20)
returns table (id uuid, nome text, telefone text, tipo_busca text, documento_confere boolean, aniversario_dias integer, bloqueado boolean, etiquetas text[])
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  t text := trim(coalesce(p_texto, ''));
  d text := interno.so_digitos(t);
  tipo text;
  nrm text := interno.normalizar(trim(coalesce(p_texto, '')));
  h date := public.hoje();
  lim integer := least(greatest(coalesce(p_limite, 20), 1), 100);
begin
  perform interno.exigir_permissao(u.id, 'clientes.ver');
  tipo := case
    when t = '' then 'recentes'
    when d is not null and t ~ '^[\d\s().\-/]+$' and length(d) = 14 then 'cnpj'
    when d is not null and t ~ '^[\d\s().\-/]+$' and length(d) = 11 and interno.cpf_valido(d) then 'cpf'
    when d is not null and t ~ '^[\d\s().\-/]+$' then 'telefone'
    else 'nome' end;
  if tipo = 'recentes' then
    return query
    select c.id, c.nome, c.telefone, tipo, false, case when interno.dias_aniversario(c.nascimento, h) <= 7 then interno.dias_aniversario(c.nascimento, h) end,
           c.bloqueado, array(select e.etiqueta from public.cliente_etiquetas e where e.cliente_id = c.id order by e.etiqueta)
    from public.clientes c
    join lateral (select max(v.finalizada_em) as ult from public.vendas v where v.cliente_id = c.id and v.situacao in ('finalizada', 'importada')) x on x.ult is not null
    order by x.ult desc limit lim;
    return;
  end if;
  return query
  select c.id, c.nome, c.telefone, tipo, tipo in ('cpf', 'cnpj') and c.documento = d,
         case when interno.dias_aniversario(c.nascimento, h) <= 7 then interno.dias_aniversario(c.nascimento, h) end,
         c.bloqueado, array(select e.etiqueta from public.cliente_etiquetas e where e.cliente_id = c.id order by e.etiqueta)
  from public.clientes c
  where case tipo
          when 'cpf' then c.documento = d
          when 'cnpj' then c.documento = d
          when 'telefone' then c.telefone like '%' || d || '%' or c.documento like d || '%'
          else c.busca like '%' || nrm || '%' end
  order by c.busca limit lim;
end
$$;
comment on function public.buscar_clientes(text, integer) is 'area=clientes; telas=D13,D07,D21,D19; situacao=pronta; F1: tipo_busca (cpf, cnpj, telefone, nome, recentes), só nome e telefone; documento_confere quando a busca foi pelo documento. Bolinho: aniversario_dias <= 7.';

-- Ficha do cliente (F1 e HOST › Clientes).
create or replace function public.ficha_cliente(p_cliente_id uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  c public.clientes;
  h date := public.hoje();
  r jsonb;
  em_aberto numeric;
begin
  perform interno.exigir_permissao(u.id, 'clientes.ver');
  select * into c from public.clientes where id = p_cliente_id;
  if not found then perform interno.erro('cliente_inexistente', 'Cliente não encontrado'); end if;
  select coalesce(sum(principal_aberto), 0) into em_aberto from public.titulos where cliente_id = c.id and situacao = 'aberto';
  with compras as (select * from interno.compras_cliente(c.id))
  select jsonb_build_object(
    'id', c.id, 'nome', c.nome, 'telefone', c.telefone, 'documento', c.documento, 'email', c.email, 'nascimento', c.nascimento,
    'cidade', c.cidade, 'uf', c.uf, 'aceita_ofertas', c.aceita_ofertas, 'observacao', c.observacao, 'sempre_vip', c.sempre_vip,
    'bloqueado', c.bloqueado, 'cliente_desde', interno.data_local(c.criado_em),
    'etiquetas', (select coalesce(jsonb_agg(etiqueta order by etiqueta), '[]') from public.cliente_etiquetas where cliente_id = c.id),
    'compras', (select count(*) from compras),
    'total_gasto', (select coalesce(sum(total), 0) from compras),
    'ticket_medio', (select coalesce(round(avg(total), 2), 0) from compras),
    'ultima_compra', (select max(finalizada_em) from compras),
    'ultimas_compras', (select coalesce(jsonb_agg(x order by x.finalizada_em desc), '[]') from (
        select id as venda_id, tipo, numero, finalizada_em, total from compras order by finalizada_em desc limit 5) x),
    'top_produtos', (select coalesce(jsonb_agg(x order by x.quantidade desc), '[]') from (
        select i.produto_id, i.descricao, sum(i.quantidade)::int as quantidade from compras v join public.venda_itens i on i.venda_id = v.id
        where not i.cancelado group by i.produto_id, i.descricao order by sum(i.quantidade) desc limit 5) x),
    'credito_saldo', c.credito_saldo,
    'prazo', jsonb_build_object('limite', c.limite_prazo, 'em_aberto', em_aberto, 'disponivel', greatest(c.limite_prazo - em_aberto, 0),
        'bloqueado', c.bloqueado_prazo,
        'vencido', exists (select 1 from public.titulos t where t.cliente_id = c.id and t.situacao = 'aberto' and t.vencimento < h)),
    'aniversario', case when c.nascimento is not null then jsonb_build_object('dias', interno.dias_aniversario(c.nascimento, h),
        'completa', extract(year from age(h + interno.dias_aniversario(c.nascimento, h), c.nascimento))::int) end
  ) into r;
  return r;
end
$$;
comment on function public.ficha_cliente(uuid) is 'area=clientes; telas=D13,H04,H05,D08; situacao=pronta; retorno=FichaCliente; Etiquetas, cliente desde, compras, total, ticket médio, últimas 5, top 5, observação, crédito, prazo (limite, em aberto, disponível, vencido, bloqueado) e aniversário.';

-- D15: histórico completo.
create or replace function public.historico_cliente(p_cliente_id uuid, p_periodo text default 'tudo', p_busca text default null)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  h date := public.hoje();
  desde date;
  b text := interno.normalizar(trim(coalesce(p_busca, '')));
  r jsonb;
begin
  perform interno.exigir_permissao(u.id, 'clientes.ver');
  if not exists (select 1 from public.clientes where id = p_cliente_id) then perform interno.erro('cliente_inexistente', 'Cliente não encontrado'); end if;
  desde := case p_periodo when '30d' then h - 30 when '90d' then h - 90 when '12m' then (h - interval '12 months')::date else null end;
  with todas as (select * from interno.compras_cliente(p_cliente_id)),
  filtradas as (
    select * from todas v where (desde is null or interno.data_local(v.finalizada_em) > desde)
      and (b = '' or v.numero::text = b or exists (select 1 from public.venda_itens i where i.venda_id = v.id and interno.normalizar(i.descricao) like '%' || b || '%'))
  )
  select jsonb_build_object(
    'compras', (select count(*) from filtradas),
    'total_gasto', (select coalesce(sum(total), 0) from filtradas),
    'ticket_medio', (select coalesce(round(avg(total), 2), 0) from filtradas),
    'itens_comprados', (select coalesce(sum(qtd_itens), 0) from filtradas),
    'compra_a_cada_dias', (select case when count(*) > 1 then round((max(interno.data_local(finalizada_em)) - min(interno.data_local(finalizada_em)))::numeric / (count(*) - 1), 0) end from todas),
    'ultima_compra', (select max(finalizada_em) from todas),
    'meses', (select coalesce(jsonb_agg(m order by m.mes desc), '[]') from (
        select to_char(interno.data_local(v.finalizada_em), 'YYYY-MM') as mes, sum(v.total) as total,
               jsonb_agg(jsonb_build_object('venda_id', v.id, 'tipo', v.tipo, 'numero', v.numero, 'finalizada_em', v.finalizada_em, 'total', v.total,
                 'desconto', v.desconto_valor + v.desconto_itens,
                 'operador', (select nome from public.usuarios where id = coalesce(v.finalizada_por, v.usuario_id)),
                 'pagamento', (select string_agg(distinct f.nome, ' + ') from public.venda_pagamentos p join public.formas_pagamento f on f.id = p.forma_id where p.venda_id = v.id and p.ativo),
                 'itens', (select coalesce(jsonb_agg(jsonb_build_object('codigo', i.codigo, 'descricao', i.descricao, 'quantidade', i.quantidade,
                            'preco_unitario', i.preco_unitario, 'total', i.total) order by i.criado_em), '[]') from public.venda_itens i where i.venda_id = v.id and not i.cancelado)
               ) order by v.finalizada_em desc) as compras
        from filtradas v group by 1) m),
    'top_produtos', (select coalesce(jsonb_agg(x order by x.quantidade desc), '[]') from (
        select i.descricao, sum(i.quantidade)::int as quantidade, sum(i.total) as total from todas v join public.venda_itens i on i.venda_id = v.id
        where not i.cancelado group by i.descricao order by sum(i.quantidade) desc limit 10) x),
    'gasto_por_mes', (select coalesce(jsonb_agg(jsonb_build_object('mes', to_char(m, 'YYYY-MM'),
        'total', (select coalesce(sum(total), 0) from todas v where date_trunc('month', interno.data_local(v.finalizada_em)) = m)) order by m), '[]')
        from generate_series(date_trunc('month', h) - interval '11 months', date_trunc('month', h), interval '1 month') m),
    'como_paga', (select coalesce(jsonb_agg(x order by x.valor desc), '[]') from (
        select f.nome as forma, sum(p.valor) as valor from todas v join public.venda_pagamentos p on p.venda_id = v.id and p.ativo
        join public.formas_pagamento f on f.id = p.forma_id group by f.nome) x)
  ) into r;
  return r;
end
$$;
comment on function public.historico_cliente(uuid, text, text) is 'area=clientes; telas=D15; situacao=pronta; retorno=HistoricoCliente; Topo, compras por mês com itens, 10 mais comprados, gasto por mês (12 meses) e como paga. Período: 30d, 90d, 12m, tudo.';

create or replace function interno.validar_cliente(p_dados jsonb, p_id uuid, p_completo boolean)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  v_nome text := trim(coalesce(p_dados ->> 'nome', ''));
  v_doc text := interno.so_digitos(p_dados ->> 'documento');
  v_tel text := interno.so_digitos(p_dados ->> 'telefone');
  v_email text := nullif(trim(coalesce(p_dados ->> 'email', '')), '');
  nasc date;
begin
  if v_nome = '' then perform interno.erro('nome_obrigatorio', 'Informe o nome'); end if;
  if v_doc is not null and length(v_doc) not in (11, 14) then perform interno.erro('documento_invalido', 'CPF com 11 ou CNPJ com 14 dígitos'); end if;
  if p_completo and v_doc is not null and not (interno.cpf_valido(v_doc) or interno.cnpj_valido(v_doc)) then
    perform interno.erro('documento_invalido', 'CPF ou CNPJ com dígitos inválidos');
  end if;
  if v_tel is not null and length(v_tel) not in (10, 11) then perform interno.erro('telefone_invalido', 'Telefone com DDD'); end if;
  if v_doc is null and v_tel is null then perform interno.erro('documento_ou_telefone', 'Informe o documento ou o telefone com DDD'); end if;
  if v_doc is not null and exists (select 1 from public.clientes c where c.documento = v_doc and c.id is distinct from p_id) then
    perform interno.erro('documento_repetido', 'Já existe cliente com esse documento');
  end if;
  if p_completo and exists (select 1 from public.clientes c where lower(c.nome) = lower(v_nome) and c.id is distinct from p_id) then
    perform interno.erro('nome_repetido', 'Já existe cliente com esse nome');
  end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then perform interno.erro('email_invalido', 'E-mail inválido'); end if;
  if nullif(p_dados ->> 'nascimento', '') is not null then
    begin
      nasc := (p_dados ->> 'nascimento')::date;
    exception when others then
      perform interno.erro('nascimento_invalido', 'Data no formato dd/mm/aaaa');
    end;
    if nasc >= public.hoje() or nasc < date '1900-01-01' then perform interno.erro('nascimento_invalido', 'Data de nascimento inválida'); end if;
  end if;
  return jsonb_build_object('nome', v_nome, 'documento', v_doc, 'telefone', v_tel, 'email', v_email, 'nascimento', nasc);
end
$$;

-- F2: cadastro rápido (Enter salva e já usa na venda: o caixa chama definir_cliente_venda em seguida).
create or replace function public.cadastrar_cliente(p_dados jsonb, p_loja_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v jsonb;
  cid uuid;
begin
  perform interno.exigir_permissao(u.id, 'clientes.editar');
  v := interno.validar_cliente(p_dados, null, false);
  insert into public.clientes (nome, documento, telefone, email, nascimento, cidade, uf, aceita_ofertas, loja_cadastro_id, criado_por)
  values (v ->> 'nome', v ->> 'documento', v ->> 'telefone', v ->> 'email', (v ->> 'nascimento')::date, nullif(trim(p_dados ->> 'cidade'), ''),
          upper(nullif(p_dados ->> 'uf', '')), coalesce((p_dados ->> 'aceita_ofertas')::boolean, false), p_loja_id, u.id)
  returning id into cid;
  perform interno.recalcular_etiquetas(cid);
  return cid;
end
$$;
comment on function public.cadastrar_cliente(jsonb, uuid) is 'area=clientes; telas=D14; situacao=pronta; F2: nome; CPF 11 ou CNPJ 14; documento ou telefone com DDD; documento sem repetir; nascimento ISO (a tela converte dd/mm/aaaa).';

-- H05: editar (ou novo pelo HOST, que não entra em venda). Validações completas.
create or replace function public.salvar_cliente(p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v jsonb;
  cid uuid;
begin
  perform interno.exigir_permissao(u.id, 'clientes.editar');
  v := interno.validar_cliente(p_dados, p_id, true);
  if p_id is null then
    insert into public.clientes (nome, documento, telefone, email, nascimento, cidade, uf, aceita_ofertas, observacao, sempre_vip, bloqueado, criado_por)
    values (v ->> 'nome', v ->> 'documento', v ->> 'telefone', v ->> 'email', (v ->> 'nascimento')::date, nullif(trim(p_dados ->> 'cidade'), ''),
            upper(nullif(p_dados ->> 'uf', '')), coalesce((p_dados ->> 'aceita_ofertas')::boolean, false), nullif(trim(p_dados ->> 'observacao'), ''),
            coalesce((p_dados ->> 'sempre_vip')::boolean, false), coalesce((p_dados ->> 'bloqueado')::boolean, false), u.id)
    returning id into cid;
  else
    update public.clientes set nome = v ->> 'nome', documento = v ->> 'documento', telefone = v ->> 'telefone', email = v ->> 'email',
      nascimento = (v ->> 'nascimento')::date, cidade = nullif(trim(p_dados ->> 'cidade'), ''), uf = upper(nullif(p_dados ->> 'uf', '')),
      aceita_ofertas = coalesce((p_dados ->> 'aceita_ofertas')::boolean, aceita_ofertas),
      observacao = case when p_dados ? 'observacao' then nullif(trim(p_dados ->> 'observacao'), '') else observacao end,
      sempre_vip = coalesce((p_dados ->> 'sempre_vip')::boolean, sempre_vip), bloqueado = coalesce((p_dados ->> 'bloqueado')::boolean, bloqueado)
    where id = p_id returning id into cid;
    if cid is null then perform interno.erro('cliente_inexistente', 'Cliente não encontrado'); end if;
  end if;
  perform interno.recalcular_etiquetas(cid);
  return cid;
end
$$;
comment on function public.salvar_cliente(uuid, jsonb) is 'area=clientes; telas=H05,H04; situacao=pronta; Identificação, contato e relacionamento (Sempre VIP, bloquear vendas, observação). Valida e-mail, nome sem repetir, dígitos do documento e nascimento no passado.';

create or replace function public.ajustar_credito_cliente(p_cliente_id uuid, p_tipo text, p_valor numeric, p_motivo text, p_token uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  aut uuid;
begin
  if p_tipo not in ('adicionar', 'retirar') then perform interno.erro('tipo_invalido', 'Escolha Adicionar ou Retirar'); end if;
  if coalesce(p_valor, 0) <= 0 then perform interno.erro('valor_invalido', 'Informe um valor maior que zero'); end if;
  if nullif(trim(coalesce(p_motivo, '')), '') is null then perform interno.erro('motivo_obrigatorio', 'Informe o motivo'); end if;
  aut := interno.autorizacao('clientes.credito_ajustar', p_token, 'clientes', p_cliente_id, jsonb_build_object('tipo', p_tipo, 'valor', p_valor), null, p_motivo);
  return interno.mover_credito(p_cliente_id, case when p_tipo = 'adicionar' then round(p_valor, 2) else -round(p_valor, 2) end,
                               'ajuste_host', 'Ajuste no HOST', null, null, null, trim(p_motivo), u.id, aut);
end
$$;
comment on function public.ajustar_credito_cliente(uuid, text, numeric, text, uuid) is 'area=clientes; telas=H05; situacao=pronta; Adicionar ou Retirar com motivo; não mexe no caixa; não retira mais que o saldo. Token de clientes.credito_ajustar (senha do administrador).';

create or replace function public.alterar_limite_prazo(p_cliente_id uuid, p_limite numeric, p_bloqueado boolean, p_token uuid default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  em_aberto numeric;
begin
  if p_limite is null or p_limite < 0 then perform interno.erro('valor_invalido', 'Limite não pode ser negativo'); end if;
  perform interno.autorizacao('clientes.limite_prazo', p_token, 'clientes', p_cliente_id, jsonb_build_object('limite', p_limite, 'bloqueado', p_bloqueado));
  update public.clientes set limite_prazo = round(p_limite, 2), bloqueado_prazo = coalesce(p_bloqueado, false) where id = p_cliente_id;
  if not found then perform interno.erro('cliente_inexistente', 'Cliente não encontrado'); end if;
  select coalesce(sum(principal_aberto), 0) into em_aberto from public.titulos where cliente_id = p_cliente_id and situacao = 'aberto';
  if p_limite < em_aberto then
    return 'Limite abaixo do que o cliente já deve (R$ ' || to_char(em_aberto, 'FM999G990D00') || ')';
  end if;
  return null;
end
$$;
comment on function public.alterar_limite_prazo(uuid, numeric, boolean, uuid) is 'area=clientes; telas=H05,H14; situacao=pronta; Limite e bloqueio a prazo (senha do administrador). Limite abaixo do que já deve é aceito e devolve o aviso.';

-- Excluir cliente: some do CRM e da venda em andamento; fica só quem, quando e o motivo.
create or replace function public.excluir_cliente(p_cliente_id uuid, p_motivo text, p_descricao text default null, p_token uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  eid uuid;
begin
  if p_motivo not in ('cadastro_duplicado', 'cliente_pediu', 'cadastro_erro', 'outro') then perform interno.erro('motivo_obrigatorio', 'Escolha o motivo'); end if;
  if p_motivo = 'outro' and nullif(trim(coalesce(p_descricao, '')), '') is null then perform interno.erro('descricao_obrigatoria', 'Descreva o motivo'); end if;
  if not exists (select 1 from public.clientes where id = p_cliente_id) then perform interno.erro('cliente_inexistente', 'Cliente não encontrado'); end if;
  if exists (select 1 from public.titulos where cliente_id = p_cliente_id and situacao = 'aberto') then
    perform interno.erro('cliente_com_parcelas', 'Cliente com parcelas em aberto não pode ser excluído');
  end if;
  perform interno.autorizacao('clientes.excluir', p_token, null, null, jsonb_build_object('motivo', p_motivo), null, p_motivo);
  update public.vendas set cliente_id = null where cliente_id = p_cliente_id and situacao = 'aberta';
  delete from public.clientes where id = p_cliente_id;
  insert into public.clientes_excluidos (excluido_por, motivo, descricao) values (u.id, p_motivo, nullif(trim(p_descricao), '')) returning id into eid;
  return eid;
end
$$;
comment on function public.excluir_cliente(uuid, text, text, uuid) is 'area=clientes; telas=H05; situacao=pronta; Motivo (cadastro_duplicado, cliente_pediu, cadastro_erro, outro) e token de clientes.excluir. Apaga o cadastro; vendas emitidas continuam sem o cliente. Recusa se houver parcela em aberto.';

create or replace function public.clientes_quadros(p_loja_id uuid default null)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  h date := public.hoje();
begin
  perform interno.exigir_permissao(u.id, 'clientes.ver');
  return jsonb_build_object(
    'ativos', (select count(distinct v.cliente_id) from public.vendas v where v.cliente_id is not null and v.situacao in ('finalizada', 'importada')
               and v.origem_dav_id is null and interno.data_local(v.finalizada_em) > h - 30),
    'novos_no_mes', (select count(*) from public.clientes c where date_trunc('month', interno.data_local(c.criado_em)) = date_trunc('month', h)),
    'recorrentes', (select count(*) from public.cliente_etiquetas where etiqueta = 'recorrente'),
    'vendas_identificadas_hoje', (select count(*) from public.vendas v where v.cliente_id is not null and v.situacao in ('finalizada', 'importada')
               and v.origem_dav_id is null and interno.data_local(v.finalizada_em) = h and (p_loja_id is null or v.loja_id = p_loja_id))
  );
end
$$;
comment on function public.clientes_quadros(uuid) is 'area=clientes; telas=H04; situacao=pronta; Ativos (30 dias), novos no mês, recorrentes e vendas identificadas hoje.';

create or replace function public.clientes_lista(p_filtro text default 'todos', p_busca text default null, p_limite integer default 100, p_offset integer default 0)
returns table (id uuid, nome text, cidade text, uf text, telefone text, ultima_compra timestamptz, compras bigint, total_gasto numeric, etiquetas text[], bloqueado boolean)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  b text := interno.normalizar(trim(coalesce(p_busca, '')));
  d text := interno.so_digitos(p_busca);
begin
  perform interno.exigir_permissao(u.id, 'clientes.ver');
  return query
  select c.id, c.nome, c.cidade, c.uf::text, c.telefone, x.ultima, coalesce(x.n, 0), coalesce(x.total, 0),
         array(select e.etiqueta from public.cliente_etiquetas e where e.cliente_id = c.id order by e.etiqueta), c.bloqueado
  from public.clientes c
  left join lateral (select max(v.finalizada_em) as ultima, count(*) as n, sum(v.total) as total from public.vendas v
                     where v.cliente_id = c.id and v.situacao in ('finalizada', 'importada') and v.origem_dav_id is null and v.numero is not null) x on true
  where (b = '' or c.busca like '%' || b || '%' or (d is not null and (c.documento like d || '%' or c.telefone like '%' || d || '%')))
    and case coalesce(p_filtro, 'todos')
          when 'vip' then exists (select 1 from public.cliente_etiquetas e where e.cliente_id = c.id and e.etiqueta = 'vip')
          when 'recorrentes' then exists (select 1 from public.cliente_etiquetas e where e.cliente_id = c.id and e.etiqueta = 'recorrente')
          when 'sumidos' then exists (select 1 from public.cliente_etiquetas e where e.cliente_id = c.id and e.etiqueta = 'sumido')
          when 'inativos' then exists (select 1 from public.cliente_etiquetas e where e.cliente_id = c.id and e.etiqueta = 'inativo')
          when 'aniversariantes' then exists (select 1 from public.cliente_etiquetas e where e.cliente_id = c.id and e.etiqueta = 'aniversario')
          else true end
  order by c.busca
  limit least(greatest(coalesce(p_limite, 100), 1), 500) offset greatest(coalesce(p_offset, 0), 0);
end
$$;
comment on function public.clientes_lista(text, text, integer, integer) is 'area=clientes; telas=H04; situacao=pronta; Tabela do HOST › Clientes. Filtros: todos, vip, recorrentes, sumidos, inativos, aniversariantes.';

create or replace function public.clientes_contagens()
returns table (todos bigint, vip bigint, recorrentes bigint, sumidos bigint, inativos bigint, aniversariantes bigint)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_permissao(u.id, 'clientes.ver');
  return query select (select count(*) from public.clientes),
    count(*) filter (where e.etiqueta = 'vip'), count(*) filter (where e.etiqueta = 'recorrente'),
    count(*) filter (where e.etiqueta = 'sumido'), count(*) filter (where e.etiqueta = 'inativo'),
    count(*) filter (where e.etiqueta = 'aniversario')
  from public.cliente_etiquetas e;
end
$$;
comment on function public.clientes_contagens() is 'area=clientes; telas=H04; situacao=pronta; Contagem de cada filtro (círculo à direita do botão).';

create or replace function public.salvar_regras_etiquetas(p_dados jsonb, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  g public.config_geral;
begin
  perform interno.autorizacao('clientes.regras_etiquetas', p_token, 'config_geral', null, p_dados);
  select * into g from public.config_geral where id for update;
  g := jsonb_populate_record(g, p_dados - array['id', 'atualizado_em', 'atualizado_por']);
  begin
    update public.config_geral set etiqueta_vip_valor = g.etiqueta_vip_valor, etiqueta_vip_dias = g.etiqueta_vip_dias,
      etiqueta_recorrente_semanas = g.etiqueta_recorrente_semanas, etiqueta_sumido_dias = g.etiqueta_sumido_dias,
      etiqueta_inativo_dias = g.etiqueta_inativo_dias, etiqueta_aniversario_dias = g.etiqueta_aniversario_dias, atualizado_por = u.id
    where id;
  exception when check_violation then
    perform interno.erro('regra_invalida', 'Inativo precisa ter mais dias que Sumido e os valores precisam ser positivos');
  end;
  perform interno.recalcular_etiquetas(null);
end
$$;
comment on function public.salvar_regras_etiquetas(jsonb, uuid) is 'area=clientes; telas=H04; situacao=pronta; Regras das etiquetas (VIP valor/dias, recorrente semanas, sumido, inativo > sumido, aniversário) e recalcula todos.';

create or replace function public.creditos_cliente(p_cliente_id uuid)
returns table (id uuid, criado_em timestamptz, valor numeric, saldo_depois numeric, origem text, documento text, motivo text, usuario text)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_permissao(u.id, 'clientes.ver');
  return query select m.id, m.criado_em, m.valor, m.saldo_depois, m.origem, m.documento, m.motivo, us.nome
  from public.credito_movimentos m left join public.usuarios us on us.id = m.usuario_id
  where m.cliente_id = p_cliente_id order by m.criado_em desc;
end
$$;
comment on function public.creditos_cliente(uuid) is 'area=clientes; telas=H05,D15; situacao=pronta; Movimentos do crédito (data, valor, origem, documento, quem fez).';

-- RLS ---------------------------------------------------------------------------
alter table public.clientes enable row level security;
alter table public.cliente_etiquetas enable row level security;
alter table public.credito_movimentos enable row level security;
alter table public.clientes_excluidos enable row level security;
create policy clientes_ler on public.clientes for select to authenticated using ((select interno.rls_tem_permissao('clientes.ver')));
create policy cliente_etiquetas_ler on public.cliente_etiquetas for select to authenticated using ((select interno.rls_tem_permissao('clientes.ver')));
create policy credito_movimentos_ler on public.credito_movimentos for select to authenticated using ((select interno.rls_tem_permissao('clientes.ver')));
create policy clientes_excluidos_ler on public.clientes_excluidos for select to authenticated using ((select interno.rls_tem_permissao('clientes.excluir')));

select interno.marcar_tabela_teste(t) from unnest(array['public.clientes', 'public.credito_movimentos', 'public.clientes_excluidos']::regclass[]) t;

do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'etiquetas-clientes';
    perform cron.schedule('etiquetas-clientes', '5 3 * * *', 'select interno.recalcular_etiquetas(null)');
  end if;
end
$do$;

do $$ begin perform interno.aplicar_grants(); end $$;
