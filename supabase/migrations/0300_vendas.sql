-- 0300 · Vendas (cartão BD-04): venda aberta gravada a cada item, reserva entre terminais,
-- até 4 abertas por caixa e por aplicativo, finalização numa transação com numeração por loja (DAV)
-- e por série do terminal (NFC-e, P8), cancelamento, troca (P11), devolução e importação no NFC-e (P1).

create table public.vendas (
  id                uuid primary key default gen_random_uuid(),
  loja_id           uuid not null references public.lojas(id),
  terminal_id       uuid references public.terminais(id),       -- nulo em pedido do site
  caixa_id          uuid,                                       -- FK em 0400
  tipo              text not null check (tipo in ('dav', 'nfce')),
  origem            text not null default 'caixa' check (origem in ('caixa', 'site')),
  numero            bigint,                                     -- tirado na finalização
  serie             smallint not null default 0,                -- DAV: 0; NFC-e: série do terminal
  situacao          text not null default 'aberta' check (situacao in ('aberta', 'finalizada', 'cancelada', 'importada')),
  cliente_id        uuid,                                       -- FK em 0500
  cpf_na_nota       text check (cpf_na_nota is null or cpf_na_nota ~ '^(\d{11}|\d{14})$'),
  observacao        text,
  qtd_itens         integer not null default 0,
  subtotal          numeric(12,2) not null default 0,  -- soma de quantidade × preço de tabela dos itens ativos
  desconto_itens    numeric(12,2) not null default 0,  -- preço reduzido no F10
  desconto_valor    numeric(12,2) not null default 0 check (desconto_valor >= 0),   -- F8 no pagamento
  acrescimo_valor   numeric(12,2) not null default 0 check (acrescimo_valor >= 0),
  total             numeric(12,2) not null default 0,
  credito_troca     numeric(12,2) not null default 0 check (credito_troca >= 0),   -- P11: crédito de troca aplicado
  troco             numeric(12,2) not null default 0 check (troco >= 0),
  devolvido_valor   numeric(12,2) not null default 0,
  usuario_id        uuid references public.usuarios(id),        -- operador que abriu
  finalizada_por    uuid references public.usuarios(id),
  colaborador_id    uuid,                                       -- e-commerce: colaborador do link (FK em 0900)
  origem_dav_id     uuid references public.vendas(id),          -- NFC-e importada de um DAV (P1)
  nfce_importada_id uuid references public.vendas(id),          -- DAV que virou NFC-e (P12)
  uuid_local        uuid unique,                                -- idempotência da fila offline
  aberta_em         timestamptz not null default public.agora(),
  finalizada_em     timestamptz,
  cancelada_em      timestamptz,
  cancelada_por     uuid references public.usuarios(id),
  check (situacao = 'aberta' or situacao = 'cancelada' or numero is not null)
);
create unique index vendas_numero_unico on public.vendas (loja_id, tipo, serie, numero) where numero is not null;
create index vendas_abertas on public.vendas (terminal_id, tipo) where situacao = 'aberta';
create index vendas_caixa on public.vendas (caixa_id);
create index vendas_cliente on public.vendas (cliente_id, finalizada_em desc);
create index vendas_loja_data on public.vendas (loja_id, finalizada_em);

create table public.venda_itens (
  id                  uuid primary key default gen_random_uuid(),
  venda_id            uuid not null references public.vendas(id) on delete cascade,
  produto_id          uuid not null references public.produtos(id),
  codigo              integer not null,
  descricao           text not null,
  unidade             text not null default 'UN',
  quantidade          integer not null check (quantidade > 0),   -- só inteiro (sem fração, sem zero)
  preco_tabela        numeric(12,2) not null,                    -- preço do cadastro (ou atacado) ao lançar
  preco_unitario      numeric(12,2) not null check (preco_unitario >= 0),  -- muda no F10
  desconto_autorizado boolean not null default false,             -- F10 abaixo do limite já autorizado
  total               numeric(12,2) generated always as (round(quantidade * preco_unitario, 2)) stored,
  custo_unitario      numeric(12,2),
  cancelado           boolean not null default false,
  cancelado_em        timestamptz,
  cancelado_por       uuid references public.usuarios(id),
  criado_em           timestamptz not null default clock_timestamp(),
  criado_por          uuid references public.usuarios(id)
);
create index venda_itens_venda on public.venda_itens (venda_id, criado_em);
create index venda_itens_produto on public.venda_itens (produto_id);

create table public.venda_pagamentos (
  id             uuid primary key default gen_random_uuid(),
  venda_id       uuid not null references public.vendas(id) on delete cascade,
  forma_id       uuid not null,  -- FK em 0700
  tipo           text not null,  -- cópia do tipo da forma
  valor          numeric(12,2) not null check (valor > 0),
  parcelas       smallint not null default 1,
  nsu            text,
  ativo          boolean not null default true,  -- false quando substituído por alterar_forma_pagamento
  substituido_em timestamptz,
  criado_em      timestamptz not null default public.agora()
);
create index venda_pagamentos_venda on public.venda_pagamentos (venda_id);

-- Reserva da frente: uma linha por venda aberta × produto (todos os terminais e o site, P6).
create table public.reservas (
  venda_id   uuid not null references public.vendas(id) on delete cascade,
  produto_id uuid not null references public.produtos(id),
  loja_id    uuid not null references public.lojas(id),
  quantidade integer not null check (quantidade > 0),
  atualizado_em timestamptz not null default public.agora(),
  primary key (venda_id, produto_id)
);
create index reservas_produto on public.reservas (loja_id, produto_id);

create table public.cancelamentos (
  id                     uuid primary key default gen_random_uuid(),
  venda_id               uuid not null unique references public.vendas(id),
  caixa_id               uuid,
  motivo                 text not null check (motivo in ('cliente_desistiu', 'erro_lancamento', 'produto_defeito', 'outro')),
  observacao             text,
  dinheiro_devolvido     numeric(12,2) not null default 0,
  credito_devolvido      numeric(12,2) not null default 0,
  estornos               jsonb not null default '[]',
  usuario_id             uuid not null references public.usuarios(id),
  autorizador_id         uuid references public.usuarios(id),
  criado_em              timestamptz not null default public.agora()
);

create table public.trocas (
  id               uuid primary key default gen_random_uuid(),
  loja_id          uuid not null references public.lojas(id),
  numero           bigint not null,
  venda_origem_id  uuid not null references public.vendas(id),
  venda_destino_id uuid references public.vendas(id),  -- venda aberta onde entra o crédito de troca
  caixa_id         uuid,
  ticket           text,
  valor_credito    numeric(12,2) not null check (valor_credito > 0),
  sobra_credito    numeric(12,2) not null default 0,
  situacao         text not null default 'aberta' check (situacao in ('aberta', 'usada', 'desfeita')),
  usuario_id       uuid not null references public.usuarios(id),
  autorizador_id   uuid references public.usuarios(id),
  criado_em        timestamptz not null default public.agora(),
  desfeita_em      timestamptz,
  unique (loja_id, numero)
);

create table public.troca_itens (
  id             uuid primary key default gen_random_uuid(),
  troca_id       uuid not null references public.trocas(id) on delete cascade,
  venda_item_id  uuid not null references public.venda_itens(id),
  produto_id     uuid not null references public.produtos(id),
  quantidade     integer not null check (quantidade > 0),
  valor_unitario numeric(12,2) not null,  -- valor pago de fato, com o desconto da venda
  volta_estoque  boolean not null default true
);

create table public.devolucoes (
  id              uuid primary key default gen_random_uuid(),
  loja_id         uuid not null references public.lojas(id),
  numero          bigint not null,
  venda_id        uuid not null references public.vendas(id),
  caixa_id        uuid,
  forma_reembolso text not null check (forma_reembolso in ('dinheiro', 'credito_cliente', 'forma')),
  forma_id        uuid,
  cliente_id      uuid,
  valor_total     numeric(12,2) not null check (valor_total > 0),
  abatido_prazo   numeric(12,2) not null default 0,
  reembolsado     numeric(12,2) not null default 0,
  usuario_id      uuid not null references public.usuarios(id),
  autorizador_id  uuid references public.usuarios(id),
  criado_em       timestamptz not null default public.agora(),
  unique (loja_id, numero)
);

create table public.devolucao_itens (
  id             uuid primary key default gen_random_uuid(),
  devolucao_id   uuid not null references public.devolucoes(id) on delete cascade,
  venda_item_id  uuid not null references public.venda_itens(id),
  produto_id     uuid not null references public.produtos(id),
  quantidade     integer not null check (quantidade > 0),
  valor_unitario numeric(12,2) not null,
  volta_estoque  boolean not null default true
);

-- Funções internas ---------------------------------------------------------------

create or replace function interno.caixa_aberto_terminal(p_terminal uuid)
returns uuid
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  cid uuid;
begin
  select id into cid from public.caixas where terminal_id = p_terminal and fechado_em is null;
  if cid is null then perform interno.erro('caixa_fechado', 'Caixa fechado'); end if;
  return cid;
end
$$;

-- Venda aberta para mexer: trava, confere situação, loja, permissão do aplicativo e caixa aberto.
create or replace function interno.venda_aberta(p_venda uuid, p_usuario uuid)
returns public.vendas
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.vendas;
  cid uuid;
