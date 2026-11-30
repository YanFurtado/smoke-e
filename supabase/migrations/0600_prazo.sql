-- 0600 · Venda a prazo e contas a receber (cartão BD-06): títulos, multa 2% uma vez, juros 1% a.m. por dia,
-- baixa parcial (encargos primeiro, da parcela mais antiga para a mais nova), recibos, desfazer no mesmo dia,
-- abatimento por devolução (a parcela mais nova primeiro, P10).

create table public.titulos (
  id               uuid primary key default gen_random_uuid(),
  loja_id          uuid not null references public.lojas(id),
  cliente_id       uuid references public.clientes(id) on delete set null,
  venda_id         uuid not null references public.vendas(id),
  parcela          smallint not null check (parcela >= 1),
  total_parcelas   smallint not null check (total_parcelas >= 1),
  vencimento       date not null,
  valor            numeric(12,2) not null check (valor > 0),        -- principal original
  principal_aberto numeric(12,2) not null check (principal_aberto >= 0),
  multa_cobrada    boolean not null default false,   -- a multa entra uma vez só
  multa_pendente   numeric(12,2) not null default 0 check (multa_pendente >= 0),
  juros_pendente   numeric(12,2) not null default 0 check (juros_pendente >= 0),
  juros_desde      date not null,                    -- juros contam daqui (vencimento, ou o dia do último pagamento)
  situacao         text not null default 'aberto' check (situacao in ('aberto', 'quitado', 'cancelado')),
  quitado_em       timestamptz,
  cancelado_em     timestamptz,
  criado_em        timestamptz not null default public.agora(),
  unique (venda_id, parcela)
);
create index titulos_cliente on public.titulos (cliente_id, situacao, vencimento);
create index titulos_loja on public.titulos (loja_id, situacao, vencimento);

-- Devolução ou troca de venda a prazo abate das parcelas em aberto.
create table public.abatimentos (
  id               uuid primary key default gen_random_uuid(),
  titulo_id        uuid not null references public.titulos(id),
  devolucao_id     uuid references public.devolucoes(id),
  valor            numeric(12,2) not null check (valor > 0),
  principal_antes  numeric(12,2) not null,
  criado_em        timestamptz not null default public.agora()
);

create table public.recibos (
  id                  uuid primary key default gen_random_uuid(),
  loja_id             uuid not null references public.lojas(id),
  numero              bigint not null,
  cliente_id          uuid references public.clientes(id) on delete set null,
  conteudo            jsonb not null,   -- retrato do dia (reimpressão mostra os valores do dia em que foi feito)
  substitui_recibo_id uuid references public.recibos(id),
  substituido_por_id  uuid references public.recibos(id),
  desfeito            boolean not null default false,
  criado_em           timestamptz not null default public.agora(),
  unique (loja_id, numero)
);

create table public.baixas (
  id                      uuid primary key default gen_random_uuid(),
  loja_id                 uuid not null references public.lojas(id),
  cliente_id              uuid references public.clientes(id) on delete set null,
  recibo_id               uuid references public.recibos(id),
  valor_pago              numeric(12,2) not null check (valor_pago >= 0),
  multa                   numeric(12,2) not null default 0,
  juros                   numeric(12,2) not null default 0,
  desconto                numeric(12,2) not null default 0 check (desconto >= 0),
  dispensou_multa_juros   boolean not null default false,
  usuario_id              uuid not null references public.usuarios(id),
  autorizador_id          uuid references public.usuarios(id),
  criado_em               timestamptz not null default public.agora(),
  desfeita_em             timestamptz,
  desfeita_por            uuid references public.usuarios(id),
  motivo_desfazer         text
);
create index baixas_cliente on public.baixas (cliente_id, criado_em desc);

create table public.baixa_parcelas (
  id                    uuid primary key default gen_random_uuid(),
  baixa_id              uuid not null references public.baixas(id) on delete cascade,
  titulo_id             uuid not null references public.titulos(id),
  -- como estava antes (desfazer devolve exatamente isto)
  principal_antes       numeric(12,2) not null,
  multa_cobrada_antes   boolean not null,
  multa_pendente_antes  numeric(12,2) not null,
  juros_pendente_antes  numeric(12,2) not null,
  juros_desde_antes     date not null,
  situacao_antes        text not null,
  -- o que foi pago agora
  multa_paga            numeric(12,2) not null default 0,
  juros_pago            numeric(12,2) not null default 0,
  principal_pago        numeric(12,2) not null default 0,
  desconto              numeric(12,2) not null default 0,
  multa_dispensada      numeric(12,2) not null default 0,
  juros_dispensado      numeric(12,2) not null default 0,
  principal_depois      numeric(12,2) not null
);

