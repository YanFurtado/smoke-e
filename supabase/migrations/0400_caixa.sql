-- 0400 · Caixa (cartão BD-05): abrir, sangria, suprimento, crédito lançado, fechamento com
-- "Há venda em andamento", divergência e desfazer no mesmo dia, fechamento automático à meia-noite (pg_cron).

create table public.caixas (
  id                      uuid primary key default gen_random_uuid(),
  loja_id                 uuid not null references public.lojas(id),
  terminal_id             uuid not null references public.terminais(id),
  usuario_id              uuid not null references public.usuarios(id),   -- "Caixa de [usuário]"
  aberto_por              uuid references public.usuarios(id),
  aberto_em               timestamptz not null default public.agora(),
  fundo_troco             numeric(12,2) not null default 0 check (fundo_troco >= 0),
  fechado_em              timestamptz,
  fechado_por             uuid references public.usuarios(id),
  fechado_automaticamente boolean not null default false,
  fechamento_cego         boolean not null default false,
  valores_informados      jsonb,   -- fechamento cego: {"<forma_id>": valor}
  resumo                  jsonb,   -- retrato do fechamento (comprovante)
  check (fechado_em is null or fechado_em >= aberto_em)
);
create unique index caixas_um_aberto_por_terminal on public.caixas (terminal_id) where fechado_em is null;
create index caixas_loja_data on public.caixas (loja_id, aberto_em);

create table public.movimentos_caixa (
  id              uuid primary key default gen_random_uuid(),
  caixa_id        uuid not null references public.caixas(id),
  loja_id         uuid not null references public.lojas(id),
  tipo            text not null check (tipo in ('sangria', 'suprimento', 'credito_cliente')),
  valor           numeric(12,2) not null check (valor > 0),
  justificativa   text,
  destino         text check (destino in ('conta_banco', 'pagamento_fornecedor')),  -- sangria (P9)
  conta_pagar_id  uuid,
  forma_id        uuid,     -- crédito lançado: forma em que recebeu
  cliente_id      uuid,
  usuario_id      uuid not null references public.usuarios(id),
  autorizador_id  uuid references public.usuarios(id),
  criado_em       timestamptz not null default public.agora()
);
create index movimentos_caixa_caixa on public.movimentos_caixa (caixa_id);

create table public.divergencias (
  id              uuid primary key default gen_random_uuid(),
  caixa_id        uuid not null references public.caixas(id),
  forma_id        uuid not null,
  valor_sistema   numeric(12,2) not null,
  valor_contado   numeric(12,2) not null check (valor_contado >= 0),
  diferenca       numeric(12,2) generated always as (valor_contado - valor_sistema) stored,
  motivo          text not null,
  observacao      text,
  usuario_id      uuid not null references public.usuarios(id),
  criado_em       timestamptz not null default public.agora(),
  desfeita_em     timestamptz,
  desfeita_por    uuid references public.usuarios(id),
  motivo_desfazer text
);
create index divergencias_caixa on public.divergencias (caixa_id);

alter table public.vendas add constraint vendas_caixa_fk foreign key (caixa_id) references public.caixas(id);
alter table public.estoque_movimentos add constraint estoque_movimentos_caixa_fk foreign key (caixa_id) references public.caixas(id);
alter table public.cancelamentos add constraint cancelamentos_caixa_fk foreign key (caixa_id) references public.caixas(id);
alter table public.trocas add constraint trocas_caixa_fk foreign key (caixa_id) references public.caixas(id);
alter table public.devolucoes add constraint devolucoes_caixa_fk foreign key (caixa_id) references public.caixas(id);

