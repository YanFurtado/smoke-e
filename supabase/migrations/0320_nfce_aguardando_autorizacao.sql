-- 0320 · P15 × finalizar_venda (NFC-e). A finalização do NFC-e tira o número da série, baixa a frente e lança os pagamentos
-- (o cliente pagou e levou), mas a venda fica 'aguardando_autorizacao' até a SEFAZ responder:
--  * autorizada ou contingência (nfce_atualizar) → 'finalizada';
--  * rejeitada → continua aguardando, com o motivo na NFC-e; corrigido o cadastro, fiscal_preparar_emissao emite de novo com o mesmo número;
--  * abandonada (abandonar_nfce_rejeitada, senha do supervisor) → venda cancelada (estoque e crédito voltam) e o número vai para a inutilização.
-- Enquanto houver NFC-e aguardando no terminal, o caixa não fecha. O resumo do caixa já conta essas vendas (o dinheiro está na gaveta).

alter table public.vendas drop constraint if exists vendas_situacao_check;
alter table public.vendas add constraint vendas_situacao_check check (situacao in ('aberta', 'finalizada', 'cancelada', 'importada', 'aguardando_autorizacao'));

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
  offline boolean := coalesce(current_setting('app.venda_offline', true), '') = 'on';
  q_off integer;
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
    if interno.saldo(v.loja_id, it.produto_id, 'frente') - interno.reservado(v.loja_id, it.produto_id, v.id) < it.qtd and not offline then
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
    -- venda offline (registrar_venda_offline): vende o que havia na frente e grava a falta, sem deixar o saldo negativo
    q_off := case when offline then least(it.qtd, interno.saldo(v.loja_id, it.produto_id, 'frente')) else it.qtd end;
    if q_off < it.qtd then
      insert into public.estoque_faltas_offline (venda_id, loja_id, produto_id, quantidade_vendida, quantidade_faltante)
      values (v.id, v.loja_id, it.produto_id, it.qtd, it.qtd - q_off);
    end if;
    if q_off > 0 then
      perform interno.mover_estoque(v.loja_id, it.produto_id, 'frente', -q_off, 'venda', null,
        case when q_off < it.qtd then 'Venda offline: faltaram ' || (it.qtd - q_off) || ' na frente' end, 'vendas', v.id, doc, v.caixa_id, u.id);
    end if;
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

  update public.vendas set situacao = case when v.tipo = 'nfce' then 'aguardando_autorizacao' else 'finalizada' end, numero = num, serie = ser, desconto_valor = p_desconto, acrescimo_valor = p_acrescimo,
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
comment on function public.finalizar_venda(uuid, jsonb, numeric, numeric, jsonb, uuid, uuid) is 'area=vendas; telas=D07,D07b,D08,N01,N02; situacao=pronta; retorno=FinalizarVenda; Numa transação: caixa aberto (NFC-e fica aguardando_autorizacao até a SEFAZ autorizar, P15), estoque da frente, formas (troco só em forma que aceita), crédito do cliente, PRAZO (limite, bloqueio, vencida pede token), desconto acima do limite pede token, número da loja (DAV) ou da série do terminal (NFC-e), baixa da frente, pagamentos, títulos e crédito.';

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
  values (v.loja_id, t.id, cid, 'nfce', num, t.serie_nfce, 'aguardando_autorizacao', v.cliente_id,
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
      and (v.situacao in ('finalizada', 'importada', 'aguardando_autorizacao') or (v.situacao = 'cancelada' and ca.caixa_id is distinct from c.id))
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
    'nfce_aguardando', (select count(*) from vendas_cx where tipo = 'nfce' and situacao = 'aguardando_autorizacao'),
    'agora', public.agora()
  ) into r;
  return r;