begin
  select * into v from public.vendas where id = p_venda for update;
  if not found then perform interno.erro('venda_inexistente', 'Venda não encontrada'); end if;
  if v.situacao <> 'aberta' then perform interno.erro('venda_nao_aberta', 'Esta venda já foi finalizada ou cancelada'); end if;
  perform interno.exigir_loja(p_usuario, v.loja_id);
  if v.origem = 'caixa' then
    perform interno.exigir_permissao(p_usuario, case v.tipo when 'nfce' then 'nfce.vender' else 'caixa.vender' end);
    cid := interno.caixa_aberto_terminal(v.terminal_id);
    if v.caixa_id is distinct from cid then
      update public.vendas set caixa_id = cid where id = v.id;
      v.caixa_id := cid;
    end if;
  else
    perform interno.exigir_permissao(p_usuario, 'loja.pedidos');
  end if;
  return v;
end
$$;

-- Recalcula a reserva de um produto numa venda aberta.
create or replace function interno.atualizar_reserva(p_venda uuid, p_produto uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  q integer;
  lj uuid;
begin
  select loja_id into lj from public.vendas where id = p_venda;
  select coalesce(sum(quantidade), 0) into q from public.venda_itens where venda_id = p_venda and produto_id = p_produto and not cancelado;
  if q > 0 then
    insert into public.reservas (venda_id, produto_id, loja_id, quantidade) values (p_venda, p_produto, lj, q)
    on conflict (venda_id, produto_id) do update set quantidade = excluded.quantidade, atualizado_em = public.agora();
  else
    delete from public.reservas where venda_id = p_venda and produto_id = p_produto;
  end if;
end
$$;

-- Recalcula os totais da venda aberta (barra de vendas e tempo real).
create or replace function interno.recalcular_venda(p_venda uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.vendas v set
    qtd_itens = s.qtd, subtotal = s.bruto, desconto_itens = s.desc_itens,
    total = greatest(s.bruto - s.desc_itens - v.desconto_valor + v.acrescimo_valor, 0)
  from (select coalesce(sum(quantidade), 0)::int as qtd,
               coalesce(sum(round(quantidade * preco_tabela, 2)), 0) as bruto,
               coalesce(sum(round(quantidade * preco_tabela, 2) - total), 0) as desc_itens
        from public.venda_itens where venda_id = p_venda and not cancelado) s
  where v.id = p_venda;
end
$$;

-- Mensagem do caixa quando não há estoque na frente (D05, D1: Fundo, não Matriz).
create or replace function interno.mensagem_sem_estoque(p_loja uuid, p_produto uuid, p_disponivel integer)
returns text
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  fundo integer := interno.saldo(p_loja, p_produto, 'fundo');
begin
  if p_disponivel > 0 then
    return 'Só há ' || p_disponivel || ' disponível na frente de loja';
  elsif fundo > 0 then
    return 'Sem estoque na frente de loja. Há ' || fundo || ' no fundo de loja: peça a reposição';
  end if;
  return 'Em falta na frente e no fundo';
end
$$;

-- Limite de desconto do item: o do produto quando cadastrado (>0), senão o da loja.
create or replace function interno.limite_desconto_item(p_loja uuid, p_produto uuid)
returns numeric
language sql stable
security definer
set search_path = ''
as $$
  select coalesce(nullif((select desconto_max_pct from public.produtos where id = p_produto), 0),
                  (select desconto_max_sem_senha from public.configuracoes where loja_id = p_loja), 5)
$$;

-- RPCs ---------------------------------------------------------------------------

-- F7 / primeira leitura: abre venda no terminal. Devolve a venda vazia que já existir (não abre outra).
create or replace function public.abrir_venda(p_terminal_id uuid, p_tipo text default 'dav', p_uuid_local uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  t public.terminais;
  cid uuid;
  vid uuid;
  abertas integer;
begin
  if p_tipo not in ('dav', 'nfce') then perform interno.erro('tipo_invalido', 'Tipo de venda inválido'); end if;
  if p_uuid_local is not null then
    select id into vid from public.vendas where uuid_local = p_uuid_local;
    if vid is not null then return vid; end if;
  end if;
  select * into t from public.terminais where id = p_terminal_id;
  if not found then perform interno.erro('terminal_inexistente', 'Terminal não encontrado'); end if;
  perform interno.exigir_loja(u.id, t.loja_id);
  perform interno.exigir_permissao(u.id, case p_tipo when 'nfce' then 'nfce.vender' else 'caixa.vender' end);
  cid := interno.caixa_aberto_terminal(t.id);
  perform pg_advisory_xact_lock(hashtext('abrir_venda:' || t.id::text || p_tipo));

  select v.id into vid from public.vendas v
  where v.terminal_id = t.id and v.tipo = p_tipo and v.situacao = 'aberta' and v.credito_troca = 0
    and not exists (select 1 from public.venda_itens i where i.venda_id = v.id and not i.cancelado)
  order by v.aberta_em limit 1;
  if vid is not null then return vid; end if;

  select count(*) into abertas from public.vendas where terminal_id = t.id and tipo = p_tipo and situacao = 'aberta';
  if abertas >= 4 then perform interno.erro('limite_vendas', 'Máximo de 4 vendas abertas por caixa'); end if;

  insert into public.vendas (loja_id, terminal_id, caixa_id, tipo, usuario_id, uuid_local)
  values (t.loja_id, t.id, cid, p_tipo, u.id, p_uuid_local) returning id into vid;
  return vid;
end
$$;
comment on function public.abrir_venda(uuid, text, uuid) is 'area=vendas; telas=D04,N01,D11; situacao=pronta; F7: abre venda no terminal (dav ou nfce). Se já há uma venda vazia, devolve ela. Máximo de 4 abertas por caixa e aplicativo.';

-- Barra de vendas (Venda 1, Venda 2…) do terminal.
create or replace function public.vendas_abertas(p_terminal_id uuid, p_tipo text default 'dav')
returns table (id uuid, posicao integer, qtd_itens integer, total numeric, credito_troca numeric, cliente_id uuid, cliente_primeiro_nome text, aberta_em timestamptz)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  lj uuid;
begin
  select t.loja_id into lj from public.terminais t where t.id = p_terminal_id;
  perform interno.exigir_loja(u.id, lj);
  return query
  select v.id, (row_number() over (order by v.aberta_em))::int, v.qtd_itens, v.total, v.credito_troca, v.cliente_id,
         split_part(c.nome, ' ', 1), v.aberta_em
  from public.vendas v left join public.clientes c on c.id = v.cliente_id
  where v.terminal_id = p_terminal_id and v.tipo = p_tipo and v.situacao = 'aberta'
  order by v.aberta_em;
end
$$;
comment on function public.vendas_abertas(uuid, text) is 'area=vendas; telas=D04,N01,D22; situacao=pronta; Vendas abertas do terminal no aplicativo, em ordem (Venda 1, 2…), com itens, total e primeiro nome do cliente.';

-- Lança item (venda gravada no servidor a cada item). Recusa o que não está disponível na frente.
create or replace function public.lancar_item(p_venda_id uuid, p_produto_id uuid, p_quantidade integer default 1)
returns table (item_id uuid, preco_unitario numeric, total_venda numeric, qtd_itens integer, disponivel_frente integer, minimo_frente integer, alerta_estoque text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  p public.produtos;
  cfg public.configuracoes;
  frente integer;
  reserv integer;
  minimo integer;
  preco numeric;
  iid uuid;
  resto integer;
begin
  v := interno.venda_aberta(p_venda_id, u.id);
  if p_quantidade is null or p_quantidade <= 0 then
    perform interno.erro('quantidade_invalida', 'Só quantidade inteira maior que zero');
  end if;
  select * into p from public.produtos where id = p_produto_id;
  if not found or not p.ativo then perform interno.erro('produto_inativo', 'Produto inativo ou não encontrado'); end if;
  select * into cfg from public.configuracoes where loja_id = v.loja_id;

  -- trava o saldo da frente para a conta de reserva não correr com outro terminal
  insert into public.estoque_saldos (produto_id, loja_id, local) values (p.id, v.loja_id, 'frente') on conflict do nothing;
  select s.quantidade, s.minimo into frente, minimo from public.estoque_saldos s
  where s.produto_id = p.id and s.loja_id = v.loja_id and s.local = 'frente' for update;
  reserv := interno.reservado(v.loja_id, p.id);
  if frente - reserv < p_quantidade then
    perform interno.erro('sem_estoque_frente', interno.mensagem_sem_estoque(v.loja_id, p.id, greatest(frente - reserv, 0)));
  end if;

  preco := p.preco_venda;
  if cfg.preco_atacado_ativo and p.preco_atacado is not null and p.qtd_min_atacado is not null and p_quantidade >= p.qtd_min_atacado then
    preco := p.preco_atacado;
  end if;

  insert into public.venda_itens (venda_id, produto_id, codigo, descricao, unidade, quantidade, preco_tabela, preco_unitario, custo_unitario, criado_por)
  values (v.id, p.id, p.codigo, p.descricao, p.unidade, p_quantidade, preco, preco, p.custo, u.id)
  returning id into iid;
  perform interno.atualizar_reserva(v.id, p.id);
  perform interno.recalcular_venda(v.id);

  resto := frente - reserv - p_quantidade;
  return query
  select iid, preco, vv.total, vv.qtd_itens, resto, minimo,
         case when minimo > 0 and resto <= minimo then p.descricao || ' ficou com ' || resto || ' na frente · mínimo ' || minimo end
  from public.vendas vv where vv.id = v.id;
end
$$;
comment on function public.lancar_item(uuid, uuid, integer) is 'area=vendas; telas=D03,D04,D04b,D05,N01; situacao=pronta; retorno=LancarItem; Lança o produto (quantidade inteira). Recusa sem estoque na frente com a mensagem do fundo (D05) e devolve o alerta de estoque baixo (P14).';

-- "-n": cancela o item. Sem senha, a não ser que Configurações peça.
create or replace function public.cancelar_item(p_item_id uuid, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  it public.venda_itens;
  v public.vendas;
begin
  select * into it from public.venda_itens where id = p_item_id;
  if not found then perform interno.erro('item_inexistente', 'Item não encontrado'); end if;
  v := interno.venda_aberta(it.venda_id, u.id);
  if it.cancelado then perform interno.erro('item_cancelado', 'Este item já foi cancelado'); end if;
  if (select cancelar_item_pede_senha from public.configuracoes where loja_id = v.loja_id) then
    perform interno.autorizacao('venda.cancelar_item', p_token, 'venda_itens', it.id, null, v.loja_id);
  end if;
  update public.venda_itens set cancelado = true, cancelado_em = public.agora(), cancelado_por = u.id where id = it.id;
  perform interno.atualizar_reserva(v.id, it.produto_id);
  perform interno.recalcular_venda(v.id);
end
$$;
comment on function public.cancelar_item(uuid, uuid) is 'area=vendas; telas=D06; situacao=pronta; Cancela o item (o cupom renumera os ativos). Pede token só se Configurações › cancelar item pede senha.';

-- F10: novo preço unitário do item. Abaixo do limite pede a senha na hora.
create or replace function public.alterar_preco_item(p_item_id uuid, p_preco_unitario numeric, p_token uuid default null)
returns table (desconto_pct numeric, precisou_autorizar boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  it public.venda_itens;
  v public.vendas;
  pct numeric;
  limite numeric;
  aut boolean := false;
begin
  select * into it from public.venda_itens where id = p_item_id;
  if not found or it.cancelado then perform interno.erro('item_inexistente', 'Item não encontrado'); end if;
  v := interno.venda_aberta(it.venda_id, u.id);
  if p_preco_unitario is null or p_preco_unitario <= 0 then perform interno.erro('preco_invalido', 'Informe um preço maior que zero'); end if;
  pct := round(greatest(it.preco_tabela - p_preco_unitario, 0) / it.preco_tabela * 100, 2);
  limite := interno.limite_desconto_item(v.loja_id, it.produto_id);
  if pct > limite then
    perform interno.autorizacao('venda.desconto_acima_limite', p_token, 'venda_itens', it.id,
      jsonb_build_object('desconto_pct', pct, 'limite_pct', limite, 'preco_de', it.preco_tabela, 'preco_para', p_preco_unitario), v.loja_id,
      'Desconto de ' || pct || '% acima do limite de ' || limite || '%');
    aut := true;
  end if;
  update public.venda_itens set preco_unitario = p_preco_unitario, desconto_autorizado = aut where id = it.id;
  perform interno.recalcular_venda(v.id);
  return query select pct, aut;
end
$$;
comment on function public.alterar_preco_item(uuid, numeric, uuid) is 'area=vendas; telas=D12; situacao=pronta; F10: troca o preço unitário. Desconto acima do limite (do produto ou da loja, padrão 5%) exige token de venda.desconto_acima_limite.';

create or replace function public.definir_cliente_venda(p_venda_id uuid, p_cliente_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  c record;
begin
  v := interno.venda_aberta(p_venda_id, u.id);
  if p_cliente_id is not null then
    select id, bloqueado, documento into c from public.clientes where id = p_cliente_id;
    if not found then perform interno.erro('cliente_inexistente', 'Cliente não encontrado'); end if;
    if c.bloqueado then perform interno.erro('cliente_bloqueado', 'Vendas bloqueadas, fale com o gerente'); end if;
  end if;
  update public.vendas set cliente_id = p_cliente_id,
    cpf_na_nota = case when tipo = 'nfce' and p_cliente_id is not null then coalesce(cpf_na_nota, c.documento) else cpf_na_nota end
  where id = v.id;
end
$$;
comment on function public.definir_cliente_venda(uuid, uuid) is 'area=vendas; telas=D13,D07,N01; situacao=pronta; F1: põe ou tira (null) o cliente da venda aberta. Cliente bloqueado: "Vendas bloqueadas, fale com o gerente".';

create or replace function public.definir_observacao_venda(p_venda_id uuid, p_observacao text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
begin
  v := interno.venda_aberta(p_venda_id, u.id);
  update public.vendas set observacao = nullif(left(trim(coalesce(p_observacao, '')), 300), '') where id = v.id;
end
$$;
comment on function public.definir_observacao_venda(uuid, text) is 'area=vendas; telas=D11,D04; situacao=pronta; F9: observação que sai impressa no cupom (até 300 caracteres).';

create or replace function public.definir_cpf_nota(p_venda_id uuid, p_documento text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  d text := interno.so_digitos(p_documento);
begin
  v := interno.venda_aberta(p_venda_id, u.id);
  if d is not null and not (interno.cpf_valido(d) or interno.cnpj_valido(d)) then
    perform interno.erro('documento_invalido', 'CPF ou CNPJ inválido');
  end if;
  update public.vendas set cpf_na_nota = d where id = v.id;
end
$$;
comment on function public.definir_cpf_nota(uuid, text) is 'area=vendas; telas=N01; situacao=pronta; CPF/CNPJ na nota (NFC-e). Vazio tira.';

-- F6: cancela o cupom em andamento (fica registrado como cancelado).
create or replace function public.cancelar_venda_aberta(p_venda_id uuid, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
begin
  v := interno.venda_aberta(p_venda_id, u.id);
  if v.credito_troca > 0 then
    perform interno.erro('venda_com_troca', 'Esta venda tem crédito de troca: desfaça a troca antes de cancelar');
  end if;
  if (select cancelar_cupom_pede_senha from public.configuracoes where loja_id = v.loja_id) then
    perform interno.autorizacao('venda.cancelar_cupom', p_token, 'vendas', v.id, null, v.loja_id);
  end if;
  update public.venda_itens set cancelado = true, cancelado_em = public.agora(), cancelado_por = u.id where venda_id = v.id and not cancelado;
  delete from public.reservas where venda_id = v.id;
  update public.vendas set situacao = 'cancelada', cancelada_em = public.agora(), cancelada_por = u.id where id = v.id;
  perform interno.recalcular_venda(v.id);
end
$$;
comment on function public.cancelar_venda_aberta(uuid, uuid) is 'area=vendas; telas=D04,N01; situacao=pronta; F6: cancela o cupom em andamento (registrado como cancelado, sem número). Libera a reserva.';

-- Finaliza a venda numa transação só.
-- p_pagamentos = [{"forma_id": "...", "valor": 50.00, "parcelas": 1, "nsu": null}, ...]
-- p_prazo      = {"parcelas": 1|2|3, "primeiro_vencimento": "2026-12-30"} quando há pagamento PRAZO
create or replace function public.finalizar_venda(
  p_venda_id uuid,
  p_pagamentos jsonb,
  p_desconto numeric default 0,
  p_acrescimo numeric default 0,
  p_prazo jsonb default null,
  p_token_desconto uuid default null,
  p_token_prazo uuid default null
)
returns table (venda_id uuid, tipo text, numero bigint, serie smallint, total numeric, troco numeric, sobra_credito numeric, nfce_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  cfg public.configuracoes;
  t public.terminais;
  cli record;
  pg record;
  it record;
  bruto numeric; desc_itens numeric; total_v numeric; pct numeric; limite numeric;
  restante numeric; pago numeric := 0; pago_sem_troco numeric := 0; troco_v numeric := 0; troco_max numeric := 0;
  credito_usado numeric := 0; prazo_valor numeric := 0; prazo_forma uuid; n_prazo integer := 0;
  sobra numeric := 0; troca_aplicada numeric;
  num bigint; ser smallint := 0; doc text;
  parcelas integer; primeiro date; valor_parcela numeric; i integer;
  em_aberto numeric;
  nid uuid;
  perfil_limite numeric;
  aut uuid;
  precisa_aut boolean;
begin
  v := interno.venda_aberta(p_venda_id, u.id);
  select * into cfg from public.configuracoes where loja_id = v.loja_id;
  select * into t from public.terminais where id = v.terminal_id;
  if v.origem <> 'caixa' then perform interno.erro('origem_invalida', 'Pedido do site é concluído pelo fluxo de pedidos'); end if;
  if not exists (select 1 from public.venda_itens where venda_itens.venda_id = v.id and not cancelado) then
    perform interno.erro('venda_vazia', 'A venda não tem itens');
  end if;

  -- Estoque da frente: trava os saldos em ordem e confere contra as reservas dos outros terminais.
  for it in select i.produto_id, sum(i.quantidade)::int as qtd from public.venda_itens i
            where i.venda_id = v.id and not i.cancelado group by i.produto_id order by i.produto_id loop
    insert into public.estoque_saldos (produto_id, loja_id, local) values (it.produto_id, v.loja_id, 'frente') on conflict do nothing;
    perform 1 from public.estoque_saldos s where s.produto_id = it.produto_id and s.loja_id = v.loja_id and s.local = 'frente' for update;
    if interno.saldo(v.loja_id, it.produto_id, 'frente') - interno.reservado(v.loja_id, it.produto_id, v.id) < it.qtd then
      perform interno.erro('sem_estoque_frente', (select descricao from public.produtos where id = it.produto_id) || ': ' ||
        interno.mensagem_sem_estoque(v.loja_id, it.produto_id,
          greatest(interno.saldo(v.loja_id, it.produto_id, 'frente') - interno.reservado(v.loja_id, it.produto_id, v.id), 0)));
    end if;
  end loop;

  -- Totais e limite de desconto.
  p_desconto := coalesce(p_desconto, 0); p_acrescimo := coalesce(p_acrescimo, 0);
  if p_desconto < 0 or p_acrescimo < 0 then perform interno.erro('valor_invalido', 'Desconto e acréscimo não podem ser negativos'); end if;
  select coalesce(sum(round(i.quantidade * i.preco_tabela, 2)), 0), coalesce(sum(round(i.quantidade * i.preco_tabela, 2) - i.total), 0)
    into bruto, desc_itens from public.venda_itens i where i.venda_id = v.id and not i.cancelado;
  total_v := bruto - desc_itens - p_desconto + p_acrescimo;
  if total_v < 0 then perform interno.erro('desconto_maior_que_total', 'O desconto não pode passar do total'); end if;
  pct := case when bruto > 0 then round((desc_itens + p_desconto) / bruto * 100, 2) else 0 end;
  limite := cfg.desconto_max_sem_senha;
  precisa_aut := pct > limite and (p_desconto > 0 or exists (
    select 1 from public.venda_itens i where i.venda_id = v.id and not i.cancelado and i.preco_unitario < i.preco_tabela and not i.desconto_autorizado));
  if precisa_aut then
    select pf.limite_desconto into perfil_limite from public.perfis pf where pf.id = u.perfil_id;
    if p_token_desconto is null and interno.tem_permissao(u.id, 'venda.desconto_acima_limite') and pct > perfil_limite and not u.principal then
      perform interno.erro('senha_supervisor', 'Desconto de ' || pct || '% acima do limite do seu perfil (' || perfil_limite || '%)', 'venda.desconto_acima_limite');
    end if;
    perform interno.autorizacao('venda.desconto_acima_limite', p_token_desconto, 'vendas', v.id,
      jsonb_build_object('desconto_pct', pct, 'limite_pct', limite), v.loja_id, 'Desconto de ' || pct || '% acima do limite de ' || limite || '%');
  end if;

  -- Crédito de troca (P11) entra primeiro.
  troca_aplicada := least(v.credito_troca, total_v);
  sobra := v.credito_troca - troca_aplicada;
  restante := total_v - troca_aplicada;

  if v.cliente_id is not null then
    select c.id, c.nome, c.bloqueado, c.bloqueado_prazo, c.limite_prazo, c.credito_saldo into cli from public.clientes c where c.id = v.cliente_id for update;
    if cli.bloqueado then perform interno.erro('cliente_bloqueado', 'Vendas bloqueadas, fale com o gerente'); end if;
  end if;

  -- Pagamentos.
  if jsonb_typeof(coalesce(p_pagamentos, '[]')) <> 'array' then perform interno.erro('pagamentos_invalidos', 'Pagamentos inválidos'); end if;
  for pg in select (e ->> 'forma_id')::uuid as forma_id, round((e ->> 'valor')::numeric, 2) as valor, f.tipo, f.aceita_troco, f.ativa, f.loja_id, f.nome
            from jsonb_array_elements(coalesce(p_pagamentos, '[]')) e
            left join public.formas_pagamento f on f.id = (e ->> 'forma_id')::uuid loop
    if pg.tipo is null or pg.loja_id <> v.loja_id or not pg.ativa then perform interno.erro('forma_invalida', 'Forma de pagamento inválida'); end if;
    if pg.valor is null or pg.valor <= 0 then perform interno.erro('valor_invalido', 'Informe um valor maior que zero em ' || pg.nome); end if;
    if pg.tipo = 'credito_cliente' then
      if v.cliente_id is null then perform interno.erro('cliente_obrigatorio', 'Crédito do cliente exige o cliente identificado (F1)'); end if;
      credito_usado := credito_usado + pg.valor;
      if credito_usado > cli.credito_saldo then
        perform interno.erro('credito_insuficiente', 'O valor passa do saldo do cliente (R$ ' || to_char(cli.credito_saldo, 'FM999G990D00') || ')');
      end if;
    elsif pg.tipo = 'prazo' then
      n_prazo := n_prazo + 1; prazo_valor := prazo_valor + pg.valor; prazo_forma := pg.forma_id;
    end if;
    if pg.aceita_troco then troco_max := troco_max + pg.valor; else pago_sem_troco := pago_sem_troco + pg.valor; end if;
    if pago_sem_troco > restante then
      perform interno.erro('valor_acima_restante', pg.nome || ' não aceita troco: o valor não pode passar do restante');
    end if;
    pago := pago + pg.valor;
  end loop;
  if pago < restante then perform interno.erro('pagamento_incompleto', 'Falta pagar R$ ' || to_char(restante - pago, 'FM999G990D00')); end if;
  troco_v := pago - restante;
  if troco_v > troco_max then perform interno.erro('troco_invalido', 'Troco só em forma que aceita troco'); end if;

  -- PRAZO.
  if n_prazo > 1 then perform interno.erro('prazo_repetido', 'Só um pagamento PRAZO por venda'); end if;
  if n_prazo = 1 then
    if not cfg.venda_prazo_ligada then perform interno.erro('prazo_desligado', 'Venda a prazo desligada'); end if;
    perform interno.exigir_permissao(u.id, 'venda.prazo');
    if v.cliente_id is null then perform interno.erro('cliente_obrigatorio', 'Venda a prazo exige o cliente identificado (F1)'); end if;
    if cli.bloqueado_prazo then perform interno.erro('prazo_bloqueado', 'Cliente bloqueado para venda a prazo'); end if;
    if coalesce(cli.limite_prazo, 0) <= 0 then perform interno.erro('sem_limite', 'Cliente sem limite para venda a prazo'); end if;
    select coalesce(sum(ti.principal_aberto), 0) into em_aberto from public.titulos ti where ti.cliente_id = v.cliente_id and ti.situacao = 'aberto';
    if em_aberto + prazo_valor > cli.limite_prazo then
      perform interno.erro('acima_do_limite', 'Acima do disponível: pode comprar a prazo até R$ ' || to_char(greatest(cli.limite_prazo - em_aberto, 0), 'FM999G990D00'));
    end if;
    if exists (select 1 from public.titulos ti where ti.cliente_id = v.cliente_id and ti.situacao = 'aberto' and ti.vencimento < public.hoje()) then
      perform interno.autorizacao('venda.prazo_cliente_vencido', p_token_prazo, 'vendas', v.id, null, v.loja_id, 'Cliente com parcela vencida');
    end if;
    parcelas := coalesce((p_prazo ->> 'parcelas')::int, 1);
    primeiro := coalesce((p_prazo ->> 'primeiro_vencimento')::date, public.hoje() + cfg.prazo_vencimento_dias);
    if parcelas < 1 or parcelas > cfg.prazo_max_parcelas then
      perform interno.erro('parcelas_invalidas', 'Parcelas: até ' || cfg.prazo_max_parcelas || 'x');
    end if;
    if primeiro <= public.hoje() or primeiro > public.hoje() + 120 then
      perform interno.erro('vencimento_invalido', 'O primeiro vencimento precisa ser depois de hoje e até 120 dias');
    end if;
  end if;

  -- Sobra de troca vira crédito do cliente (exige cliente).
  if sobra > 0 and cfg.sobra_troca_vira_credito and v.cliente_id is null then
    perform interno.erro('cliente_obrigatorio', 'A sobra da troca vira crédito: identifique o cliente (F1)');
  end if;

  -- Numeração (P8): DAV por loja; NFC-e pela série do terminal.
  if v.tipo = 'dav' then
    num := interno.proximo_numero(v.loja_id, 'dav', 0::smallint);
    doc := 'DAV ' || num;
  else
    ser := t.serie_nfce;
    num := interno.proximo_numero(v.loja_id, 'nfce', ser);
    doc := 'NFC-e ' || ser || '/' || num;
  end if;

  -- Baixa da frente.
  for it in select i.produto_id, sum(i.quantidade)::int as qtd from public.venda_itens i
            where i.venda_id = v.id and not i.cancelado group by i.produto_id order by i.produto_id loop
    perform interno.mover_estoque(v.loja_id, it.produto_id, 'frente', -it.qtd, 'venda', null, null, 'vendas', v.id, doc, v.caixa_id, u.id);
  end loop;
  delete from public.reservas where reservas.venda_id = v.id;

  -- Pagamentos, crédito do cliente e títulos.
  insert into public.venda_pagamentos (venda_id, forma_id, tipo, valor, parcelas, nsu)
  select v.id, (e ->> 'forma_id')::uuid, f.tipo, round((e ->> 'valor')::numeric, 2), coalesce((e ->> 'parcelas')::smallint, 1), e ->> 'nsu'
  from jsonb_array_elements(coalesce(p_pagamentos, '[]')) e join public.formas_pagamento f on f.id = (e ->> 'forma_id')::uuid;

  if credito_usado > 0 then
    perform interno.mover_credito(v.cliente_id, -credito_usado, 'uso_pagamento', doc, v.id, v.caixa_id, null, null, u.id, null);
  end if;
  if n_prazo = 1 then
    for i in 1..parcelas loop
      valor_parcela := case when i < parcelas then round(prazo_valor / parcelas, 2) else prazo_valor - round(prazo_valor / parcelas, 2) * (parcelas - 1) end;
      insert into public.titulos (loja_id, cliente_id, venda_id, parcela, total_parcelas, vencimento, valor, principal_aberto, juros_desde)
      values (v.loja_id, v.cliente_id, v.id, i, parcelas, (primeiro + make_interval(months => i - 1))::date, valor_parcela, valor_parcela,
              (primeiro + make_interval(months => i - 1))::date);
    end loop;
  end if;

  -- Trocas aplicadas ficam usadas; sobra vira crédito.
  update public.trocas set situacao = 'usada' where venda_destino_id = v.id and situacao = 'aberta';
  if sobra > 0 then
    if cfg.sobra_troca_vira_credito then
      perform interno.mover_credito(v.cliente_id, sobra, 'sobra_troca', doc, v.id, v.caixa_id, null, 'Sobra da troca', u.id, null);
    else
      troco_v := troco_v + sobra;
    end if;
  end if;

  update public.vendas set situacao = 'finalizada', numero = num, serie = ser, desconto_valor = p_desconto, acrescimo_valor = p_acrescimo,
    subtotal = bruto, desconto_itens = desc_itens, total = total_v, troco = troco_v, finalizada_em = public.agora(), finalizada_por = u.id
  where id = v.id;

  if v.tipo = 'nfce' then
    insert into public.nfce (venda_id, loja_id, terminal_id, serie, numero, valor_total, situacao)
    values (v.id, v.loja_id, v.terminal_id, ser, num, total_v, 'pendente') returning id into nid;
  end if;

  if v.cliente_id is not null then
    perform interno.recalcular_etiquetas(v.cliente_id);
  end if;

  return query select v.id, v.tipo, num, ser, total_v, troco_v, case when cfg.sobra_troca_vira_credito then sobra else 0 end, nid;
end
$$;
comment on function public.finalizar_venda(uuid, jsonb, numeric, numeric, jsonb, uuid, uuid) is 'area=vendas; telas=D07,D07b,D08,N01,N02; situacao=pronta; retorno=FinalizarVenda; Numa transação: caixa aberto, estoque da frente, formas (troco só em forma que aceita), crédito do cliente, PRAZO (limite, bloqueio, vencida pede token), desconto acima do limite pede token, número da loja (DAV) ou da série do terminal (NFC-e), baixa da frente, pagamentos, títulos e crédito.';

-- Detalhe da venda (D16, D10, N04).
create or replace function public.venda_detalhe(p_venda_id uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  r jsonb;
begin
  select * into v from public.vendas where id = p_venda_id;
  if not found then perform interno.erro('venda_inexistente', 'Venda não encontrada'); end if;
  perform interno.exigir_loja(u.id, v.loja_id);
  select to_jsonb(v) || jsonb_build_object(
    'loja', (select jsonb_build_object('codigo', l.codigo, 'nome', l.nome, 'nome_fantasia', l.nome_fantasia, 'razao_social', l.razao_social,
             'cnpj', l.cnpj, 'ie', l.ie, 'endereco', l.endereco, 'numero', l.numero, 'bairro', l.bairro, 'cidade', l.cidade, 'uf', l.uf,
             'telefone', l.telefone, 'provisorio', l.provisorio) from public.lojas l where l.id = v.loja_id),
    'terminal', (select jsonb_build_object('numero', te.numero, 'nome', te.nome) from public.terminais te where te.id = v.terminal_id),
    'operador', (select nome from public.usuarios where id = coalesce(v.finalizada_por, v.usuario_id)),
    'caixa_de', (select us.nome from public.caixas c join public.usuarios us on us.id = c.usuario_id where c.id = v.caixa_id),
    'cliente', (select jsonb_build_object('id', c.id, 'nome', c.nome, 'telefone', c.telefone, 'documento', c.documento) from public.clientes c where c.id = v.cliente_id),
    'itens', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'produto_id', i.produto_id, 'codigo', i.codigo, 'descricao', i.descricao,
               'unidade', i.unidade, 'quantidade', i.quantidade, 'preco_tabela', i.preco_tabela, 'preco_unitario', i.preco_unitario, 'total', i.total,
               'cancelado', i.cancelado, 'criado_em', i.criado_em) order by i.criado_em, i.id), '[]') from public.venda_itens i where i.venda_id = v.id),
    'pagamentos', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'forma_id', p.forma_id, 'forma', f.nome, 'tipo', p.tipo, 'valor', p.valor,
               'parcelas', p.parcelas, 'ativo', p.ativo) order by p.criado_em), '[]')
               from public.venda_pagamentos p join public.formas_pagamento f on f.id = p.forma_id where p.venda_id = v.id),
    'titulos', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'parcela', t.parcela, 'total_parcelas', t.total_parcelas,
               'vencimento', t.vencimento, 'valor', t.valor, 'principal_aberto', t.principal_aberto, 'situacao', t.situacao) order by t.parcela), '[]')
               from public.titulos t where t.venda_id = v.id),
    'cancelamento', (select to_jsonb(ca) || jsonb_build_object('autorizador', (select nome from public.usuarios where id = ca.autorizador_id))
               from public.cancelamentos ca where ca.venda_id = v.id),
    'devolucoes', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'numero', d.numero, 'valor_total', d.valor_total, 'criado_em', d.criado_em)), '[]')
               from public.devolucoes d where d.venda_id = v.id),
    'nfce', (select jsonb_build_object('id', n.id, 'serie', n.serie, 'numero', n.numero, 'chave', n.chave, 'protocolo', n.protocolo, 'situacao', n.situacao)
               from public.nfce n where n.venda_id = coalesce(v.nfce_importada_id, v.id)),
    'ticket_troca', case when v.numero is not null then 'T' || v.numero end,
    'data_limite_troca', case when v.finalizada_em is not null then interno.data_local(v.finalizada_em)
               + (select troca_prazo_dias from public.configuracoes where loja_id = v.loja_id) end
  ) into r;
  return r;