create table public.baixa_pagamentos (
  id        uuid primary key default gen_random_uuid(),
  baixa_id  uuid not null references public.baixas(id) on delete cascade,
  forma_id  uuid not null,
  conta_id  uuid,
  valor     numeric(12,2) not null check (valor > 0)
);

-- Funções internas ---------------------------------------------------------------

-- Valores de um título numa data: multa (2% uma vez, sobre o principal em aberto) e juros (1% a.m. por dia).
create or replace function interno.valores_titulo(p_titulo uuid, p_data date default null)
returns table (dias_atraso integer, principal numeric, multa numeric, juros numeric, total numeric)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  t public.titulos;
  cfg public.configuracoes;
  d date := coalesce(p_data, public.hoje());
  atraso integer;
  m numeric; j numeric;
begin
  select * into t from public.titulos where id = p_titulo;
  select * into cfg from public.configuracoes where loja_id = t.loja_id;
  if t.situacao <> 'aberto' then
    return query select 0, 0::numeric, 0::numeric, 0::numeric, 0::numeric; return;
  end if;
  atraso := greatest(d - t.vencimento, 0);
  m := t.multa_pendente + case when atraso > 0 and not t.multa_cobrada then round(t.principal_aberto * cfg.multa_pct / 100, 2) else 0 end;
  j := t.juros_pendente + case when atraso > 0 then round(t.principal_aberto * cfg.juros_mes_pct / 100 / 30 * greatest(d - greatest(t.juros_desde, t.vencimento), 0), 2) else 0 end;
  return query select atraso, t.principal_aberto, m, j, t.principal_aberto + m + j;
end
$$;

-- Distribui um pagamento entre as parcelas escolhidas:
-- primeiro multa e juros (da mais antiga para a mais nova), depois o principal (da mais antiga para a mais nova).
-- O desconto abate o principal depois do dinheiro. Dispensar zera multa e juros.
create or replace function interno.alocar_baixa(p_titulos uuid[], p_valor numeric, p_desconto numeric, p_dispensar boolean)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  r record;
  itens jsonb := '[]';
  resto numeric := coalesce(p_valor, 0);
  desc_resto numeric := coalesce(p_desconto, 0);
  linhas jsonb[] := '{}';
  l jsonb;
  i integer;
  pm numeric; pj numeric; pp numeric; pd numeric;
  tot_p numeric := 0; tot_m numeric := 0; tot_j numeric := 0;
begin
  for r in select t.id, t.parcela, t.total_parcelas, t.vencimento, t.venda_id, v.*
           from public.titulos t cross join lateral interno.valores_titulo(t.id) v
           where t.id = any (p_titulos) and t.situacao = 'aberto'
           order by t.vencimento, t.parcela loop
    linhas := linhas || jsonb_build_object('titulo_id', r.id, 'parcela', r.parcela, 'total_parcelas', r.total_parcelas, 'vencimento', r.vencimento,
      'venda_id', r.venda_id, 'dias_atraso', r.dias_atraso, 'principal', r.principal,
      'multa', case when p_dispensar then 0 else r.multa end, 'juros', case when p_dispensar then 0 else r.juros end,
      'multa_dispensada', case when p_dispensar then r.multa else 0 end, 'juros_dispensado', case when p_dispensar then r.juros else 0 end,
      'multa_paga', 0, 'juros_pago', 0, 'principal_pago', 0, 'desconto', 0);
    tot_p := tot_p + r.principal;
    tot_m := tot_m + case when p_dispensar then 0 else r.multa end;
    tot_j := tot_j + case when p_dispensar then 0 else r.juros end;
  end loop;
  if cardinality(linhas) = 0 then perform interno.erro('sem_parcelas', 'Marque as parcelas em aberto'); end if;
  -- encargos
  for i in 1..cardinality(linhas) loop
    l := linhas[i];
    pm := least(resto, (l ->> 'multa')::numeric); resto := resto - pm;
    pj := least(resto, (l ->> 'juros')::numeric); resto := resto - pj;
    linhas[i] := l || jsonb_build_object('multa_paga', pm, 'juros_pago', pj);
  end loop;
  -- principal
  for i in 1..cardinality(linhas) loop
    l := linhas[i];
    pp := least(resto, (l ->> 'principal')::numeric); resto := resto - pp;
    pd := least(desc_resto, (l ->> 'principal')::numeric - pp); desc_resto := desc_resto - pd;
    linhas[i] := l || jsonb_build_object('principal_pago', pp, 'desconto', pd, 'principal_depois', (l ->> 'principal')::numeric - pp - pd,
      'quitada', (l ->> 'principal')::numeric - pp - pd = 0,
      'resta', (l ->> 'principal')::numeric - pp - pd
               + (l ->> 'multa')::numeric - (l ->> 'multa_paga')::numeric + (l ->> 'juros')::numeric - (l ->> 'juros_pago')::numeric);
  end loop;
  return jsonb_build_object('parcelas', to_jsonb(linhas), 'valor_parcelas', tot_p, 'multa', tot_m, 'juros', tot_j,
    'desconto', coalesce(p_desconto, 0), 'total_devido', tot_p + tot_m + tot_j - coalesce(p_desconto, 0),
    'valor_pago', coalesce(p_valor, 0), 'sobra', resto, 'desconto_sobra', desc_resto,
    'fica_em_aberto', greatest(tot_p + tot_m + tot_j - coalesce(p_desconto, 0) - coalesce(p_valor, 0), 0));