end
$$;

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
  if exists (select 1 from public.vendas v where v.terminal_id = c.terminal_id and v.situacao = 'aguardando_autorizacao') then
    perform interno.erro('nfce_aguardando', 'Há NFC-e aguardando autorização da SEFAZ: emita de novo ou abandone a venda');
  end if;
  if (select fechamento_cego from public.configuracoes where loja_id = c.loja_id) and p_valores_informados is null then
    perform interno.erro('informe_valores', 'Fechamento cego: informe o que contou em cada forma');
  end if;
  return interno.fechar_caixa(c.id, public.agora(), false, u.id, p_valores_informados);
end
$$;
comment on function public.fechar_caixa(uuid, jsonb) is 'area=caixa; telas=D22; situacao=pronta; retorno=ResumoCaixa; Fecha o caixa com a hora do servidor e lança no Caixa geral um registro por forma. Recusa "Há venda em andamento". Fechamento cego: p_valores_informados {"forma_id": valor}.';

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
  -- P15: autorizada (ou emitida em contingência) finaliza a venda; rejeitada deixa a venda aguardando, com o mesmo número.
  if p_situacao in ('autorizada', 'contingencia') then
    update public.vendas set situacao = 'finalizada' where id = (select venda_id from public.nfce where id = p_nfce_id) and situacao = 'aguardando_autorizacao';
  end if;
end
$$;

comment on function public.nfce_atualizar(uuid, text, text, text, text, text, smallint, text, text, numeric) is 'area=fiscal; telas=servico-fiscal; situacao=pronta; Só service_role: grava o retorno da SEFAZ. Autorizada ou contingência finaliza a venda (P15); rejeitada deixa aguardando com o mesmo número.';

create or replace function public.abandonar_nfce_rejeitada(p_venda_id uuid, p_motivo text, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  n public.nfce;
begin
  select * into v from public.vendas where id = p_venda_id for update;
  if not found or v.tipo <> 'nfce' or v.situacao <> 'aguardando_autorizacao' then
    perform interno.erro('nao_se_aplica', 'Só NFC-e aguardando autorização pode ser abandonada');
  end if;
  perform interno.exigir_loja(u.id, v.loja_id);
  select * into n from public.nfce where venda_id = v.id for update;
  if n.situacao not in ('rejeitada', 'pendente') then
    perform interno.erro('nfce_situacao', 'A NFC-e está ' || n.situacao || ': não dá para abandonar');
  end if;
  if nullif(trim(coalesce(p_motivo, '')), '') is null then perform interno.erro('motivo_obrigatorio', 'Informe o motivo'); end if;
  if v.origem_dav_id is not null then
    -- NFC-e de DAV importado: o DAV volta a finalizado sem nota; a cópia é cancelada (ela não mexeu em estoque nem crédito)
    perform interno.autorizacao('venda.cancelar_finalizada', p_token, 'vendas', v.id, jsonb_build_object('nfce_abandonada', n.numero), v.loja_id, p_motivo);
    update public.vendas set situacao = 'cancelada', cancelada_em = public.agora(), cancelada_por = u.id where id = v.id;
    update public.vendas set situacao = 'finalizada', nfce_importada_id = null where id = v.origem_dav_id;
  else
    update public.vendas set situacao = 'finalizada' where id = v.id;
    perform public.cancelar_venda_finalizada(v.id, 'outro', 'NFC-e rejeitada abandonada: ' || trim(p_motivo), p_token);
  end if;
  update public.nfce set situacao = 'rejeitada', xmotivo = coalesce(xmotivo, 'Abandonada: ' || trim(p_motivo)) where id = n.id;
end
$$;
comment on function public.abandonar_nfce_rejeitada(uuid, text, uuid) is 'area=fiscal; telas=N07; situacao=pronta; P15: desiste da NFC-e rejeitada (senha do supervisor): a venda é cancelada (estoque e crédito voltam; DAV importado volta a finalizado) e o número fica para inutilizar (fiscal_preparar_inutilizacao).';

do $$ begin perform interno.aplicar_grants(); end $$;