end
$$;
comment on function public.venda_detalhe(uuid) is 'area=vendas; telas=D16,D10,D17,D18,D19,N04,N08,D15; situacao=pronta; retorno=VendaDetalhe; Venda completa: loja (cabeçalho do cupom), terminal, operador, cliente, itens (com cancelados), pagamentos, títulos, cancelamento, devoluções, NFC-e e ticket de troca.';

create or replace function public.pre_visualizar_cupom(p_venda_id uuid)
returns jsonb
language sql stable
security definer
set search_path = ''
as $$
  select public.venda_detalhe(p_venda_id)
$$;
comment on function public.pre_visualizar_cupom(uuid) is 'area=vendas; telas=D10,N03; situacao=pronta; retorno=VendaDetalhe; Dados da bobina (mesmo formato de venda_detalhe).';

-- D16 / N04: DAVs e notas emitidas.
create or replace function public.vendas_emitidas(
  p_loja_id uuid, p_tipo text default 'dav', p_de date default null, p_ate date default null,
  p_filtro text default 'todos', p_busca text default null, p_terminal_id uuid default null
)
returns table (
  id uuid, numero bigint, serie smallint, finalizada_em timestamptz, cliente text, pagamento text, vendedor text,
  desconto numeric, total numeric, situacao text, devolvido boolean, terminal integer, nfce_situacao text, chave text
)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  b text := interno.normalizar(trim(coalesce(p_busca, '')));
  de date := coalesce(p_de, public.hoje());
  ate date := coalesce(p_ate, public.hoje());
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.exigir_permissao(u.id, 'venda.ver_emitidas');
  return query
  select v.id, v.numero, v.serie, v.finalizada_em, c.nome,
         (select string_agg(distinct f.nome, ' + ') from public.venda_pagamentos p join public.formas_pagamento f on f.id = p.forma_id
          where p.venda_id = v.id and p.ativo),
         us.nome, v.desconto_valor + v.desconto_itens, v.total, v.situacao, v.devolvido_valor > 0, te.numero::int,
         n.situacao, n.chave
  from public.vendas v
  left join public.clientes c on c.id = v.cliente_id
  left join public.usuarios us on us.id = coalesce(v.finalizada_por, v.usuario_id)
  left join public.terminais te on te.id = v.terminal_id
  left join public.nfce n on n.venda_id = v.id
  where v.loja_id = p_loja_id and v.tipo = p_tipo and v.numero is not null
    and interno.data_local(v.finalizada_em) between de and ate
    and (p_terminal_id is null or v.terminal_id = p_terminal_id)
    and case coalesce(p_filtro, 'todos')
          when 'finalizados' then v.situacao = 'finalizada'
          when 'cancelados' then v.situacao = 'cancelada'
          when 'importados' then v.situacao = 'importada'
          when 'devolvidos' then v.devolvido_valor > 0
          when 'autorizadas' then n.situacao = 'autorizada'
          when 'canceladas' then n.situacao = 'cancelada'
          when 'contingencia' then n.situacao = 'contingencia'
          when 'rejeitadas' then n.situacao = 'rejeitada'
          else true end
    and (b = '' or v.numero::text = b or interno.normalizar(c.nome) like '%' || b || '%'
         or exists (select 1 from public.venda_itens i where i.venda_id = v.id and interno.normalizar(i.descricao) like '%' || b || '%'))
  order by v.finalizada_em desc;