-- Resumo do caixa (fechamento, comprovante, HOST › Caixas). Conta as vendas daquele caixa, não do dia.
create or replace function interno.resumo_caixa(p_caixa uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  c public.caixas;
  r jsonb;
begin
  select * into c from public.caixas where id = p_caixa;
  if not found then perform interno.erro('caixa_inexistente', 'Caixa não encontrado'); end if;
  with
  vendas_cx as (
    -- vendas deste caixa; cancelada só sai se foi cancelada neste mesmo caixa (cancelada em outro: o estorno sai lá)
    select v.* from public.vendas v
    left join public.cancelamentos ca on ca.venda_id = v.id
    where v.caixa_id = c.id and v.origem_dav_id is null and v.numero is not null
      and (v.situacao in ('finalizada', 'importada') or (v.situacao = 'cancelada' and ca.caixa_id is distinct from c.id))
  ),
  pag as (
    select p.forma_id, sum(p.valor) as valor from public.venda_pagamentos p join vendas_cx v on v.id = p.venda_id
    where p.ativo group by p.forma_id
  ),
  troco as (select coalesce(sum(troco), 0) as v from vendas_cx),
  abatido as (
    select coalesce(sum(a.valor), 0) as v from public.abatimentos a join public.titulos t on t.id = a.titulo_id
    join vendas_cx v on v.id = t.venda_id
  ),
  credito_lancado as (
    select m.forma_id, sum(m.valor) as valor from public.movimentos_caixa m where m.caixa_id = c.id and m.tipo = 'credito_cliente' group by m.forma_id
  ),
  devol as (
    select d.forma_reembolso, d.forma_id, sum(d.reembolsado) as valor from public.devolucoes d where d.caixa_id = c.id group by 1, 2
  ),
  canc as (
    select coalesce(sum(ca.dinheiro_devolvido), 0) as v from public.cancelamentos ca join public.vendas v on v.id = ca.venda_id
    where ca.caixa_id = c.id and v.caixa_id is distinct from c.id
  ),
  mov as (
    select coalesce(sum(valor) filter (where tipo = 'sangria'), 0) as sangrias,
           coalesce(sum(valor) filter (where tipo = 'suprimento'), 0) as suprimentos
    from public.movimentos_caixa where caixa_id = c.id
  ),
  formas as (
    select f.id, f.nome, f.tipo, f.ordem,
      coalesce((select valor from pag where pag.forma_id = f.id), 0)
        - case when f.tipo = 'dinheiro' then (select v from troco) else 0 end
        - case when f.tipo = 'prazo' then (select v from abatido) else 0 end as vendas,
      coalesce((select valor from credito_lancado cl where cl.forma_id = f.id), 0) as recebido_clientes
    from public.formas_pagamento f where f.loja_id = c.loja_id
  ),
  dinheiro_forma as (select id from public.formas_pagamento where loja_id = c.loja_id and tipo = 'dinheiro' order by ordem limit 1),
  devol_dinheiro as (select coalesce(sum(valor), 0) as v from devol where forma_reembolso = 'dinheiro'
                     or (forma_reembolso = 'forma' and forma_id in (select id from public.formas_pagamento where tipo = 'dinheiro')))
  select jsonb_build_object(
    'caixa_id', c.id,
    'loja_id', c.loja_id,
    'terminal', (select jsonb_build_object('id', t.id, 'numero', t.numero, 'nome', t.nome) from public.terminais t where t.id = c.terminal_id),
    'caixa_de', (select nome from public.usuarios where id = c.usuario_id),
    'aberto_em', c.aberto_em,
    'fechado_em', c.fechado_em,
    'fechado_automaticamente', c.fechado_automaticamente,
    'fundo_troco', c.fundo_troco,
    'por_forma', (select coalesce(jsonb_agg(jsonb_build_object('forma_id', f.id, 'forma', f.nome, 'tipo', f.tipo, 'vendas', f.vendas,
                   'recebido_clientes', f.recebido_clientes, 'total', f.vendas + f.recebido_clientes,
                   'soma_na_gaveta', f.tipo = 'dinheiro',
                   'informado', (c.valores_informados ->> f.id::text)::numeric) order by f.ordem), '[]')
                  from formas f where f.vendas <> 0 or f.recebido_clientes <> 0 or f.tipo = 'dinheiro'),
    'vendido_dav', coalesce((select sum(total) from vendas_cx where tipo = 'dav'), 0) - (select v from abatido) * 0,
    'vendido_nfce', coalesce((select sum(total) from vendas_cx where tipo = 'nfce'), 0),
    'qtd_vendas_dav', (select count(*) from vendas_cx where tipo = 'dav'),
    'qtd_vendas_nfce', (select count(*) from vendas_cx where tipo = 'nfce'),
    'prazo_liquido', coalesce((select vendas from formas where tipo = 'prazo'), 0),
    'recebido_clientes', coalesce((select sum(valor) from credito_lancado), 0),
    'devolucoes', coalesce((select sum(valor) from devol), 0),
    'devolucoes_dinheiro', (select v from devol_dinheiro),
    'cancelamentos_dinheiro', (select v from canc),
    'sangrias', (select sangrias from mov),
    'suprimentos', (select suprimentos from mov),
    'total_recebido', coalesce((select sum(vendas + recebido_clientes) from formas where tipo not in ('prazo', 'credito_cliente')), 0)
                      - coalesce((select sum(valor) from devol where forma_reembolso <> 'credito_cliente'), 0) - (select v from canc),
    'dinheiro_gaveta', c.fundo_troco
                      + coalesce((select vendas + recebido_clientes from formas where id = (select id from dinheiro_forma)), 0)
                      + (select suprimentos from mov) - (select sangrias from mov) - (select v from devol_dinheiro) - (select v from canc),
    'divergencias', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'forma_id', d.forma_id,
                      'forma', (select nome from public.formas_pagamento where id = d.forma_id), 'valor_sistema', d.valor_sistema,
                      'valor_contado', d.valor_contado, 'diferenca', d.diferenca, 'motivo', d.motivo, 'observacao', d.observacao,
                      'usuario', (select nome from public.usuarios where id = d.usuario_id), 'criado_em', d.criado_em) order by d.criado_em), '[]')
                     from public.divergencias d where d.caixa_id = c.id and d.desfeita_em is null),
    'movimentos', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'tipo', m.tipo, 'valor', m.valor, 'justificativa', m.justificativa,
                      'destino', m.destino, 'usuario', (select nome from public.usuarios where id = m.usuario_id), 'criado_em', m.criado_em)
                      order by m.criado_em), '[]') from public.movimentos_caixa m where m.caixa_id = c.id),
    'vendas_abertas', (select count(*) from public.vendas v where v.terminal_id = c.terminal_id and v.situacao = 'aberta'
                       and (v.credito_troca > 0 or exists (select 1 from public.venda_itens i where i.venda_id = v.id and not i.cancelado))),
    'davs_sem_nota', (select count(*) from vendas_cx where tipo = 'dav' and situacao = 'finalizada'),
    'agora', public.agora()
  ) into r;
  return r;