end
$$;

-- Abate valor das parcelas em aberto de uma venda, da mais nova para a mais antiga (P10). Devolve o abatido.
create or replace function interno.abater_parcelas(p_venda uuid, p_valor numeric, p_devolucao uuid)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
  resto numeric := p_valor;
  a numeric;
begin
  for t in select * from public.titulos where venda_id = p_venda and situacao = 'aberto' order by vencimento desc, parcela desc for update loop
    exit when resto <= 0;
    a := least(resto, t.principal_aberto);
    continue when a <= 0;
    insert into public.abatimentos (titulo_id, devolucao_id, valor, principal_antes) values (t.id, p_devolucao, a, t.principal_aberto);
    update public.titulos set principal_aberto = principal_aberto - a,
      situacao = case when principal_aberto - a = 0 then 'quitado' else situacao end,
      quitado_em = case when principal_aberto - a = 0 then public.agora() else quitado_em end
    where id = t.id;
    resto := resto - a;
  end loop;
  return p_valor - resto;
end
$$;

-- RPCs ------------------------------------------------------------------------

create or replace function public.contas_receber_quadros(p_loja_id uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  h date := public.hoje();
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.exigir_permissao(u.id, 'financeiro.receber_ver');
  return jsonb_build_object(
    'em_aberto', (select coalesce(sum(principal_aberto), 0) from public.titulos where loja_id = p_loja_id and situacao = 'aberto'),
    'vencido', (select coalesce(sum(principal_aberto), 0) from public.titulos where loja_id = p_loja_id and situacao = 'aberto' and vencimento < h),
    'vence_7_dias', (select coalesce(sum(principal_aberto), 0) from public.titulos where loja_id = p_loja_id and situacao = 'aberto' and vencimento between h and h + 7),
    'recebido_30_dias', (select coalesce(sum(valor_pago), 0) from public.baixas where loja_id = p_loja_id and desfeita_em is null
                         and interno.data_local(criado_em) > h - 30)
  );
end
$$;
comment on function public.contas_receber_quadros(uuid) is 'area=prazo; telas=H13; situacao=pronta; Em aberto e Vencido (principal), Vence em 7 dias e Recebido em 30 dias.';

create or replace function public.contas_receber_lista(p_loja_id uuid, p_filtro text default 'todos', p_busca text default null)
returns table (cliente_id uuid, nome text, telefone text, limite numeric, em_aberto numeric, vencido numeric, proximo_vencimento date, uso_limite_pct numeric, situacao text)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  h date := public.hoje();
  b text := interno.normalizar(trim(coalesce(p_busca, '')));
  d text := interno.so_digitos(p_busca);
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.exigir_permissao(u.id, 'financeiro.receber_ver');
  return query
  with t as (
    select ti.cliente_id, sum(ti.principal_aberto) as aberto, sum(ti.principal_aberto) filter (where ti.vencimento < h) as venc,
           min(ti.vencimento) as prox, bool_or(ti.vencimento between h and h + 7) as semana
    from public.titulos ti where ti.loja_id = p_loja_id and ti.situacao = 'aberto' group by ti.cliente_id
  )
  select c.id, c.nome, c.telefone, c.limite_prazo, coalesce(t.aberto, 0), coalesce(t.venc, 0), t.prox,
         case when c.limite_prazo > 0 then round(coalesce(t.aberto, 0) / c.limite_prazo * 100, 1) end,
         case when c.bloqueado_prazo then 'bloqueado' when coalesce(t.venc, 0) > 0 then 'em_atraso' else 'em_dia' end
  from public.clientes c left join t on t.cliente_id = c.id
  where (t.cliente_id is not null or c.limite_prazo > 0 or exists (select 1 from public.titulos x where x.cliente_id = c.id and x.loja_id = p_loja_id))
    and (b = '' or c.busca like '%' || b || '%' or (d is not null and (c.documento like d || '%' or c.telefone like '%' || d || '%')))
    and case coalesce(p_filtro, 'todos')
          when 'em_atraso' then coalesce(t.venc, 0) > 0
          when 'vence_semana' then coalesce(t.semana, false)
          when 'bloqueados' then c.bloqueado_prazo
          else true end
  order by coalesce(t.venc, 0) desc, c.busca;
end
$$;
comment on function public.contas_receber_lista(uuid, text, text) is 'area=prazo; telas=H13; situacao=pronta; Clientes a prazo: limite, em aberto, vencido, próximo vencimento, uso do limite e situação. Filtros: todos, em_atraso, vence_semana, bloqueados.';

create or replace function public.parcelas_cliente(p_cliente_id uuid, p_filtro text default 'aberto')
returns table (
  titulo_id uuid, venda_id uuid, venda_numero bigint, venda_tipo text, compra_em timestamptz, parcela smallint, total_parcelas smallint,
  vencimento date, dias_atraso integer, valor numeric, pago numeric, multa numeric, juros numeric, total_hoje numeric, situacao text, venda_cancelada boolean
)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  h date := public.hoje();
begin
  perform interno.exigir_permissao(u.id, 'financeiro.receber_ver');
  return query
  select t.id, v.id, v.numero, v.tipo, v.finalizada_em, t.parcela, t.total_parcelas, t.vencimento, x.dias_atraso, t.valor,
         t.valor - t.principal_aberto, x.multa, x.juros, x.total, t.situacao, v.situacao = 'cancelada'
  from public.titulos t join public.vendas v on v.id = t.venda_id
  cross join lateral interno.valores_titulo(t.id, h) x
  where t.cliente_id = p_cliente_id and t.loja_id = any (interno.rls_lojas_visiveis())
    and case coalesce(p_filtro, 'aberto')
          when 'aberto' then t.situacao = 'aberto'
          when 'vencidas' then t.situacao = 'aberto' and t.vencimento < h
          when 'quitadas' then t.situacao = 'quitado'
          else true end
  order by t.vencimento, t.parcela;
end
$$;
comment on function public.parcelas_cliente(uuid, text) is 'area=prazo; telas=H14,H15,D08; situacao=pronta; Parcelas com venda, vencimento, dias de atraso, valor, pago, multa, juros e total hoje. Filtros: aberto, vencidas, quitadas, todas.';

-- H15: mostra como fica cada parcela antes de confirmar.
create or replace function public.simular_baixa(p_titulo_ids uuid[], p_valor_pago numeric default null, p_desconto numeric default 0, p_dispensar boolean default false)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  devido jsonb;
begin
  perform interno.exigir_permissao(u.id, 'financeiro.receber_ver');
  if exists (select 1 from public.titulos t where t.id = any (p_titulo_ids) and not (t.loja_id = any (interno.rls_lojas_visiveis()))) then
    perform interno.erro('sem_acesso_loja', 'Sem acesso a esta loja');
  end if;
  if p_valor_pago is null then
    devido := interno.alocar_baixa(p_titulo_ids, 0, p_desconto, p_dispensar);
    return interno.alocar_baixa(p_titulo_ids, (devido ->> 'total_devido')::numeric, p_desconto, p_dispensar);
  end if;
  return interno.alocar_baixa(p_titulo_ids, p_valor_pago, p_desconto, p_dispensar);
end
$$;
comment on function public.simular_baixa(uuid[], numeric, numeric, boolean) is 'area=prazo; telas=H15; situacao=pronta; retorno=SimulacaoBaixa; Valores de hoje e como fica cada parcela (quitada ou resta). Sem valor: usa o total devido.';

-- H15: dá baixa na data de hoje. p_pagamentos = [{"forma_id": "...", "valor": 100.00}] somando exatamente p_valor_pago.
create or replace function public.dar_baixa(
  p_titulo_ids uuid[], p_valor_pago numeric, p_pagamentos jsonb, p_desconto numeric default 0, p_dispensar_multa_juros boolean default false,
  p_token uuid default null, p_substitui_recibo_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  aloc jsonb;
  l jsonb;
  lj uuid;
  cli uuid;
  cfg public.configuracoes;
  soma numeric;
  bid uuid;
  rid uuid;
  num bigint;
  aut uuid;
  t public.titulos;
  pg record;
  h date := public.hoje();
  conteudo jsonb;
  devido numeric;
begin
  perform interno.exigir_permissao(u.id, 'financeiro.baixa');
  select min(loja_id::text)::uuid, min(cliente_id::text)::uuid into lj, cli from public.titulos where id = any (p_titulo_ids);
  if lj is null then perform interno.erro('sem_parcelas', 'Marque as parcelas em aberto'); end if;
  if (select count(distinct loja_id) from public.titulos where id = any (p_titulo_ids)) > 1
     or (select count(distinct cliente_id) from public.titulos where id = any (p_titulo_ids)) > 1 then
    perform interno.erro('parcelas_misturadas', 'Marque parcelas de um só cliente e uma só loja');
  end if;
  perform interno.exigir_loja(u.id, lj);
  select * into cfg from public.configuracoes where loja_id = lj;
  perform 1 from public.titulos where id = any (p_titulo_ids) order by id for update;
  p_desconto := coalesce(p_desconto, 0);
  if p_desconto < 0 or coalesce(p_valor_pago, -1) < 0 then perform interno.erro('valor_invalido', 'Valores não podem ser negativos'); end if;

  if p_dispensar_multa_juros then
    aut := interno.autorizacao('financeiro.dispensar_juros', p_token, 'titulos', p_titulo_ids[1], null, lj, 'Dispensar multa e juros');
  end if;
  aloc := interno.alocar_baixa(p_titulo_ids, p_valor_pago, p_desconto, coalesce(p_dispensar_multa_juros, false));
  devido := (aloc ->> 'total_devido')::numeric + p_desconto;
  if p_desconto > 0 and devido > 0 and p_desconto / devido * 100 > cfg.desconto_max_sem_senha then
    aut := interno.autorizacao('financeiro.desconto_baixa', case when p_dispensar_multa_juros then null else p_token end, 'titulos', p_titulo_ids[1],
                               jsonb_build_object('desconto', p_desconto), lj, 'Desconto acima do limite');
  end if;
  if (aloc ->> 'sobra')::numeric > 0 or (aloc ->> 'desconto_sobra')::numeric > 0 then
    perform interno.erro('valor_acima_devido', 'O valor passa do total devido (R$ ' || to_char((aloc ->> 'total_devido')::numeric, 'FM999G990D00') || ')');
  end if;
  if p_valor_pago + p_desconto <= 0 then perform interno.erro('valor_invalido', 'Informe o valor que o cliente está pagando'); end if;
  select coalesce(sum(round((e ->> 'valor')::numeric, 2)), 0) into soma from jsonb_array_elements(coalesce(p_pagamentos, '[]')) e;
  if soma <> p_valor_pago then perform interno.erro('soma_formas', 'A soma das formas tem que dar exatamente o valor pago'); end if;

  insert into public.baixas (loja_id, cliente_id, valor_pago, multa, juros, desconto, dispensou_multa_juros, usuario_id, autorizador_id)
  values (lj, cli, p_valor_pago, 0, 0, p_desconto, coalesce(p_dispensar_multa_juros, false), u.id,
          case when aut is not null then interno.autorizador_de(aut) end)
  returning id into bid;

  for l in select * from jsonb_array_elements(aloc -> 'parcelas') loop
    select * into t from public.titulos where id = (l ->> 'titulo_id')::uuid;
    insert into public.baixa_parcelas (baixa_id, titulo_id, principal_antes, multa_cobrada_antes, multa_pendente_antes, juros_pendente_antes, juros_desde_antes,
      situacao_antes, multa_paga, juros_pago, principal_pago, desconto, multa_dispensada, juros_dispensado, principal_depois)
    values (bid, t.id, t.principal_aberto, t.multa_cobrada, t.multa_pendente, t.juros_pendente, t.juros_desde, t.situacao,
      (l ->> 'multa_paga')::numeric, (l ->> 'juros_pago')::numeric, (l ->> 'principal_pago')::numeric, (l ->> 'desconto')::numeric,
      (l ->> 'multa_dispensada')::numeric, (l ->> 'juros_dispensado')::numeric, (l ->> 'principal_depois')::numeric);
    update public.titulos set
      principal_aberto = (l ->> 'principal_depois')::numeric,
      multa_cobrada = multa_cobrada or (l ->> 'dias_atraso')::int > 0,
      multa_pendente = (l ->> 'multa')::numeric - (l ->> 'multa_paga')::numeric,
      juros_pendente = (l ->> 'juros')::numeric - (l ->> 'juros_pago')::numeric,
      juros_desde = greatest(h, juros_desde),
      situacao = case when (l ->> 'principal_depois')::numeric = 0 then 'quitado' else 'aberto' end,
      quitado_em = case when (l ->> 'principal_depois')::numeric = 0 then public.agora() end
    where id = t.id;
  end loop;
  update public.baixas set multa = (select coalesce(sum((x ->> 'multa_paga')::numeric), 0) from jsonb_array_elements(aloc -> 'parcelas') x),
    juros = (select coalesce(sum((x ->> 'juros_pago')::numeric), 0) from jsonb_array_elements(aloc -> 'parcelas') x)
  where id = bid;

  for pg in select f.id as forma_id, f.conta_id, f.nome, round((e ->> 'valor')::numeric, 2) as valor
            from jsonb_array_elements(coalesce(p_pagamentos, '[]')) e join public.formas_pagamento f on f.id = (e ->> 'forma_id')::uuid
            where f.loja_id = lj and f.ativa and f.tipo not in ('prazo', 'credito_cliente') loop
    insert into public.baixa_pagamentos (baixa_id, forma_id, conta_id, valor) values (bid, pg.forma_id, pg.conta_id, pg.valor);
    insert into public.lancamentos (loja_id, conta_id, tipo, categoria, descricao, valor, data, origem_tabela, origem_id, forma_id, usuario_id)
    values (lj, pg.conta_id, 'entrada', 'Recebimento a prazo', 'Baixa de parcela · ' || pg.nome, pg.valor, h, 'baixas', bid, pg.forma_id, u.id);
  end loop;
  if (select coalesce(sum(valor), 0) from public.baixa_pagamentos where baixa_id = bid) <> p_valor_pago then
    perform interno.erro('forma_invalida', 'Forma de pagamento inválida para a baixa');
  end if;

  -- Recibo (retrato do dia).
  num := interno.proximo_numero(lj, 'recibo');
  conteudo := jsonb_build_object(
    'numero', num, 'data', public.agora(), 'operador', u.nome,
    'cliente', (select jsonb_build_object('id', c.id, 'nome', c.nome, 'documento', c.documento, 'telefone', c.telefone) from public.clientes c where c.id = cli),
    'parcelas', (select jsonb_agg(jsonb_build_object(
        'titulo_id', bp.titulo_id, 'parcela', ti.parcela, 'total_parcelas', ti.total_parcelas, 'vencimento', ti.vencimento,
        'compra', jsonb_build_object('venda_id', v.id, 'tipo', v.tipo, 'numero', v.numero, 'data', v.finalizada_em, 'total', v.total,
          'produtos', (select jsonb_agg(jsonb_build_object('descricao', i.descricao, 'quantidade', i.quantidade, 'total', i.total) order by i.criado_em)
                       from public.venda_itens i where i.venda_id = v.id and not i.cancelado)),
        'multa', bp.multa_paga, 'juros', bp.juros_pago, 'principal', bp.principal_pago, 'desconto', bp.desconto,
        'multa_dispensada', bp.multa_dispensada, 'juros_dispensado', bp.juros_dispensado, 'principal_depois', bp.principal_depois,
        'falta_da_compra', (select coalesce(sum(t2.principal_aberto), 0) from public.titulos t2 where t2.venda_id = v.id and t2.situacao = 'aberto'))
        order by ti.vencimento, ti.parcela)
      from public.baixa_parcelas bp join public.titulos ti on ti.id = bp.titulo_id join public.vendas v on v.id = ti.venda_id where bp.baixa_id = bid),
    'formas', (select jsonb_agg(jsonb_build_object('forma', f.nome, 'valor', bp.valor)) from public.baixa_pagamentos bp join public.formas_pagamento f on f.id = bp.forma_id where bp.baixa_id = bid),
    'valor_pago', p_valor_pago, 'desconto', p_desconto, 'dispensou_multa_juros', coalesce(p_dispensar_multa_juros, false),
    'saldo_devedor', (select coalesce(sum(principal_aberto), 0) from public.titulos where cliente_id = cli and situacao = 'aberto'),
    'substitui_numero', (select numero from public.recibos where id = p_substitui_recibo_id));
  if p_substitui_recibo_id is not null and not exists (select 1 from public.recibos r where r.id = p_substitui_recibo_id and r.desfeito
                                                       and r.substituido_por_id is null and r.cliente_id = cli) then
    perform interno.erro('recibo_invalido', 'O recibo a substituir precisa estar desfeito e ser do mesmo cliente');
  end if;
  insert into public.recibos (loja_id, numero, cliente_id, conteudo, substitui_recibo_id) values (lj, num, cli, conteudo, p_substitui_recibo_id) returning id into rid;
  if p_substitui_recibo_id is not null then update public.recibos set substituido_por_id = rid where id = p_substitui_recibo_id; end if;
  update public.baixas set recibo_id = rid where id = bid;
  return rid;
end
$$;
comment on function public.dar_baixa(uuid[], numeric, jsonb, numeric, boolean, uuid, uuid) is 'area=prazo; telas=H15,H16; situacao=pronta; Baixa na data de hoje: encargos e depois principal, da mais antiga para a mais nova; parcial deixa o resto com o vencimento original, multa não volta e juros recomeçam hoje. Formas somam exatamente o valor pago e entram na conta de cada forma. Devolve o recibo.';

-- Desfazer baixa: só no mesmo dia; devolve saldo, multa e juros de antes; recibo marcado "Baixa desfeita".
create or replace function public.desfazer_baixa(p_baixa_id uuid, p_motivo text, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  b public.baixas;
  bp record;
  aut uuid;
begin
  select * into b from public.baixas where id = p_baixa_id for update;
  if not found or b.desfeita_em is not null then perform interno.erro('baixa_inexistente', 'Baixa não encontrada ou já desfeita'); end if;
  perform interno.exigir_loja(u.id, b.loja_id);
  if interno.data_local(b.criado_em) <> public.hoje() then
    perform interno.erro('fora_do_dia', 'A baixa só pode ser desfeita no mesmo dia em que foi lançada');
  end if;
  if nullif(trim(coalesce(p_motivo, '')), '') is null then perform interno.erro('motivo_obrigatorio', 'Informe o motivo'); end if;
  if exists (select 1 from public.baixa_parcelas x join public.baixa_parcelas y on y.titulo_id = x.titulo_id
             join public.baixas b2 on b2.id = y.baixa_id
             where x.baixa_id = b.id and b2.id <> b.id and b2.desfeita_em is null and b2.criado_em > b.criado_em) then
    perform interno.erro('baixa_posterior', 'Há uma baixa mais nova nestas parcelas: desfaça ela primeiro');
  end if;
  if exists (select 1 from public.baixa_parcelas x join public.abatimentos a on a.titulo_id = x.titulo_id
             where x.baixa_id = b.id and a.criado_em > b.criado_em) then
    perform interno.erro('depois_de_devolucao', 'A baixa não pode ser desfeita depois de uma devolução');
  end if;
  aut := interno.autorizacao('financeiro.desfazer_baixa', p_token, 'baixas', b.id, null, b.loja_id, p_motivo);
  for bp in select * from public.baixa_parcelas where baixa_id = b.id loop
    update public.titulos set principal_aberto = bp.principal_antes, multa_cobrada = bp.multa_cobrada_antes, multa_pendente = bp.multa_pendente_antes,
      juros_pendente = bp.juros_pendente_antes, juros_desde = bp.juros_desde_antes, situacao = bp.situacao_antes, quitado_em = null
    where id = bp.titulo_id;
  end loop;
  insert into public.lancamentos (loja_id, conta_id, tipo, categoria, descricao, valor, data, origem_tabela, origem_id, forma_id, usuario_id)
  select b.loja_id, p.conta_id, 'saida', 'Recebimento a prazo', 'Baixa desfeita · ' || p_motivo, p.valor, public.hoje(), 'baixas', b.id, p.forma_id, u.id
  from public.baixa_pagamentos p where p.baixa_id = b.id;
  update public.baixas set desfeita_em = public.agora(), desfeita_por = u.id, motivo_desfazer = trim(p_motivo) where id = b.id;
  update public.recibos set desfeito = true,
    conteudo = conteudo || jsonb_build_object('desfeito', true, 'motivo_desfazer', trim(p_motivo), 'desfeito_por', u.nome, 'desfeito_em', public.agora())
  where id = b.recibo_id;
end
$$;
comment on function public.desfazer_baixa(uuid, text, uuid) is 'area=prazo; telas=H14,H16; situacao=pronta; Só no mesmo dia (hora do servidor), com motivo e senha do administrador. Todas as parcelas do recibo voltam com saldo, multa e juros de antes; o dinheiro sai da conta; recibo fica "Baixa desfeita".';

create or replace function public.recibo(p_recibo_id uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  r public.recibos;
begin
  select * into r from public.recibos where id = p_recibo_id;
  if not found then perform interno.erro('recibo_inexistente', 'Recibo não encontrado'); end if;
  perform interno.exigir_loja(u.id, r.loja_id);
  return r.conteudo || jsonb_build_object('id', r.id, 'desfeito', r.desfeito,
    'substitui_numero', (select numero from public.recibos where id = r.substitui_recibo_id),
    'substituido_por_numero', (select numero from public.recibos where id = r.substituido_por_id),
    'loja', (select jsonb_build_object('nome_fantasia', l.nome_fantasia, 'cnpj', l.cnpj, 'cidade', l.cidade, 'uf', l.uf) from public.lojas l where l.id = r.loja_id));
end
$$;
comment on function public.recibo(uuid) is 'area=prazo; telas=H16; situacao=pronta; retorno=Recibo; Recibo com os valores do dia em que foi feito, "SUBSTITUI O RECIBO Nº" e "SUBSTITUÍDO PELO RECIBO Nº".';

create or replace function public.recibos_cliente(p_cliente_id uuid)
returns table (recibo_id uuid, baixa_id uuid, numero bigint, criado_em timestamptz, valor_pago numeric, formas text, parcelas text, usuario text,
               desfeito boolean, pode_desfazer boolean, substitui_numero bigint, substituido_por_numero bigint)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_permissao(u.id, 'financeiro.receber_ver');
  return query
  select r.id, b.id, r.numero, r.criado_em, b.valor_pago,
         (select string_agg(f.nome, ' + ') from public.baixa_pagamentos p join public.formas_pagamento f on f.id = p.forma_id where p.baixa_id = b.id),
         (select string_agg(t.parcela || '/' || t.total_parcelas, ', ' order by t.vencimento) from public.baixa_parcelas bp join public.titulos t on t.id = bp.titulo_id where bp.baixa_id = b.id),
         us.nome, r.desfeito, not r.desfeito and interno.data_local(b.criado_em) = public.hoje(),
         (select x.numero from public.recibos x where x.id = r.substitui_recibo_id), (select x.numero from public.recibos x where x.id = r.substituido_por_id)
  from public.recibos r join public.baixas b on b.recibo_id = r.id left join public.usuarios us on us.id = b.usuario_id
  where r.cliente_id = p_cliente_id and r.loja_id = any (interno.rls_lojas_visiveis())
  order by r.criado_em desc;
end
$$;
comment on function public.recibos_cliente(uuid) is 'area=prazo; telas=H14; situacao=pronta; Aba Pagamentos e recibos: parcelas pagas, forma, valor, quem deu baixa e se ainda pode desfazer (mesmo dia).';

create or replace function public.extrato_cliente(p_cliente_id uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_permissao(u.id, 'financeiro.receber_ver');
  return jsonb_build_object(
    'cliente', (select jsonb_build_object('id', c.id, 'nome', c.nome, 'telefone', c.telefone, 'documento', c.documento, 'limite', c.limite_prazo,
                'bloqueado', c.bloqueado_prazo) from public.clientes c where c.id = p_cliente_id),
    'compras', (select coalesce(jsonb_agg(jsonb_build_object('venda_id', v.id, 'tipo', v.tipo, 'numero', v.numero, 'data', v.finalizada_em, 'total', v.total,
                'cancelada', v.situacao = 'cancelada',
                'produtos', (select jsonb_agg(jsonb_build_object('descricao', i.descricao, 'quantidade', i.quantidade, 'preco_unitario', i.preco_unitario, 'total', i.total))
                             from public.venda_itens i where i.venda_id = v.id and not i.cancelado),
                'parcelas', (select jsonb_agg(jsonb_build_object('titulo_id', t.id, 'parcela', t.parcela, 'total_parcelas', t.total_parcelas, 'vencimento', t.vencimento,
                             'valor', t.valor, 'principal_aberto', t.principal_aberto, 'situacao', t.situacao, 'dias_atraso', x.dias_atraso,
                             'multa', x.multa, 'juros', x.juros, 'total_hoje', x.total) order by t.parcela)
                             from public.titulos t cross join lateral interno.valores_titulo(t.id) x where t.venda_id = v.id)
               ) order by v.finalizada_em), '[]')
               from public.vendas v where exists (select 1 from public.titulos t where t.venda_id = v.id and t.cliente_id = p_cliente_id)
                 and v.loja_id = any (interno.rls_lojas_visiveis())),
    'total_hoje', (select coalesce(sum(x.total), 0) from public.titulos t cross join lateral interno.valores_titulo(t.id) x
                   where t.cliente_id = p_cliente_id and t.situacao = 'aberto' and t.loja_id = any (interno.rls_lojas_visiveis())),
    'agora', public.agora());
end
$$;
comment on function public.extrato_cliente(uuid) is 'area=prazo; telas=H14; situacao=pronta; retorno=ExtratoCliente; Compras a prazo com produtos e parcelas (vencida com multa e juros) e o total em aberto hoje. Também serve a aba Compras a prazo e a mensagem de cobrança.';

-- RLS ---------------------------------------------------------------------------
alter table public.titulos enable row level security;
alter table public.abatimentos enable row level security;
alter table public.recibos enable row level security;
alter table public.baixas enable row level security;
alter table public.baixa_parcelas enable row level security;
alter table public.baixa_pagamentos enable row level security;
create policy titulos_ler on public.titulos for select to authenticated
  using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]) and (select interno.rls_eh_usuario()));
create policy abatimentos_ler on public.abatimentos for select to authenticated
  using (exists (select 1 from public.titulos t where t.id = titulo_id and t.loja_id = any ((select interno.rls_lojas_visiveis())::uuid[])));
create policy recibos_ler on public.recibos for select to authenticated
  using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]) and (select interno.rls_tem_permissao('financeiro.receber_ver')));
create policy baixas_ler on public.baixas for select to authenticated
  using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]) and (select interno.rls_tem_permissao('financeiro.receber_ver')));
create policy baixa_parcelas_ler on public.baixa_parcelas for select to authenticated
  using (exists (select 1 from public.baixas b where b.id = baixa_id and b.loja_id = any ((select interno.rls_lojas_visiveis())::uuid[])));
create policy baixa_pagamentos_ler on public.baixa_pagamentos for select to authenticated
  using (exists (select 1 from public.baixas b where b.id = baixa_id and b.loja_id = any ((select interno.rls_lojas_visiveis())::uuid[])));

select interno.marcar_tabela_teste(t) from unnest(array['public.titulos', 'public.abatimentos', 'public.recibos', 'public.baixas',
  'public.baixa_parcelas', 'public.baixa_pagamentos']::regclass[]) t;

do $$ begin perform interno.aplicar_grants(); end $$;