end
$$;
comment on function public.vendas_emitidas(uuid, text, date, date, text, text, uuid) is 'area=vendas; telas=D16,N04,N08; situacao=pronta; Lista do período (começa hoje). Filtros: todos, finalizados, cancelados, importados, devolvidos (DAV); autorizadas, canceladas, contingencia, rejeitadas (NFC-e). Busca por número, cliente ou produto.';

-- D16: alterar forma de pagamento de DAV finalizado (crédito do cliente e PRAZO ficam como estão).
create or replace function public.alterar_forma_pagamento(p_venda_id uuid, p_pagamentos jsonb, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  antes numeric; depois numeric; troco_max numeric;
begin
  select * into v from public.vendas where id = p_venda_id for update;
  if not found then perform interno.erro('venda_inexistente', 'Venda não encontrada'); end if;
  perform interno.exigir_loja(u.id, v.loja_id);
  if v.tipo <> 'dav' or v.situacao <> 'finalizada' then perform interno.erro('nao_se_aplica', 'Só DAV finalizado'); end if;
  if exists (select 1 from public.caixas c where c.id = v.caixa_id and c.fechado_em is not null) then
    perform interno.erro('caixa_fechado', 'O caixa desta venda já foi fechado');
  end if;
  perform interno.autorizacao('venda.alterar_pagamento', p_token, 'vendas', v.id, p_pagamentos, v.loja_id);
  select coalesce(sum(valor), 0) into antes from public.venda_pagamentos where venda_id = v.id and ativo and tipo not in ('credito_cliente', 'prazo');
  antes := antes - v.troco;
  select coalesce(sum(round((e ->> 'valor')::numeric, 2)), 0),
         coalesce(sum(round((e ->> 'valor')::numeric, 2)) filter (where f.aceita_troco), 0)
    into depois, troco_max
  from jsonb_array_elements(coalesce(p_pagamentos, '[]')) e join public.formas_pagamento f on f.id = (e ->> 'forma_id')::uuid
  where f.loja_id = v.loja_id and f.ativa and f.tipo not in ('credito_cliente', 'prazo') and (e ->> 'valor')::numeric > 0;
  if (select count(*) from jsonb_array_elements(coalesce(p_pagamentos, '[]'))) = 0 or depois - antes > troco_max or depois < antes then
    perform interno.erro('soma_diferente', 'As formas novas precisam somar o mesmo total (R$ ' || to_char(antes, 'FM999G990D00') || ')');
  end if;
  update public.venda_pagamentos set ativo = false, substituido_em = public.agora() where venda_id = v.id and ativo and tipo not in ('credito_cliente', 'prazo');
  insert into public.venda_pagamentos (venda_id, forma_id, tipo, valor, parcelas)
  select v.id, f.id, f.tipo, round((e ->> 'valor')::numeric, 2), coalesce((e ->> 'parcelas')::smallint, 1)
  from jsonb_array_elements(p_pagamentos) e join public.formas_pagamento f on f.id = (e ->> 'forma_id')::uuid;
  update public.vendas set troco = depois - antes where id = v.id;
end
$$;
comment on function public.alterar_forma_pagamento(uuid, jsonb, uuid) is 'area=vendas; telas=D16; situacao=pronta; Só DAV finalizado com caixa aberto. Formas novas somam o mesmo total; crédito do cliente e PRAZO ficam. Pede token (venda.alterar_pagamento).';

-- D17: o que acontece se cancelar.
create or replace function public.previa_cancelamento(p_venda_id uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  bloqueio text;
begin
  select * into v from public.vendas where id = p_venda_id;
  if not found then perform interno.erro('venda_inexistente', 'Venda não encontrada'); end if;
  perform interno.exigir_loja(u.id, v.loja_id);
  bloqueio := case
    when v.situacao = 'importada' then 'DAV importado: cancele a NFC-e'
    when v.situacao <> 'finalizada' then 'Esta venda não está finalizada'
    when v.devolvido_valor > 0 or exists (select 1 from public.devolucoes d where d.venda_id = v.id) then 'Venda que já teve devolução não pode ser cancelada'
    when exists (select 1 from public.titulos t where t.venda_id = v.id and t.principal_aberto < t.valor and t.situacao <> 'cancelado')
      then 'Esta venda tem parcela paga: primeiro desfaça as baixas em Contas a receber'
    when exists (select 1 from public.caixas c where c.id = v.caixa_id and c.fechado_em is not null)
      and not exists (select 1 from public.caixas c2 where c2.terminal_id = v.terminal_id and c2.fechado_em is null) then 'Caixa fechado'
  end;
  return jsonb_build_object(
    'pode_cancelar', bloqueio is null,
    'bloqueio', bloqueio,
    'produtos', (select coalesce(jsonb_agg(jsonb_build_object('descricao', i.descricao, 'quantidade', i.quantidade)), '[]')
                 from public.venda_itens i where i.venda_id = v.id and not i.cancelado),
    'sai_do_historico', v.cliente_id is not null,
    'dinheiro_devolver', coalesce((select sum(p.valor) from public.venda_pagamentos p where p.venda_id = v.id and p.ativo and p.tipo = 'dinheiro'), 0) - v.troco,
    'credito_volta', coalesce((select sum(p.valor) from public.venda_pagamentos p where p.venda_id = v.id and p.ativo and p.tipo = 'credito_cliente'), 0),
    'prazo_cancelado', coalesce((select sum(t.principal_aberto) from public.titulos t where t.venda_id = v.id and t.situacao = 'aberto'), 0),
    'estornos', (select coalesce(jsonb_agg(jsonb_build_object('forma', f.nome, 'tipo', p.tipo, 'valor', p.valor)), '[]')
                 from public.venda_pagamentos p join public.formas_pagamento f on f.id = p.forma_id
                 where p.venda_id = v.id and p.ativo and p.tipo in ('credito', 'debito', 'pix', 'vale', 'outro')));
end
$$;
comment on function public.previa_cancelamento(uuid) is 'area=vendas; telas=D17; situacao=pronta; retorno=PreviaCancelamento; Produtos que voltam à frente, dinheiro a devolver, crédito que volta, estornos e bloqueios (devolução, parcela paga, importado).';

-- D17: cancela venda finalizada (motivo e senha do supervisor). O dinheiro sai do caixa aberto do terminal.
create or replace function public.cancelar_venda_finalizada(p_venda_id uuid, p_motivo text, p_observacao text default null, p_token uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  previa jsonb;
  cid uuid;
  aut uuid;
  it record;
  cid_cancel uuid;
  doc text;
begin
  select * into v from public.vendas where id = p_venda_id for update;
  if not found then perform interno.erro('venda_inexistente', 'Venda não encontrada'); end if;
  previa := public.previa_cancelamento(p_venda_id);
  if not (previa ->> 'pode_cancelar')::boolean then perform interno.erro('cancelamento_bloqueado', previa ->> 'bloqueio'); end if;
  if p_motivo not in ('cliente_desistiu', 'erro_lancamento', 'produto_defeito', 'outro') then perform interno.erro('motivo_obrigatorio', 'Escolha o motivo'); end if;
  if p_motivo = 'outro' and nullif(trim(coalesce(p_observacao, '')), '') is null then perform interno.erro('observacao_obrigatoria', 'Descreva o motivo'); end if;
  cid := interno.caixa_aberto_terminal(v.terminal_id);
  aut := interno.autorizacao('venda.cancelar_finalizada', p_token, 'vendas', v.id, jsonb_build_object('motivo', p_motivo), v.loja_id, p_motivo);
  doc := case v.tipo when 'dav' then 'DAV ' || v.numero else 'NFC-e ' || v.serie || '/' || v.numero end || ' cancelado';

  for it in select i.produto_id, sum(i.quantidade)::int as qtd from public.venda_itens i where i.venda_id = v.id and not i.cancelado group by 1 loop
    perform interno.mover_estoque(v.loja_id, it.produto_id, 'frente', it.qtd, 'venda_cancelada', p_motivo, p_observacao, 'vendas', v.id, doc, cid, u.id);
  end loop;
  if (previa ->> 'credito_volta')::numeric > 0 then
    perform interno.mover_credito(v.cliente_id, (previa ->> 'credito_volta')::numeric, 'estorno_cancelamento', doc, v.id, cid, null, null, u.id, aut);
  end if;
  update public.titulos set situacao = 'cancelado', cancelado_em = public.agora() where venda_id = v.id and situacao = 'aberto';
  insert into public.cancelamentos (venda_id, caixa_id, motivo, observacao, dinheiro_devolvido, credito_devolvido, estornos, usuario_id, autorizador_id)
  values (v.id, cid, p_motivo, p_observacao, greatest((previa ->> 'dinheiro_devolver')::numeric, 0), (previa ->> 'credito_volta')::numeric,
          previa -> 'estornos', u.id, interno.autorizador_de(aut))
  returning id into cid_cancel;
  update public.vendas set situacao = 'cancelada', cancelada_em = public.agora(), cancelada_por = u.id where id = v.id;
  if v.cliente_id is not null then perform interno.recalcular_etiquetas(v.cliente_id); end if;
  return cid_cancel;
end
$$;
comment on function public.cancelar_venda_finalizada(uuid, text, text, uuid) is 'area=vendas; telas=D17,D16; situacao=pronta; Motivo (cliente_desistiu, erro_lancamento, produto_defeito, outro) e token (venda.cancelar_finalizada). Produtos voltam à frente, crédito volta, prazo em aberto cancelado. Bloqueia com devolução ou parcela paga.';

-- P1/N08: importa DAV finalizado no NFC-e (mesmo cliente, itens e pagamentos). O DAV vira "Importado".
create or replace function public.importar_dav_nfce(p_venda_id uuid, p_terminal_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  t public.terminais;
  nova uuid;
  num bigint;
  cid uuid;
begin
  select * into v from public.vendas where id = p_venda_id for update;
  if not found then perform interno.erro('venda_inexistente', 'Venda não encontrada'); end if;
  perform interno.exigir_loja(u.id, v.loja_id);
  perform interno.exigir_permissao(u.id, 'venda.importar_nfce');
  if v.tipo <> 'dav' or v.situacao <> 'finalizada' then perform interno.erro('nao_se_aplica', 'Só DAV finalizado pode ser importado'); end if;
  select * into t from public.terminais where id = p_terminal_id;
  if not found or t.loja_id <> v.loja_id then perform interno.erro('terminal_inexistente', 'Terminal de outra loja'); end if;
  cid := interno.caixa_aberto_terminal(t.id);
  num := interno.proximo_numero(v.loja_id, 'nfce', t.serie_nfce);
  insert into public.vendas (loja_id, terminal_id, caixa_id, tipo, numero, serie, situacao, cliente_id, cpf_na_nota, observacao, qtd_itens, subtotal,
    desconto_itens, desconto_valor, acrescimo_valor, total, credito_troca, troco, usuario_id, finalizada_por, origem_dav_id, finalizada_em)
  values (v.loja_id, t.id, cid, 'nfce', num, t.serie_nfce, 'finalizada', v.cliente_id,
    coalesce(v.cpf_na_nota, (select documento from public.clientes where id = v.cliente_id)), v.observacao, v.qtd_itens, v.subtotal,
    v.desconto_itens, v.desconto_valor, v.acrescimo_valor, v.total, v.credito_troca, v.troco, u.id, u.id, v.id, public.agora())
  returning id into nova;
  insert into public.venda_itens (venda_id, produto_id, codigo, descricao, unidade, quantidade, preco_tabela, preco_unitario, desconto_autorizado,
    custo_unitario, cancelado, cancelado_em, cancelado_por, criado_em, criado_por)
  select nova, produto_id, codigo, descricao, unidade, quantidade, preco_tabela, preco_unitario, desconto_autorizado, custo_unitario, cancelado,
    cancelado_em, cancelado_por, criado_em, criado_por from public.venda_itens where venda_id = v.id;
  insert into public.venda_pagamentos (venda_id, forma_id, tipo, valor, parcelas, nsu)
  select nova, forma_id, tipo, valor, parcelas, nsu from public.venda_pagamentos where venda_id = v.id and ativo;
  insert into public.nfce (venda_id, loja_id, terminal_id, serie, numero, valor_total, situacao)
  values (nova, v.loja_id, t.id, t.serie_nfce, num, v.total, 'pendente');
  update public.vendas set situacao = 'importada', nfce_importada_id = nova where id = v.id;
  return nova;
end
$$;
comment on function public.importar_dav_nfce(uuid, uuid) is 'area=vendas; telas=N08,D16; situacao=pronta; DAV finalizado vira NFC-e na série do terminal (sem mexer de novo no estoque, crédito ou títulos). DAV passa a importada.';

create or replace function public.ticket_troca(p_venda_id uuid)
returns table (codigo text, numero bigint, data_venda date, data_limite date, itens jsonb)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
begin
  select * into v from public.vendas where id = p_venda_id;
  if not found or v.numero is null then perform interno.erro('venda_inexistente', 'Venda não encontrada'); end if;
  perform interno.exigir_loja(u.id, v.loja_id);
  return query select 'T' || v.numero, v.numero, interno.data_local(v.finalizada_em),
    interno.data_local(v.finalizada_em) + (select troca_prazo_dias from public.configuracoes where loja_id = v.loja_id),
    (select coalesce(jsonb_agg(jsonb_build_object('descricao', i.descricao, 'quantidade', i.quantidade) order by i.criado_em), '[]')
     from public.venda_itens i where i.venda_id = v.id and not i.cancelado);
end
$$;
comment on function public.ticket_troca(uuid) is 'area=vendas; telas=D16; situacao=pronta; Ticket sem preços: T + número da venda e data limite da troca.';

-- Quanto de cada item ainda pode ser trocado ou devolvido, pelo valor pago de fato (desconto da venda aplicado).
create or replace function interno.itens_devolviveis(p_venda uuid)
returns table (venda_item_id uuid, produto_id uuid, descricao text, vendida integer, ja_devolvida integer, disponivel integer, valor_unitario numeric)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  v public.vendas;
  liquido numeric;
  fator numeric;
begin
  select * into v from public.vendas where id = p_venda;
  select coalesce(sum(total), 0) into liquido from public.venda_itens where venda_id = p_venda and not cancelado;
  fator := case when liquido > 0 then v.total / liquido else 1 end;
  return query
  select i.id, i.produto_id, i.descricao, i.quantidade,
         (coalesce((select sum(ti.quantidade) from public.troca_itens ti join public.trocas t on t.id = ti.troca_id
                    where ti.venda_item_id = i.id and t.situacao <> 'desfeita'), 0)
          + coalesce((select sum(di.quantidade) from public.devolucao_itens di where di.venda_item_id = i.id), 0))::int,
         0, round(i.preco_unitario * fator, 2)
  from public.venda_itens i where i.venda_id = p_venda and not i.cancelado;
end
$$;

create or replace function public.itens_para_troca(p_venda_id uuid)
returns table (venda_item_id uuid, produto_id uuid, descricao text, vendida integer, ja_devolvida integer, disponivel integer, valor_unitario numeric)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  lj uuid;
begin
  select loja_id into lj from public.vendas where id = p_venda_id;
  perform interno.exigir_loja(u.id, lj);
  return query select d.venda_item_id, d.produto_id, d.descricao, d.vendida, d.ja_devolvida, d.vendida - d.ja_devolvida, d.valor_unitario
               from interno.itens_devolviveis(p_venda_id) d;
end
$$;
comment on function public.itens_para_troca(uuid) is 'area=vendas; telas=D18,D19; situacao=pronta; Itens da venda com quanto ainda pode trocar/devolver e o valor pago de fato por unidade.';

-- D18 (P11): registra a troca; o crédito entra na venda aberta e aparece no F3.
-- p_itens = [{"venda_item_id": "...", "quantidade": 1}]
create or replace function public.registrar_troca(p_venda_origem_id uuid, p_venda_destino_id uuid, p_itens jsonb, p_ticket text default null, p_token uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  o public.vendas;
  d public.vendas;
  cfg public.configuracoes;
  it record;
  tid uuid;
  num bigint;
  valor numeric := 0;
  aut uuid;
  doc text;
begin
  d := interno.venda_aberta(p_venda_destino_id, u.id);
  perform interno.exigir_permissao(u.id, 'venda.troca');
  select * into o from public.vendas where id = p_venda_origem_id;
  if not found or o.loja_id <> d.loja_id then perform interno.erro('venda_inexistente', 'Venda de origem não encontrada'); end if;
  if o.situacao not in ('finalizada', 'importada') then perform interno.erro('nao_se_aplica', 'Só venda finalizada pode ser trocada'); end if;
  if exists (select 1 from public.titulos t where t.venda_id = o.id and t.situacao = 'aberto') then
    perform interno.erro('nao_implementado', 'nao_implementado: troca de venda a prazo (abater parcelas). Use a devolução.');
  end if;
  select * into cfg from public.configuracoes where loja_id = d.loja_id;
  if cfg.troca_exige_ticket and upper(trim(coalesce(p_ticket, ''))) <> 'T' || o.numero then
    perform interno.erro('ticket_invalido', 'Informe o número do ticket de troca desta venda');
  end if;
  if public.hoje() - interno.data_local(o.finalizada_em) > cfg.troca_prazo_dias then
    aut := interno.autorizacao('venda.troca_fora_prazo', p_token, 'vendas', o.id, null, o.loja_id, 'Troca fora do prazo');
  elsif cfg.troca_pede_senha then
    aut := interno.autorizacao('venda.devolucao_autorizar', p_token, 'vendas', o.id, null, o.loja_id, 'Troca');
  end if;
  num := interno.proximo_numero(o.loja_id, 'troca');
  doc := 'Troca ' || num || ' (venda ' || o.numero || ')';
  insert into public.trocas (loja_id, numero, venda_origem_id, venda_destino_id, caixa_id, ticket, valor_credito, usuario_id, autorizador_id)
  values (o.loja_id, num, o.id, d.id, d.caixa_id, p_ticket, 0.01, u.id, interno.autorizador_de(aut)) returning id into tid;
  for it in select (e ->> 'venda_item_id')::uuid as item_id, (e ->> 'quantidade')::int as qtd, x.produto_id, x.vendida, x.ja_devolvida, x.valor_unitario, x.descricao
            from jsonb_array_elements(coalesce(p_itens, '[]')) e
            join interno.itens_devolviveis(o.id) x on x.venda_item_id = (e ->> 'venda_item_id')::uuid loop
    if it.qtd is null or it.qtd <= 0 or it.qtd > it.vendida - it.ja_devolvida then
      perform interno.erro('quantidade_invalida', 'Quantidade maior que a disponível para troca: ' || it.descricao);
    end if;
    insert into public.troca_itens (troca_id, venda_item_id, produto_id, quantidade, valor_unitario, volta_estoque)
    values (tid, it.item_id, it.produto_id, it.qtd, it.valor_unitario, cfg.troca_volta_estoque);
    valor := valor + it.qtd * it.valor_unitario;
    if cfg.troca_volta_estoque then
      perform interno.mover_estoque(o.loja_id, it.produto_id, 'frente', it.qtd, 'troca', null, null, 'trocas', tid, doc, d.caixa_id, u.id);
    end if;
  end loop;
  if valor <= 0 then perform interno.erro('lista_vazia', 'Escolha os itens devolvidos'); end if;
  update public.trocas set valor_credito = valor where id = tid;
  update public.vendas set credito_troca = credito_troca + valor where id = d.id;
  if d.cliente_id is null and o.cliente_id is not null then update public.vendas set cliente_id = o.cliente_id where id = d.id; end if;
  return tid;
end
$$;
comment on function public.registrar_troca(uuid, uuid, jsonb, text, uuid) is 'area=vendas; telas=D18,D07b; situacao=pronta; P11: itens devolvidos pelo valor pago de fato viram crédito de troca na venda aberta. Prazo, ticket e senha conforme Configurações. Troca de venda a prazo ainda não implementada.';

-- F6 sem produto novo: desfaz a troca (produtos saem do estoque de novo e o crédito some).
create or replace function public.desfazer_troca(p_troca_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  t public.trocas;
  d public.vendas;
  it record;
begin
  select * into t from public.trocas where id = p_troca_id for update;
  if not found or t.situacao <> 'aberta' then perform interno.erro('troca_inexistente', 'Troca não encontrada ou já usada'); end if;
  d := interno.venda_aberta(t.venda_destino_id, u.id);
  for it in select * from public.troca_itens where troca_id = t.id and volta_estoque loop
    perform interno.mover_estoque(t.loja_id, it.produto_id, 'frente', -it.quantidade, 'troca_desfeita', null, null, 'trocas', t.id,
      'Troca ' || t.numero || ' desfeita', d.caixa_id, u.id);
  end loop;
  update public.trocas set situacao = 'desfeita', desfeita_em = public.agora() where id = t.id;
  update public.vendas set credito_troca = greatest(credito_troca - t.valor_credito, 0) where id = d.id;
end
$$;
comment on function public.desfazer_troca(uuid) is 'area=vendas; telas=D18,D04; situacao=pronta; Desfaz a troca ainda não usada: produtos saem da frente de novo e o crédito some da venda.';

-- D19: devolução. Venda a prazo abate das parcelas em aberto (a mais nova primeiro, P10); o resto volta pela forma escolhida.
create or replace function public.registrar_devolucao(
  p_venda_id uuid, p_itens jsonb, p_forma_reembolso text, p_forma_id uuid default null, p_cliente_id uuid default null,
  p_terminal_id uuid default null, p_token uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  cfg public.configuracoes;
  it record;
  did uuid;
  num bigint;
  valor numeric := 0;
  abatido numeric := 0;
  reembolso numeric;
  cid uuid;
  aut uuid;
  cliente uuid;
  doc text;
begin
  select * into v from public.vendas where id = p_venda_id for update;
  if not found then perform interno.erro('venda_inexistente', 'Venda não encontrada'); end if;
  perform interno.exigir_loja(u.id, v.loja_id);
  perform interno.exigir_permissao(u.id, 'venda.devolucao');
  if v.situacao not in ('finalizada', 'importada') then perform interno.erro('nao_se_aplica', 'Só venda finalizada pode ter devolução'); end if;
  if p_forma_reembolso not in ('dinheiro', 'credito_cliente', 'forma') then perform interno.erro('forma_invalida', 'Escolha a forma de reembolso'); end if;
  cid := interno.caixa_aberto_terminal(coalesce(p_terminal_id, v.terminal_id));
  select * into cfg from public.configuracoes where loja_id = v.loja_id;
  if public.hoje() - interno.data_local(v.finalizada_em) > cfg.troca_prazo_dias then
    aut := interno.autorizacao('venda.troca_fora_prazo', p_token, 'vendas', v.id, null, v.loja_id, 'Devolução fora do prazo');
  elsif cfg.devolucao_pede_senha then
    aut := interno.autorizacao('venda.devolucao_autorizar', p_token, 'vendas', v.id, null, v.loja_id, 'Devolução');
  else
    aut := interno.autorizacao('venda.devolucao', null, 'vendas', v.id, null, v.loja_id, 'Devolução');
  end if;
  cliente := coalesce(v.cliente_id, p_cliente_id);
  if p_forma_reembolso = 'credito_cliente' and cliente is null then
    perform interno.erro('cliente_obrigatorio', 'Crédito do cliente: informe CPF, CNPJ ou telefone de um cliente cadastrado');
  end if;
  num := interno.proximo_numero(v.loja_id, 'devolucao');
  doc := 'Devolução ' || num || ' (venda ' || v.numero || ')';
  insert into public.devolucoes (loja_id, numero, venda_id, caixa_id, forma_reembolso, forma_id, cliente_id, valor_total, usuario_id, autorizador_id)
  values (v.loja_id, num, v.id, cid, p_forma_reembolso, p_forma_id, cliente, 0.01, u.id, interno.autorizador_de(aut)) returning id into did;
  for it in select (e ->> 'venda_item_id')::uuid as item_id, (e ->> 'quantidade')::int as qtd, x.produto_id, x.vendida, x.ja_devolvida, x.valor_unitario, x.descricao
            from jsonb_array_elements(coalesce(p_itens, '[]')) e
            join interno.itens_devolviveis(v.id) x on x.venda_item_id = (e ->> 'venda_item_id')::uuid loop
    if it.qtd is null or it.qtd <= 0 or it.qtd > it.vendida - it.ja_devolvida then
      perform interno.erro('quantidade_invalida', 'Quantidade maior que a disponível para devolução: ' || it.descricao);
    end if;
    insert into public.devolucao_itens (devolucao_id, venda_item_id, produto_id, quantidade, valor_unitario, volta_estoque)
    values (did, it.item_id, it.produto_id, it.qtd, it.valor_unitario, cfg.troca_volta_estoque);
    valor := valor + it.qtd * it.valor_unitario;
    if cfg.troca_volta_estoque then
      perform interno.mover_estoque(v.loja_id, it.produto_id, 'frente', it.qtd, 'devolucao', null, null, 'devolucoes', did, doc, cid, u.id);
    end if;
  end loop;
  if valor <= 0 then perform interno.erro('lista_vazia', 'Escolha os itens devolvidos'); end if;
  abatido := interno.abater_parcelas(v.id, valor, did);
  reembolso := valor - abatido;
  if reembolso > 0 and p_forma_reembolso = 'credito_cliente' then
    perform interno.mover_credito(cliente, reembolso, 'devolucao', doc, v.id, cid, null, null, u.id, aut);
  end if;
  update public.devolucoes set valor_total = valor, abatido_prazo = abatido, reembolsado = reembolso where id = did;
  update public.vendas set devolvido_valor = devolvido_valor + valor where id = v.id;
  if v.cliente_id is not null then perform interno.recalcular_etiquetas(v.cliente_id); end if;
  return did;
end
$$;
comment on function public.registrar_devolucao(uuid, jsonb, text, uuid, uuid, uuid, uuid) is 'area=vendas; telas=D19; situacao=pronta; Itens pelo valor pago de fato; prazo abate parcelas em aberto (mais nova primeiro, P10); o resto volta em dinheiro, crédito do cliente (pede cliente) ou outra forma. Grava operador e quem autorizou.';

-- RLS ---------------------------------------------------------------------------
alter table public.vendas enable row level security;
alter table public.venda_itens enable row level security;
alter table public.venda_pagamentos enable row level security;
alter table public.reservas enable row level security;
alter table public.cancelamentos enable row level security;
alter table public.trocas enable row level security;
alter table public.troca_itens enable row level security;
alter table public.devolucoes enable row level security;
alter table public.devolucao_itens enable row level security;

create policy vendas_ler on public.vendas for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy venda_itens_ler on public.venda_itens for select to authenticated
  using (exists (select 1 from public.vendas v where v.id = venda_id and v.loja_id = any ((select interno.rls_lojas_visiveis())::uuid[])));
create policy venda_pagamentos_ler on public.venda_pagamentos for select to authenticated
  using (exists (select 1 from public.vendas v where v.id = venda_id and v.loja_id = any ((select interno.rls_lojas_visiveis())::uuid[])));
create policy reservas_ler on public.reservas for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy cancelamentos_ler on public.cancelamentos for select to authenticated
  using (exists (select 1 from public.vendas v where v.id = venda_id and v.loja_id = any ((select interno.rls_lojas_visiveis())::uuid[])));
create policy trocas_ler on public.trocas for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy troca_itens_ler on public.troca_itens for select to authenticated
  using (exists (select 1 from public.trocas t where t.id = troca_id and t.loja_id = any ((select interno.rls_lojas_visiveis())::uuid[])));
create policy devolucoes_ler on public.devolucoes for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy devolucao_itens_ler on public.devolucao_itens for select to authenticated
  using (exists (select 1 from public.devolucoes d where d.id = devolucao_id and d.loja_id = any ((select interno.rls_lojas_visiveis())::uuid[])));

select interno.marcar_tabela_teste(t) from unnest(array[
  'public.vendas', 'public.venda_itens', 'public.venda_pagamentos', 'public.cancelamentos', 'public.trocas', 'public.troca_itens',
  'public.devolucoes', 'public.devolucao_itens'
]::regclass[]) t;

do $$ begin perform interno.aplicar_grants(); end $$;