end
$$;

-- Fecha um caixa (usado pelo fechar_caixa e pelo job da meia-noite).
create or replace function interno.fechar_caixa(p_caixa uuid, p_fechado_em timestamptz, p_automatico boolean, p_usuario uuid, p_informados jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.caixas;
  r jsonb;
  f jsonb;
  data_comp date;
begin
  select * into c from public.caixas where id = p_caixa for update;
  if c.fechado_em is not null then perform interno.erro('caixa_fechado', 'Caixa fechado'); end if;
  -- vendas abertas vazias deste terminal são descartadas (as com itens bloqueiam o fechamento manual)
  update public.vendas v set situacao = 'cancelada', cancelada_em = p_fechado_em, cancelada_por = p_usuario
  where v.terminal_id = c.terminal_id and v.situacao = 'aberta' and v.credito_troca = 0
    and not exists (select 1 from public.venda_itens i where i.venda_id = v.id and not i.cancelado);
  update public.caixas set valores_informados = p_informados,
    fechamento_cego = coalesce((select fechamento_cego from public.configuracoes where loja_id = c.loja_id), false)
  where id = c.id;
  update public.caixas set fechado_em = p_fechado_em, fechado_por = p_usuario, fechado_automaticamente = p_automatico where id = c.id;
  r := interno.resumo_caixa(c.id);
  update public.caixas set resumo = r where id = c.id;
  -- Caixa geral e fluxo: um lançamento por forma de pagamento (sem PRAZO e crédito do cliente, que não são dinheiro).
  data_comp := interno.data_local(p_fechado_em);
  for f in select * from jsonb_array_elements(r -> 'por_forma') loop
    if (f ->> 'tipo') not in ('prazo', 'credito_cliente') and (f ->> 'total')::numeric <> 0 then
      insert into public.lancamentos (loja_id, conta_id, tipo, categoria, descricao, valor, data, origem_tabela, origem_id, caixa_id, forma_id, usuario_id)
      select c.loja_id, fp.conta_id, case when (f ->> 'total')::numeric > 0 then 'entrada' else 'saida' end, 'Vendas do caixa',
             'Fechamento do caixa de ' || (r ->> 'caixa_de') || ' · ' || fp.nome, abs((f ->> 'total')::numeric), data_comp,
             'caixas', c.id, c.id, fp.id, p_usuario
      from public.formas_pagamento fp where fp.id = (f ->> 'forma_id')::uuid;
    end if;
  end loop;
  return r;
end
$$;

-- RPCs ------------------------------------------------------------------------

-- D01: abre o caixa do usuário fixo do terminal (o nome vem preenchido; pede a senha dele).
create or replace function public.abrir_caixa(p_terminal_id uuid, p_senha text, p_fundo_troco numeric default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  t public.terminais;
  fixo public.usuarios;
  cid uuid;
  fundo numeric;
begin
  select * into t from public.terminais where id = p_terminal_id for update;
  if not found or not t.ativo then perform interno.erro('terminal_inexistente', 'Terminal não encontrado'); end if;
  perform interno.exigir_loja(u.id, t.loja_id);
  if t.usuario_fixo_id is null then perform interno.erro('sem_usuario_fixo', 'Este terminal não tem usuário fixo (HOST › Usuários)'); end if;
  select * into fixo from public.usuarios where id = t.usuario_fixo_id;
  if not fixo.ativo then perform interno.erro('usuario_inativo', 'Usuário inativo'); end if;
  if not interno.senha_confere(fixo.id, p_senha) then perform interno.erro('senha_incorreta', 'Senha incorreta'); end if;
  if not interno.tem_permissao(fixo.id, 'caixa.abrir') then perform interno.erro('sem_permissao', 'Este usuário não pode abrir caixa'); end if;
  if exists (select 1 from public.caixas where terminal_id = t.id and fechado_em is null) then
    perform interno.erro('caixa_ja_aberto', 'O caixa deste terminal já está aberto');
  end if;
  fundo := coalesce(p_fundo_troco, (select fundo_troco_sugerido from public.configuracoes where loja_id = t.loja_id), 0);
  if fundo < 0 then perform interno.erro('valor_invalido', 'O fundo de troco não pode ser negativo'); end if;
  insert into public.caixas (loja_id, terminal_id, usuario_id, aberto_por, fundo_troco)
  values (t.loja_id, t.id, fixo.id, u.id, round(fundo, 2)) returning id into cid;
  -- vendas que ficaram abertas no terminal (ex.: fechamento da meia-noite) passam para o caixa novo
  update public.vendas set caixa_id = cid where terminal_id = t.id and situacao = 'aberta';
  return cid;
end
$$;
comment on function public.abrir_caixa(uuid, text, numeric) is 'area=caixa; telas=D01,D23; situacao=pronta; Abre o caixa do usuário fixo do terminal conferindo a senha dele ("Senha incorreta"; "Usuário inativo"). Fundo de troco: o informado ou o sugerido em Regras do caixa.';

create or replace function public.resumo_caixa(p_caixa_id uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  lj uuid;
begin
  select loja_id into lj from public.caixas where id = p_caixa_id;
  perform interno.exigir_loja(u.id, lj);
  return interno.resumo_caixa(p_caixa_id);
end
$$;
comment on function public.resumo_caixa(uuid) is 'area=caixa; telas=D22,H03,H24; situacao=pronta; retorno=ResumoCaixa; Recebido por forma, vendido no DAV e no NFC-e, recebido de clientes, devoluções, sangrias, suprimentos, total, dinheiro na gaveta, divergências, vendas abertas e DAVs sem nota.';

-- D22: fecha o caixa. Recusa com venda em andamento no terminal (DAV ou NFC-e).
create or replace function public.fechar_caixa(p_caixa_id uuid, p_valores_informados jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  c public.caixas;
begin
  select * into c from public.caixas where id = p_caixa_id for update;
  if not found then perform interno.erro('caixa_inexistente', 'Caixa não encontrado'); end if;
  perform interno.exigir_loja(u.id, c.loja_id);
  perform interno.exigir_permissao(u.id, 'caixa.fechar');
  if c.fechado_em is not null then perform interno.erro('caixa_fechado', 'Caixa fechado'); end if;
  if exists (select 1 from public.vendas v where v.terminal_id = c.terminal_id and v.situacao = 'aberta'
             and (v.credito_troca > 0 or exists (select 1 from public.venda_itens i where i.venda_id = v.id and not i.cancelado))) then
    perform interno.erro('venda_em_andamento', 'Há venda em andamento');
  end if;
  if (select fechamento_cego from public.configuracoes where loja_id = c.loja_id) and p_valores_informados is null then
    perform interno.erro('informe_valores', 'Fechamento cego: informe o que contou em cada forma');
  end if;
  return interno.fechar_caixa(c.id, public.agora(), false, u.id, p_valores_informados);
end
$$;
comment on function public.fechar_caixa(uuid, jsonb) is 'area=caixa; telas=D22; situacao=pronta; retorno=ResumoCaixa; Fecha o caixa com a hora do servidor e lança no Caixa geral um registro por forma. Recusa "Há venda em andamento". Fechamento cego: p_valores_informados {"forma_id": valor}.';

-- Job da meia-noite (pg_cron 00:00 America/Recife): fecha com 23:59 do dia em que o caixa abriu.
create or replace function interno.fechar_caixas_meia_noite()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  n integer := 0;
begin
  for c in select id, aberto_em, usuario_id from public.caixas
           where fechado_em is null and interno.data_local(aberto_em) < public.hoje() order by aberto_em loop
    perform interno.fechar_caixa(c.id, greatest(c.aberto_em, interno.local_ts(interno.data_local(c.aberto_em), time '23:59:00')), true, c.usuario_id, null);
    n := n + 1;
  end loop;
  return n;
end
$$;

-- D20: sangria (P9: destino conta do banco ou pagamento a fornecedor, que dá baixa na conta a pagar).
create or replace function public.sangria(
  p_caixa_id uuid, p_valor numeric, p_justificativa text, p_destino text default 'conta_banco',
  p_conta_pagar_id uuid default null, p_token uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  c public.caixas;
  gaveta numeric;
  cp record;
  mid uuid;
  aut uuid;
begin
  select * into c from public.caixas where id = p_caixa_id for update;
  if not found then perform interno.erro('caixa_inexistente', 'Caixa não encontrado'); end if;
  perform interno.exigir_loja(u.id, c.loja_id);
  if c.fechado_em is not null then perform interno.erro('caixa_fechado', 'Caixa fechado'); end if;
  if coalesce(p_valor, 0) <= 0 then perform interno.erro('valor_invalido', 'Informe um valor maior que zero'); end if;
  if nullif(trim(coalesce(p_justificativa, '')), '') is null then perform interno.erro('justificativa_obrigatoria', 'Informe a justificativa'); end if;
  if p_destino not in ('conta_banco', 'pagamento_fornecedor') then perform interno.erro('destino_invalido', 'Escolha o destino'); end if;
  gaveta := (interno.resumo_caixa(c.id) ->> 'dinheiro_gaveta')::numeric;
  if p_valor > gaveta then
    perform interno.erro('sangria_maior_que_gaveta', 'A sangria não pode passar do dinheiro na gaveta (R$ ' || to_char(gaveta, 'FM999G990D00') || ')');
  end if;
  aut := interno.autorizacao('caixa.sangria', p_token, 'caixas', c.id, jsonb_build_object('valor', p_valor), c.loja_id, p_justificativa);
  if p_destino = 'pagamento_fornecedor' then
    select * into cp from public.contas_pagar where id = p_conta_pagar_id and loja_id = c.loja_id for update;
    if not found or cp.situacao <> 'aberta' then perform interno.erro('conta_invalida', 'Escolha a conta a pagar em aberto'); end if;
    if p_valor > cp.valor - cp.pago_valor then
      perform interno.erro('valor_acima_conta', 'O valor passa do que falta pagar da conta (R$ ' || to_char(cp.valor - cp.pago_valor, 'FM999G990D00') || ')');
    end if;
  end if;
  insert into public.movimentos_caixa (caixa_id, loja_id, tipo, valor, justificativa, destino, conta_pagar_id, usuario_id, autorizador_id)
  values (c.id, c.loja_id, 'sangria', round(p_valor, 2), trim(p_justificativa), p_destino, p_conta_pagar_id, u.id, interno.autorizador_de(aut))
  returning id into mid;
  if p_destino = 'pagamento_fornecedor' then
    update public.contas_pagar set pago_valor = pago_valor + round(p_valor, 2),
      situacao = case when pago_valor + round(p_valor, 2) >= valor then 'paga' else 'aberta' end,
      pago_em = case when pago_valor + round(p_valor, 2) >= valor then public.agora() else pago_em end
    where id = p_conta_pagar_id;
  end if;
  insert into public.lancamentos (loja_id, conta_id, tipo, categoria, descricao, valor, data, origem_tabela, origem_id, caixa_id, usuario_id)
  values (c.loja_id,
          case when p_destino = 'conta_banco' then (select id from public.contas where loja_id = c.loja_id and tipo = 'banco' order by criado_em limit 1)
               else (select id from public.contas where loja_id = c.loja_id and tipo = 'caixa' order by criado_em limit 1) end,
          case when p_destino = 'conta_banco' then 'entrada' else 'saida' end,
          case when p_destino = 'conta_banco' then 'Sangria' else 'Fornecedor' end,
          'Sangria · ' || trim(p_justificativa), round(p_valor, 2), public.hoje(), 'movimentos_caixa', mid, c.id, u.id);
  return mid;
end
$$;
comment on function public.sangria(uuid, numeric, text, text, uuid, uuid) is 'area=caixa; telas=D20,D20b; situacao=pronta; Valor + justificativa, marcada no caixa. Não passa do dinheiro na gaveta. Destino conta_banco ou pagamento_fornecedor (dá baixa na conta a pagar, P9). Entra no Caixa geral.';

create or replace function public.suprimento(p_caixa_id uuid, p_valor numeric, p_justificativa text, p_token uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  c public.caixas;
  mid uuid;
  aut uuid;
begin
  select * into c from public.caixas where id = p_caixa_id for update;
  if not found then perform interno.erro('caixa_inexistente', 'Caixa não encontrado'); end if;
  perform interno.exigir_loja(u.id, c.loja_id);
  if c.fechado_em is not null then perform interno.erro('caixa_fechado', 'Caixa fechado'); end if;
  if coalesce(p_valor, 0) <= 0 then perform interno.erro('valor_invalido', 'Informe um valor maior que zero'); end if;
  if nullif(trim(coalesce(p_justificativa, '')), '') is null then perform interno.erro('justificativa_obrigatoria', 'Informe a justificativa'); end if;
  aut := interno.autorizacao('caixa.suprimento', p_token, 'caixas', c.id, jsonb_build_object('valor', p_valor), c.loja_id, p_justificativa);
  insert into public.movimentos_caixa (caixa_id, loja_id, tipo, valor, justificativa, usuario_id, autorizador_id)
  values (c.id, c.loja_id, 'suprimento', round(p_valor, 2), trim(p_justificativa), u.id, interno.autorizador_de(aut)) returning id into mid;
  insert into public.lancamentos (loja_id, conta_id, tipo, categoria, descricao, valor, data, origem_tabela, origem_id, caixa_id, usuario_id)
  values (c.loja_id, (select id from public.contas where loja_id = c.loja_id and tipo = 'banco' order by criado_em limit 1), 'saida', 'Suprimento',
          'Suprimento · ' || trim(p_justificativa), round(p_valor, 2), public.hoje(), 'movimentos_caixa', mid, c.id, u.id);
  return mid;
end
$$;
comment on function public.suprimento(uuid, numeric, text, uuid) is 'area=caixa; telas=D20; situacao=pronta; Valor + justificativa, marcado no caixa, com data e operador. Entra no Caixa geral.';

-- D21: crédito do cliente lançado no caixa (senha do administrador). Em dinheiro soma na gaveta.
create or replace function public.lancar_credito_cliente(p_caixa_id uuid, p_cliente_id uuid, p_valor numeric, p_forma_id uuid, p_observacao text default null, p_token uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  c public.caixas;
  f record;
  mid uuid;
  aut uuid;
begin
  select * into c from public.caixas where id = p_caixa_id for update;
  if not found then perform interno.erro('caixa_inexistente', 'Caixa não encontrado'); end if;
  perform interno.exigir_loja(u.id, c.loja_id);
  if c.fechado_em is not null then perform interno.erro('caixa_fechado', 'Caixa fechado'); end if;
  if coalesce(p_valor, 0) <= 0 then perform interno.erro('valor_invalido', 'Informe um valor maior que zero'); end if;
  if not exists (select 1 from public.clientes where id = p_cliente_id) then perform interno.erro('cliente_inexistente', 'Cliente não encontrado'); end if;
  select * into f from public.formas_pagamento where id = p_forma_id and loja_id = c.loja_id and ativa;
  if not found or f.tipo in ('prazo', 'credito_cliente') then perform interno.erro('forma_invalida', 'Escolha a forma em que recebeu'); end if;
  aut := interno.autorizacao('caixa.credito_cliente', p_token, 'clientes', p_cliente_id, jsonb_build_object('valor', p_valor), c.loja_id, p_observacao);
  insert into public.movimentos_caixa (caixa_id, loja_id, tipo, valor, justificativa, forma_id, cliente_id, usuario_id, autorizador_id)
  values (c.id, c.loja_id, 'credito_cliente', round(p_valor, 2), p_observacao, f.id, p_cliente_id, u.id, interno.autorizador_de(aut)) returning id into mid;
  perform interno.mover_credito(p_cliente_id, round(p_valor, 2), 'lancamento_caixa', 'Crédito lançado no caixa', null, c.id, f.id, p_observacao, u.id, aut);
  return mid;
end
$$;
comment on function public.lancar_credito_cliente(uuid, uuid, numeric, uuid, text, uuid) is 'area=caixa; telas=D21; situacao=pronta; Valor vira saldo do cliente e entra no fechamento do caixa (em dinheiro soma na gaveta). Token de caixa.credito_cliente (senha do administrador).';

-- D22: divergência (forma, valor contado, motivo, observação). Com o caixa aberto ou no mesmo dia do fechamento.
create or replace function public.lancar_divergencia(p_caixa_id uuid, p_forma_id uuid, p_valor_contado numeric, p_motivo text, p_observacao text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  c public.caixas;
  sistema numeric;
  did uuid;
  forma_resumo jsonb;
begin
  select * into c from public.caixas where id = p_caixa_id for update;
  if not found then perform interno.erro('caixa_inexistente', 'Caixa não encontrado'); end if;
  perform interno.exigir_loja(u.id, c.loja_id);
  perform interno.exigir_permissao(u.id, 'caixa.divergencia');
  if c.fechado_em is not null and interno.data_local(c.fechado_em) <> public.hoje() then
    perform interno.erro('fora_do_dia', 'Divergência só no mesmo dia do fechamento');
  end if;
  if coalesce(p_valor_contado, -1) < 0 then perform interno.erro('valor_invalido', 'Informe o valor contado'); end if;
  if nullif(trim(coalesce(p_motivo, '')), '') is null then perform interno.erro('motivo_obrigatorio', 'Informe o motivo'); end if;
  select e into forma_resumo from jsonb_array_elements(interno.resumo_caixa(c.id) -> 'por_forma') e where e ->> 'forma_id' = p_forma_id::text;
  sistema := case when (select tipo from public.formas_pagamento where id = p_forma_id) = 'dinheiro'
                  then (interno.resumo_caixa(c.id) ->> 'dinheiro_gaveta')::numeric
                  else coalesce((forma_resumo ->> 'total')::numeric, 0) end;
  update public.divergencias set desfeita_em = public.agora(), desfeita_por = u.id, motivo_desfazer = 'Substituída por nova divergência'
  where caixa_id = c.id and forma_id = p_forma_id and desfeita_em is null;
  insert into public.divergencias (caixa_id, forma_id, valor_sistema, valor_contado, motivo, observacao, usuario_id)
  values (c.id, p_forma_id, sistema, round(p_valor_contado, 2), trim(p_motivo), p_observacao, u.id) returning id into did;
  if c.fechado_em is not null then
    update public.caixas set resumo = interno.resumo_caixa(c.id) where id = c.id;
  end if;
  return did;
end
$$;
comment on function public.lancar_divergencia(uuid, uuid, numeric, text, text) is 'area=caixa; telas=D22; situacao=pronta; Grava forma, valor do sistema, valor contado, motivo, observação, quem e quando. Dinheiro compara com a gaveta.';

-- H03: desfazer divergência só no mesmo dia em que foi lançada (data do servidor).
create or replace function public.desfazer_divergencia(p_divergencia_id uuid, p_motivo text default null, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  d public.divergencias;
  c public.caixas;
begin
  select * into d from public.divergencias where id = p_divergencia_id for update;
  if not found or d.desfeita_em is not null then perform interno.erro('divergencia_inexistente', 'Divergência não encontrada ou já desfeita'); end if;
  select * into c from public.caixas where id = d.caixa_id;
  perform interno.exigir_loja(u.id, c.loja_id);
  if interno.data_local(d.criado_em) <> public.hoje() then
    perform interno.erro('fora_do_dia', 'A divergência só pode ser desfeita no mesmo dia em que foi lançada');
  end if;
  perform interno.autorizacao('caixa.desfazer_divergencia', p_token, 'divergencias', d.id, null, c.loja_id, p_motivo);
  update public.divergencias set desfeita_em = public.agora(), desfeita_por = u.id, motivo_desfazer = p_motivo where id = d.id;
  if c.fechado_em is not null then update public.caixas set resumo = interno.resumo_caixa(c.id) where id = c.id; end if;
end
$$;
comment on function public.desfazer_divergencia(uuid, text, uuid) is 'area=caixa; telas=H03; situacao=pronta; Só no mesmo dia em que foi lançada (hora do servidor). O caixa volta a mostrar os valores do sistema.';

-- H03: caixas do dia escolhido (e os abertos hoje).
create or replace function public.caixas_do_dia(p_loja_id uuid, p_data date default null)
returns table (id uuid, terminal integer, operador text, aberto_em timestamptz, fechado_em timestamptz, vendido numeric, situacao text, tem_divergencia boolean)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  d date := coalesce(p_data, public.hoje());
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.exigir_permissao(u.id, 'host.caixas');
  return query
  select c.id, t.numero::int, us.nome, c.aberto_em, c.fechado_em,
         coalesce((select sum(v.total) from public.vendas v left join public.cancelamentos ca on ca.venda_id = v.id
                   where v.caixa_id = c.id and v.origem_dav_id is null and v.numero is not null
                     and (v.situacao in ('finalizada', 'importada') or (v.situacao = 'cancelada' and ca.caixa_id is distinct from c.id))), 0)
         - coalesce((select sum(a.valor) from public.abatimentos a join public.titulos ti on ti.id = a.titulo_id join public.vendas v2 on v2.id = ti.venda_id
                     where v2.caixa_id = c.id), 0),
         case when c.fechado_em is null then 'aberto' when c.fechado_automaticamente then 'fechado_automaticamente' else 'fechado' end,
         exists (select 1 from public.divergencias dv where dv.caixa_id = c.id and dv.desfeita_em is null)
  from public.caixas c
  join public.terminais t on t.id = c.terminal_id
  join public.usuarios us on us.id = c.usuario_id
  where c.loja_id = p_loja_id
    and (interno.data_local(c.aberto_em) = d or (c.fechado_em is null and d = public.hoje()))
  order by t.numero, c.aberto_em;
end
$$;
comment on function public.caixas_do_dia(uuid, date) is 'area=caixa; telas=H03,H02; situacao=pronta; Caixas do dia (e os abertos, só hoje) com terminal, operador, abertura, fechamento, vendido (PRAZO líquido) e situação.';

-- RLS ---------------------------------------------------------------------------
alter table public.caixas enable row level security;
alter table public.movimentos_caixa enable row level security;
alter table public.divergencias enable row level security;
create policy caixas_ler on public.caixas for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy movimentos_caixa_ler on public.movimentos_caixa for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy divergencias_ler on public.divergencias for select to authenticated
  using (exists (select 1 from public.caixas c where c.id = caixa_id and c.loja_id = any ((select interno.rls_lojas_visiveis())::uuid[])));

select interno.marcar_tabela_teste(t) from unnest(array['public.caixas', 'public.movimentos_caixa', 'public.divergencias']::regclass[]) t;

-- Fechamento automático à meia-noite de Recife (pg_cron roda em GMT: 00:00 -03 = 03:00 UTC).
-- Só no banco onde o pg_cron vive (cron.database_name = postgres); no pdv_teste o job não existe.
do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'fechar-caixas-meia-noite';
    perform cron.schedule('fechar-caixas-meia-noite', '0 3 * * *', 'select interno.fechar_caixas_meia_noite()');
  end if;
end
$do$;

do $$ begin perform interno.aplicar_grants(); end $$;
