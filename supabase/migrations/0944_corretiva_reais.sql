-- 0944 · Corretiva 2: dinheiro sem depender da localidade do servidor, tirar o cliente da venda (F1) e três ajustes menores.
--  * interno.reais(numeric): "R$ 1.340,00", com ponto no milhar e vírgula nos centavos, sem depender de lc_numeric (o servidor roda em en_US e
--    to_char(x, 'FM999G990D00') saía "1,340.00"). Todos os usos de to_char com G/D saem das funções abaixo: o texto do WhatsApp do pedido
--    (interno.mensagem_pedido) e as mensagens de finalizar_venda, dar_baixa, loja_criar_pedido (troco), registrar_devolucao, sangria,
--    alterar_limite_prazo, alterar_forma_pagamento, mover_credito e cancelar_venda_estornar. Corpo igual ao de antes, só trocando o formato.
--  * definir_cliente_venda(venda, null) tira o cliente: antes quebrava com "record c is not assigned yet".
--  * dar_baixa com forma de valor zero: mensagem amigável (valor_invalido) no lugar do check cru.
--  * estoque_saida na Frente respeita o reservado em venda aberta e pedido do site (saida_maior_que_disponivel): disponível = Frente − reservado.
--  * autorizadores('estoque.transferir') não trazia o supervisor: a permissão é "senha do supervisor", mas o perfil Supervisor de caixa não a tinha,
--    então o operador via "peça a senha do supervisor" e o supervisor era recusado. Regra ajustada: o Supervisor de caixa passa a ter
--    estoque.transferir, estoque.entrada e estoque.saida (repor a Frente é tarefa dele, como no chamado "Repor sedas brown na frente").
--    Quem preferir o contrário tira as três linhas de perfil_permissoes (H19).

create or replace function interno.reais(p numeric)
returns text
language sql immutable
set search_path = ''
as $$
  select case when p is null then null else
    (case when round(p, 2) < 0 then '-' else '' end) || 'R$ ' ||
    regexp_replace(trunc(abs(round(p, 2)))::numeric(40, 0)::text, '(\d)(?=(\d{3})+$)', '\1.', 'g') || ',' ||
    lpad(((abs(round(p, 2)) - trunc(abs(round(p, 2)))) * 100)::int::text, 2, '0')
  end
$$;

insert into public.perfil_permissoes (perfil_id, chave)
select p.id, c from public.perfis p cross join unnest(array['estoque.transferir', 'estoque.entrada', 'estoque.saida']) c
where p.codigo = 'supervisor_caixa'
on conflict do nothing;

create or replace function interno.mensagem_pedido(p_pedido uuid)
returns text
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  p public.pedidos_site;
  l public.lojas;
  m text;
  it record;
  brl text;
begin
  select * into p from public.pedidos_site where id = p_pedido;
  select * into l from public.lojas where id = p.loja_id;
  m := '*Pedido ' || p.codigo || '* · Smoke House ' || l.codigo || E'\n\n*Cliente:* ' || p.cliente_nome || E'\n*WhatsApp:* ' || p.cliente_whatsapp || E'\n\n*Itens*\n';
  for it in select i.quantidade, i.descricao, i.total from public.venda_itens i where i.venda_id = p.venda_id and not i.cancelado order by i.criado_em loop
    m := m || '• ' || it.quantidade || 'x ' || it.descricao || ' — ' || interno.reais(it.total) || E'\n';
  end loop;
  m := m || E'\nSubtotal: ' || interno.reais(p.subtotal);
  if p.desconto_promocao > 0 then m := m || E'\nPromoção 3 por 2: -' || interno.reais(p.desconto_promocao); end if;
  if p.desconto_pix > 0 then m := m || E'\nDesconto Pix: -' || interno.reais(p.desconto_pix); end if;
  if p.tipo_entrega = 'entrega' then
    m := m || E'\nEntrega: ' || case when p.taxa_entrega > 0 then '' || interno.reais(p.taxa_entrega) else 'Grátis' end
           || E'\n\n*Endereço:* ' || coalesce(p.rua, '') || ', ' || coalesce(p.numero_endereco, '') || coalesce(' · ' || nullif(p.complemento, ''), '')
           || ' · ' || coalesce(p.bairro, '') || coalesce(E'\nReferência: ' || nullif(p.referencia, ''), '');
  else
    m := m || E'\n\n*Retirada na loja* · ' || coalesce(p.horario, 'O quanto antes');
  end if;
  m := m || E'\n\n*Total: ' || interno.reais(p.total) || E'*\n*Pagamento:* '
         || case p.forma_pagamento when 'pix' then 'Pix' when 'credito' then 'Cartão de crédito' || case when p.parcelas > 1 then ' em ' || p.parcelas || 'x sem juros' else '' end
                 when 'debito' then 'Cartão de débito' when 'carteira' then 'Carteira digital' else 'Dinheiro' || coalesce(' · troco para ' || interno.reais(p.troco_para), '') end;
  if nullif(p.observacao, '') is not null then m := m || E'\n*Obs.:* ' || p.observacao; end if;
  if p.colaborador_id is not null then m := m || E'\n\n*Colaborador:* ' || (select nome from public.colaboradores where id = p.colaborador_id); end if;
  return m;
end
$$;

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
        perform interno.erro('credito_insuficiente', 'O valor passa do saldo do cliente (' || interno.reais(cli.credito_saldo) || ')');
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
  if pago < restante then perform interno.erro('pagamento_incompleto', 'Falta pagar ' || interno.reais(restante - pago)); end if;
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
      perform interno.erro('acima_do_limite', 'Acima do disponível: pode comprar a prazo até ' || interno.reais(greatest(cli.limite_prazo - em_aberto, 0)));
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
    perform interno.erro('credito_insuficiente', 'Não dá para retirar mais do que o saldo (' || interno.reais(saldo) || ')');
  end if;
  update public.clientes set credito_saldo = saldo + p_valor where id = p_cliente;
  insert into public.credito_movimentos (cliente_id, valor, saldo_depois, origem, documento, venda_id, caixa_id, forma_id, motivo, usuario_id, autorizador_id)
  values (p_cliente, p_valor, saldo + p_valor, p_origem, p_documento, p_venda, p_caixa, p_forma, p_motivo, p_usuario,
          case when p_autorizacao is not null then interno.autorizador_de(p_autorizacao) end)
  returning id into mid;
  return mid;
end
$$;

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
    return 'Limite abaixo do que o cliente já deve (' || interno.reais(em_aberto) || ')';
  end if;
  return null;
end
$$;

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
    perform interno.erro('soma_diferente', 'As formas novas precisam somar o mesmo total (' || interno.reais(antes) || ')');
  end if;
  update public.venda_pagamentos set ativo = false, substituido_em = public.agora() where venda_id = v.id and ativo and tipo not in ('credito_cliente', 'prazo');
  insert into public.venda_pagamentos (venda_id, forma_id, tipo, valor, parcelas)
  select v.id, f.id, f.tipo, round((e ->> 'valor')::numeric, 2), coalesce((e ->> 'parcelas')::smallint, 1)
  from jsonb_array_elements(p_pagamentos) e join public.formas_pagamento f on f.id = (e ->> 'forma_id')::uuid;
  update public.vendas set troco = depois - antes where id = v.id;
end
$$;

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
    perform interno.erro('sangria_maior_que_gaveta', 'A sangria não pode passar do dinheiro na gaveta (' || interno.reais(gaveta) || ')');
  end if;
  aut := interno.autorizacao('caixa.sangria', p_token, 'caixas', c.id, jsonb_build_object('valor', p_valor), c.loja_id, p_justificativa);
  if p_destino = 'pagamento_fornecedor' then
    select * into cp from public.contas_pagar where id = p_conta_pagar_id and loja_id = c.loja_id for update;
    if not found or cp.situacao <> 'aberta' then perform interno.erro('conta_invalida', 'Escolha a conta a pagar em aberto'); end if;
    if p_valor > cp.valor - cp.pago_valor then
      perform interno.erro('valor_acima_conta', 'O valor passa do que falta pagar da conta (' || interno.reais(cp.valor - cp.pago_valor) || ')');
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

create or replace function public.dar_baixa(
  p_titulo_ids uuid[], p_valor_pago numeric, p_pagamentos jsonb, p_desconto numeric default 0, p_dispensar_multa_juros boolean default false,
  p_token uuid default null, p_substitui_recibo_id uuid default null, p_token_desconto uuid default null, p_uuid_local uuid default null, p_token_dispensa uuid default null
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
  ex public.baixas;
begin
  perform interno.exigir_permissao(u.id, 'financeiro.baixa');
  -- repetição (duplo clique ou resposta perdida): devolve o recibo da baixa já feita, sem baixar de novo e sem pedir o token outra vez
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('dar_baixa:' || p_uuid_local::text, 0));
    select b.* into ex from public.baixas b where b.uuid_local = p_uuid_local;
    if found then
      perform interno.exigir_loja(u.id, ex.loja_id);
      if ex.usuario_id <> u.id or ex.valor_pago <> round(coalesce(p_valor_pago, -1), 2) or ex.desconto <> round(coalesce(p_desconto, 0), 2)
         or ex.dispensou_multa_juros <> coalesce(p_dispensar_multa_juros, false)
         or (select array_agg(distinct bp.titulo_id order by bp.titulo_id) from public.baixa_parcelas bp where bp.baixa_id = ex.id)
         is distinct from (select array_agg(distinct x order by x) from unnest(p_titulo_ids) x) then
        perform interno.erro('uuid_local_em_uso', 'Esta baixa já foi registrada com outros dados');
      end if;
      return ex.recibo_id;
    end if;
  end if;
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
    aut := interno.autorizacao('financeiro.dispensar_juros', coalesce(p_token_dispensa, p_token), 'titulos', p_titulo_ids[1], null, lj, 'Dispensar multa e juros');
  end if;
  aloc := interno.alocar_baixa(p_titulo_ids, p_valor_pago, p_desconto, coalesce(p_dispensar_multa_juros, false));
  devido := (aloc ->> 'total_devido')::numeric + p_desconto;
  if p_desconto > 0 and devido > 0 and p_desconto / devido * 100 > cfg.desconto_max_sem_senha then
    -- dispensar e desconto acima do limite são duas ações: cada uma com o seu token (p_token_desconto); sem ele, o p_token vale para o desconto quando não há dispensa
    aut := interno.autorizacao('financeiro.desconto_baixa', coalesce(p_token_desconto, case when p_dispensar_multa_juros then null else p_token end), 'titulos', p_titulo_ids[1],
                               jsonb_build_object('desconto', p_desconto), lj, 'Desconto acima do limite');
  end if;
  if (aloc ->> 'sobra')::numeric > 0 or (aloc ->> 'desconto_sobra')::numeric > 0 then
    perform interno.erro('valor_acima_devido', 'O valor passa do total devido (' || interno.reais((aloc ->> 'total_devido')::numeric) || ')');
  end if;
  if p_valor_pago + p_desconto <= 0 then perform interno.erro('valor_invalido', 'Informe o valor que o cliente está pagando'); end if;
  -- forma com valor zero (ou sem valor): mensagem amigável, em vez do check cru da tabela
  if exists (select 1 from jsonb_array_elements(coalesce(p_pagamentos, '[]')) e where coalesce(round((e ->> 'valor')::numeric, 2), 0) <= 0) then
    perform interno.erro('valor_invalido', 'Cada forma de pagamento precisa de um valor maior que zero: tire a forma que está com valor zero');
  end if;
  select coalesce(sum(round((e ->> 'valor')::numeric, 2)), 0) into soma from jsonb_array_elements(coalesce(p_pagamentos, '[]')) e;
  if soma <> p_valor_pago then perform interno.erro('soma_formas', 'A soma das formas tem que dar exatamente o valor pago'); end if;

  insert into public.baixas (loja_id, cliente_id, valor_pago, multa, juros, desconto, dispensou_multa_juros, usuario_id, autorizador_id, uuid_local)
  values (lj, cli, p_valor_pago, 0, 0, p_desconto, coalesce(p_dispensar_multa_juros, false), u.id,
          case when aut is not null then interno.autorizador_de(aut) end, p_uuid_local)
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

create or replace function public.registrar_devolucao(
  p_venda_id uuid, p_itens jsonb, p_forma_reembolso text, p_forma_id uuid default null, p_cliente_id uuid default null,
  p_terminal_id uuid default null, p_token uuid default null, p_reembolso_esperado numeric default null, p_uuid_local uuid default null
)
returns jsonb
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
  ex public.devolucoes;
  forma uuid := p_forma_id;
  originais uuid[];
begin
  select * into v from public.vendas where id = p_venda_id for update;
  if not found then perform interno.erro('venda_inexistente', 'Venda não encontrada'); end if;
  perform interno.exigir_loja(u.id, v.loja_id);
  -- repetição (resposta perdida): devolve o que já foi feito, antes das conferências, da senha e do caixa
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('registrar_devolucao:' || p_uuid_local::text, 0));
    select d.* into ex from public.devolucoes d where d.uuid_local = p_uuid_local;
    if found then
      if ex.venda_id <> v.id or ex.usuario_id <> u.id or ex.forma_reembolso <> p_forma_reembolso
         or coalesce((select string_agg(x.k || ':' || trim_scale(x.q)::text, ',' order by x.k)
                      from (select di.venda_item_id::text as k, sum(di.quantidade)::numeric as q from public.devolucao_itens di where di.devolucao_id = ex.id group by 1) x), '')
            <> interno.itens_assinatura(p_itens, 'venda_item_id') then
        perform interno.erro('uuid_local_em_uso', 'Esta devolução já foi registrada com outros dados');
      end if;
      return jsonb_build_object('id', ex.id, 'valor', ex.valor_total, 'abatido', ex.abatido_prazo, 'reembolsado', ex.reembolsado, 'repetida', true);
    end if;
  end if;
  perform interno.exigir_permissao(u.id, 'venda.devolucao');
  if v.situacao not in ('finalizada', 'importada') then perform interno.erro('nao_se_aplica', 'Só venda finalizada pode ter devolução'); end if;
  if p_forma_reembolso not in ('dinheiro', 'credito_cliente', 'forma') then perform interno.erro('forma_invalida', 'Escolha a forma de reembolso'); end if;
  select * into cfg from public.configuracoes where loja_id = v.loja_id;
  -- a forma escolhida tem de ser desta loja e estar ativa
  if forma is not null and not exists (select 1 from public.formas_pagamento f where f.id = forma and f.loja_id = v.loja_id and f.ativa) then
    perform interno.erro('forma_invalida', 'Forma de pagamento inválida para esta loja');
  end if;
  if p_forma_reembolso = 'forma' and forma is null and cfg.devolucao_forma_reembolso <> 'forma_original' then
    perform interno.erro('forma_invalida', 'Escolha a forma de reembolso');
  end if;
  -- Configurações › devolução: a loja pode fixar como devolve
  if cfg.devolucao_forma_reembolso = 'dinheiro' and p_forma_reembolso <> 'dinheiro' then
    perform interno.erro('forma_reembolso_fixa', 'Esta loja devolve só em dinheiro');
  elsif cfg.devolucao_forma_reembolso = 'credito_cliente' and p_forma_reembolso <> 'credito_cliente' then
    perform interno.erro('forma_reembolso_fixa', 'Esta loja devolve só em crédito do cliente');
  elsif cfg.devolucao_forma_reembolso = 'forma_original' then
    select array_agg(distinct p.forma_id) into originais from public.venda_pagamentos p
    where p.venda_id = v.id and p.ativo and p.tipo not in ('prazo', 'credito_cliente');
    if originais is not null then
      -- paga em dinheiro, cartão, PIX...: devolve numa dessas formas
      if p_forma_reembolso <> 'forma' then perform interno.erro('forma_reembolso_fixa', 'Esta loja devolve na forma de pagamento original da venda'); end if;
      if forma is null and cardinality(originais) = 1 then forma := originais[1]; end if;
      if forma is null or not (forma = any (originais)) then
        perform interno.erro('forma_reembolso_fixa', 'Esta loja devolve na forma de pagamento original: escolha uma das formas usadas na venda');
      end if;
    elsif exists (select 1 from public.venda_pagamentos p where p.venda_id = v.id and p.ativo and p.tipo = 'credito_cliente') then
      -- paga só com crédito do cliente: o reembolso volta pelo caminho do crédito do cliente
      if p_forma_reembolso <> 'credito_cliente' then
        perform interno.erro('forma_reembolso_fixa', 'Venda paga com crédito do cliente: o reembolso volta como crédito do cliente');
      end if;
    end if;
    -- venda só a prazo: não há forma original (a devolução abate as parcelas); o que sobrar, o operador escolhe
  end if;
  cid := interno.caixa_aberto_terminal(coalesce(p_terminal_id, v.terminal_id));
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
  insert into public.devolucoes (loja_id, numero, venda_id, caixa_id, forma_reembolso, forma_id, cliente_id, valor_total, usuario_id, autorizador_id, uuid_local)
  values (v.loja_id, num, v.id, cid, p_forma_reembolso, forma, cliente, 0.01, u.id, interno.autorizador_de(aut), p_uuid_local) returning id into did;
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
  -- as parcelas a prazo são do DAV, mesmo quando a devolução é na cópia NFC-e dele
  abatido := interno.abater_parcelas(coalesce(v.origem_dav_id, v.id), valor, did);
  reembolso := valor - abatido;
  -- uma parcela paga no meio do atendimento muda o quanto abate do prazo e, com isso, o reembolso: a tela confirma o valor que mostrou
  if p_reembolso_esperado is not null and abs(p_reembolso_esperado - reembolso) > 0.005 then
    perform interno.erro('reembolso_mudou', 'O valor a devolver mudou para ' || interno.reais(reembolso) || ' (uma parcela foi paga durante o atendimento). Confira e confirme de novo');
  end if;
  if reembolso > 0 and p_forma_reembolso = 'credito_cliente' then
    perform interno.mover_credito(cliente, reembolso, 'devolucao', doc, v.id, cid, null, null, u.id, aut);
  end if;
  update public.devolucoes set valor_total = valor, abatido_prazo = abatido, reembolsado = reembolso where id = did;
  update public.vendas set devolvido_valor = devolvido_valor + valor where id = v.id;
  if v.cliente_id is not null then perform interno.recalcular_etiquetas(v.cliente_id); end if;
  return jsonb_build_object('id', did, 'valor', valor, 'abatido', abatido, 'reembolsado', reembolso);
end
$$;

create or replace function public.loja_criar_pedido(p_loja text, p_pedido jsonb)
returns table (pedido_id uuid, codigo text, total numeric, mensagem_whatsapp text, whatsapp_loja text,
               criado_em timestamptz, subtotal numeric, desconto_promocao numeric, desconto_pix numeric, taxa_entrega numeric, itens jsonb)
language plpgsql
security definer
set search_path = ''
as $$
declare
  lid uuid := interno.loja_por_codigo(p_loja);
  l public.lojas;
  cfg public.loja_config;
  cli jsonb := coalesce(p_pedido -> 'cliente', '{}');
  ent jsonb := coalesce(p_pedido -> 'entrega', '{}');
  pag jsonb := coalesce(p_pedido -> 'pagamento', '{}');
  v_nome text := trim(coalesce(cli ->> 'nome', ''));
  v_whats text := interno.so_digitos(cli ->> 'whatsapp');
  v_nasc date;
  v_tipo text := coalesce(ent ->> 'tipo', 'retirada');
  v_forma text := coalesce(pag ->> 'forma', '');
  v_parc integer := coalesce((pag ->> 'parcelas')::int, 1);
  v_taxa numeric := 0;
  v_troco numeric;
  v_colab uuid;
  v_vid uuid;
  v_pid uuid;
  v_num bigint;
  v_cod text;
  v_sub numeric; v_promo numeric := 0; v_pix numeric := 0; v_total numeric;
  it record;
  disp integer;
  existente uuid;
  pex public.pedidos_site;
begin
  if (p_pedido ->> 'uuid_local') is not null then
    -- dois envios simultâneos com o mesmo uuid: o segundo espera o primeiro gravar e devolve o pedido dele
    perform pg_advisory_xact_lock(hashtextextended('loja_criar_pedido:' || (p_pedido ->> 'uuid_local'), 0));
    select ps.* into pex from public.pedidos_site ps where ps.uuid_local = (p_pedido ->> 'uuid_local')::uuid;
    if found then
      -- o mesmo uuid com outros itens, quantidades, forma de pagamento ou entrega é outro pedido: a tela precisa saber
      if pex.loja_id <> lid or pex.forma_pagamento is distinct from v_forma or pex.tipo_entrega is distinct from v_tipo
         or coalesce((select string_agg(x.k || ':' || trim_scale(x.q)::text, ',' order by x.k)
                      from (select vi.produto_id::text as k, sum(vi.quantidade)::numeric as q from public.venda_itens vi
                            where vi.venda_id = pex.venda_id and not vi.cancelado group by 1) x), '')
            <> interno.itens_assinatura(p_pedido -> 'itens', 'produto_id') then
        perform interno.erro('uuid_local_em_uso', 'Este pedido já foi enviado com outros itens ou dados. Consulte o pedido enviado antes de começar outro');
      end if;
      return query select * from interno.pedido_criado(pex.id);
      return;
    end if;
  end if;
  select * into l from public.lojas where id = lid;
  select * into cfg from public.loja_config where loja_id = lid;

  if array_length(regexp_split_to_array(v_nome, '\s+'), 1) < 2 then perform interno.erro('nome_invalido', 'Digite nome e sobrenome.'); end if;
  if v_whats is null or length(v_whats) not in (10, 11) then perform interno.erro('whatsapp_invalido', 'Digite o WhatsApp com DDD.'); end if;
  begin
    v_nasc := (cli ->> 'nascimento')::date;
  exception when others then
    perform interno.erro('nascimento_invalido', 'Use o formato dd/mm/aaaa.');
  end;
  if v_nasc is null then perform interno.erro('nascimento_invalido', 'Use o formato dd/mm/aaaa.'); end if;
  if extract(year from age(public.hoje(), v_nasc)) < 18 then
    perform interno.erro('menor_de_idade', 'A compra é permitida apenas para maiores de 18 anos.');
  end if;
  if v_forma = 'boleto' then perform interno.erro('forma_invalida', 'Boleto não é aceito. Pague por Pix ou cartão.'); end if;
  if v_forma not in ('pix', 'credito', 'debito', 'carteira', 'dinheiro') then perform interno.erro('forma_invalida', 'Escolha a forma de pagamento.'); end if;
  if v_tipo not in ('entrega', 'retirada') then perform interno.erro('entrega_invalida', 'Escolha entrega ou retirada.'); end if;
  if v_tipo = 'entrega' then
    select b.taxa into v_taxa from public.bairros_entrega b where b.loja_id = lid and b.ativo and b.nome = ent ->> 'bairro';
    if v_taxa is null then perform interno.erro('bairro_invalido', 'Escolha o bairro.'); end if;
    if nullif(trim(coalesce(ent ->> 'rua', '')), '') is null then perform interno.erro('rua_obrigatoria', 'Digite a rua.'); end if;
    if nullif(trim(coalesce(ent ->> 'numero', '')), '') is null then perform interno.erro('numero_obrigatorio', 'Digite o número.'); end if;
  end if;
  if jsonb_typeof(p_pedido -> 'itens') <> 'array' or jsonb_array_length(p_pedido -> 'itens') = 0 then
    perform interno.erro('carrinho_vazio', 'O carrinho está vazio.');
  end if;
  -- colaborador: pelo id guardado pela E15 (eco_colaborador_do_link) ou pelo link; validado aqui (ativo e da loja), senão fica sem
  if nullif(p_pedido ->> 'colaborador_id', '') is not null then
    begin
      select c.id into v_colab from public.colaboradores c where c.id = (p_pedido ->> 'colaborador_id')::uuid and c.loja_id = lid and c.ativo;
    exception when invalid_text_representation then v_colab := null;
    end;
  end if;
  if v_colab is null and nullif(p_pedido ->> 'colaborador', '') is not null then
    v_colab := interno.colaborador_do_link(lid, p_pedido ->> 'colaborador');
  end if;

  insert into public.vendas (loja_id, tipo, origem, colaborador_id) values (lid, 'dav', 'site', v_colab) returning id into v_vid;

  for it in select p.id, p.codigo, p.descricao, p.unidade, p.preco_venda, p.custo, p.site_promocao, sum((e ->> 'quantidade')::numeric) as qtd
            from jsonb_array_elements(p_pedido -> 'itens') e join public.produtos p on p.id = (e ->> 'produto_id')::uuid
            where p.ativo and p.visivel_site group by p.id order by p.id loop
    if it.qtd is null or it.qtd <= 0 or it.qtd <> trunc(it.qtd) then perform interno.erro('quantidade_invalida', 'Quantidade inválida.'); end if;
    insert into public.estoque_saldos (produto_id, loja_id, local) values (it.id, lid, 'frente') on conflict do nothing;
    perform 1 from public.estoque_saldos s where s.produto_id = it.id and s.loja_id = lid and s.local = 'frente' for update;
    disp := interno.saldo(lid, it.id, 'frente') - interno.reservado(lid, it.id);
    if disp < it.qtd then
      perform interno.erro('sem_estoque', 'Só temos ' || greatest(disp, 0) || ' de ' || it.descricao || ' nesta loja.');
    end if;
    insert into public.venda_itens (venda_id, produto_id, codigo, descricao, unidade, quantidade, preco_tabela, preco_unitario, custo_unitario)
    values (v_vid, it.id, it.codigo, it.descricao, it.unidade, it.qtd::int, it.preco_venda, it.preco_venda, it.custo);
    perform interno.atualizar_reserva(v_vid, it.id);
  end loop;
  if (select count(*) from public.venda_itens vi where vi.venda_id = v_vid) <> (select count(distinct (e ->> 'produto_id')) from jsonb_array_elements(p_pedido -> 'itens') e) then
    perform interno.erro('produto_indisponivel', 'Um dos produtos não está mais disponível no site.');
  end if;

  select coalesce(sum(vi.total), 0) into v_sub from public.venda_itens vi where vi.venda_id = v_vid;
  if cfg.promo_3por2 then
    -- a cada 3 unidades de produtos "3 por 2", a de menor valor sai de graça
    select coalesce(sum(u.preco), 0) into v_promo from (
      select x.preco, row_number() over (order by x.preco) as rn, count(*) over () as n
      from (select vi.preco_unitario as preco from public.venda_itens vi join public.produtos p on p.id = vi.produto_id
            cross join generate_series(1, vi.quantidade) where vi.venda_id = v_vid and p.site_promocao) x) u
    where u.rn <= u.n / 3;
  end if;
  if v_forma = 'pix' then v_pix := round((v_sub - v_promo) * cfg.desconto_pix_pct / 100, 2); end if;
  if v_forma = 'credito' then
    if v_parc < 1 or v_parc > (case when v_sub - v_promo >= 60 then least(3, floor((v_sub - v_promo) / 30))::int else 1 end) then
      perform interno.erro('parcelas_invalidas', 'Até 3x sem juros a partir de R$ 60 (parcela mínima de R$ 30).');
    end if;
  else
    v_parc := 1;
  end if;
  v_total := v_sub - v_promo - v_pix + v_taxa;
  -- Dinheiro com troco: o valor tem de cobrir o total (já com taxa e promoções). Aceita vírgula ("100,50").
  if v_forma = 'dinheiro' and nullif(trim(coalesce(pag ->> 'troco_para', '')), '') is not null then
    begin
      v_troco := round(replace(trim(pag ->> 'troco_para'), ',', '.')::numeric, 2);
    exception when others then
      v_troco := null;
    end;
    if v_troco is null or v_troco <= 0 or v_troco >= 1000000 then
      perform interno.erro('troco_invalido', 'Digite só o valor do troco, ex.: 100.');
    end if;
    if v_troco < v_total then
      perform interno.erro('troco_insuficiente', 'O troco precisa ser para um valor igual ou maior que o total do pedido (' || interno.reais(v_total) || ').');
    end if;
  end if;
  update public.vendas set desconto_valor = v_promo + v_pix, acrescimo_valor = v_taxa where id = v_vid;
  perform interno.recalcular_venda(v_vid);

  v_num := interno.proximo_numero(lid, 'pedido_site', 0::smallint) + 1000;
  v_cod := l.codigo || '-' || v_num;
  insert into public.pedidos_site (loja_id, numero, codigo, venda_id, colaborador_id, origem, cliente_nome, cliente_whatsapp, cliente_nascimento,
    tipo_entrega, horario, bairro, rua, numero_endereco, complemento, referencia, taxa_entrega, forma_pagamento, parcelas, troco_para, observacao,
    subtotal, desconto_promocao, desconto_pix, total, uuid_local)
  values (lid, v_num, v_cod, v_vid, v_colab, case when v_colab is not null then 'link' else 'site' end, v_nome, v_whats, v_nasc,
    v_tipo, nullif(ent ->> 'horario', ''), nullif(ent ->> 'bairro', ''), nullif(ent ->> 'rua', ''), nullif(ent ->> 'numero', ''),
    nullif(ent ->> 'complemento', ''), nullif(ent ->> 'referencia', ''), v_taxa, v_forma, v_parc,
    case when v_forma = 'dinheiro' then v_troco end, nullif(left(trim(coalesce(p_pedido ->> 'observacao', '')), 500), ''),
    v_sub, v_promo, v_pix, v_total, (p_pedido ->> 'uuid_local')::uuid)
  returning id into v_pid;
  insert into public.pedido_eventos (pedido_id, de, para) values (v_pid, null, 'novo');
  return query select * from interno.pedido_criado(v_pid);
end
$$;

create or replace function interno.cancelar_venda_estornar(p_venda_id uuid, p_usuario uuid, p_autorizador uuid, p_motivo text, p_observacao text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.vendas;
  cid uuid;
  doc text;
  it record;
  credito numeric;
  dinheiro numeric;
  estornos jsonb;
  cancel_id uuid;
  nota text := p_observacao;
  teve_devolucao boolean;
  teve_baixa boolean;
  teve_troca boolean;
  troca_volta numeric;
  familia uuid[];
  ja_dinheiro numeric;
  ja_credito numeric;
  ja_troca numeric;
begin
  if p_usuario is null then perform interno.erro('usuario_obrigatorio', 'Cancelamento fiscal sem usuário'); end if;
  select * into v from public.vendas where id = p_venda_id for update;
  if not found then perform interno.erro('venda_inexistente', 'Venda não encontrada'); end if;
  if v.situacao = 'cancelada' then return jsonb_build_object('ja_cancelada', true, 'venda_id', v.id); end if;
  if v.situacao not in ('finalizada', 'aguardando_autorizacao') then
    perform interno.erro('venda_situacao', 'A venda está ' || v.situacao || ': não dá para cancelar');
  end if;
  doc := case v.tipo when 'dav' then 'DAV ' || v.numero else 'NFC-e ' || v.serie || '/' || v.numero end || ' cancelado';
  select c.id into cid from public.caixas c where c.terminal_id = v.terminal_id and c.fechado_em is null;

  if v.origem_dav_id is not null then
    update public.vendas set situacao = 'cancelada', cancelada_em = public.agora(), cancelada_por = p_usuario where id = v.id;
    update public.vendas set situacao = 'finalizada', nfce_importada_id = null where id = v.origem_dav_id and situacao = 'importada';
    insert into public.cancelamentos (venda_id, caixa_id, motivo, observacao, dinheiro_devolvido, credito_devolvido, estornos, usuario_id, autorizador_id)
    values (v.id, cid, p_motivo, nota || ' [cópia NFC-e de DAV importado: o DAV voltou a finalizado]', 0, 0, '[]', p_usuario, p_autorizador)
    returning id into cancel_id;
    return jsonb_build_object('venda_id', v.id, 'cancelamento_id', cancel_id, 'dav_restaurado', v.origem_dav_id);
  end if;

  familia := interno.venda_familia(v.id);
  teve_devolucao := exists (select 1 from public.vendas x where x.id = any (familia) and x.devolvido_valor > 0) or exists (select 1 from public.devolucoes d where d.venda_id = any (familia));
  teve_baixa := exists (select 1 from public.titulos t where t.venda_id = v.id and t.principal_aberto < t.valor and t.situacao <> 'cancelado');
  teve_troca := exists (select 1 from public.trocas t where t.venda_origem_id = any (familia) and t.situacao <> 'desfeita');
  if teve_troca then nota := nota || ' [a venda tinha troca: voltou à Frente só o que não foi trocado; conferir o crédito da troca]'; end if;
  if teve_devolucao then nota := nota || ' [a venda tinha devolução: voltou à Frente só o que não foi devolvido]'; end if;
  if teve_baixa then nota := nota || ' [a venda tinha parcela paga: conferir as baixas em Contas a receber]'; end if;

  for it in select i.produto_id,
                   sum(i.quantidade - coalesce((select sum(di.quantidade) from public.devolucao_itens di where di.venda_item_id = i.id), 0)
                                    - coalesce((select sum(ti.quantidade) from public.troca_itens ti join public.trocas t on t.id = ti.troca_id
                                                where ti.venda_item_id = i.id and t.situacao <> 'desfeita'), 0))::int as qtd
            from public.venda_itens i where i.venda_id = v.id and not i.cancelado group by i.produto_id loop
    if it.qtd > 0 then
      perform interno.mover_estoque(v.loja_id, it.produto_id, 'frente', it.qtd, 'venda_cancelada', p_motivo, nota, 'vendas', v.id, doc, cid, p_usuario);
    end if;
  end loop;

  select coalesce(sum(p.valor) filter (where p.tipo = 'credito_cliente'), 0), coalesce(sum(p.valor) filter (where p.tipo = 'dinheiro'), 0) - v.troco
    into credito, dinheiro
  from public.venda_pagamentos p where p.venda_id = v.id and p.ativo;
  -- o que já voltou ao cliente por devolução ou troca não volta de novo (R$ 100 em dinheiro com devolução de R$ 40 devolvem 60, não 140)
  select coalesce(sum(d.reembolsado) filter (where d.forma_reembolso = 'dinheiro'
                    or (d.forma_reembolso = 'forma' and d.forma_id in (select f.id from public.formas_pagamento f where f.tipo = 'dinheiro'))), 0),
         coalesce(sum(d.reembolsado) filter (where d.forma_reembolso = 'credito_cliente'), 0)
    into ja_dinheiro, ja_credito
  from public.devolucoes d where d.venda_id = any (familia);
  select coalesce(sum(t.valor_credito), 0) into ja_troca from public.trocas t where t.venda_origem_id = any (familia) and t.situacao <> 'desfeita';
  dinheiro := greatest(dinheiro - ja_dinheiro - ja_troca, 0);
  credito := greatest(credito - ja_credito, 0);
  -- o crédito de troca usado nesta venda volta como crédito do cliente (junto com o crédito do cliente pago)
  troca_volta := least(v.credito_troca, v.total);
  if troca_volta > 0 and v.cliente_id is null then nota := nota || ' [a venda usou crédito de troca de ' || interno.reais(troca_volta) || ' e não tem cliente: o crédito não pôde voltar]'; troca_volta := 0; end if;
  credito := credito + troca_volta;
  if credito > 0 and v.cliente_id is not null then
    perform interno.mover_credito(v.cliente_id, credito, 'estorno_cancelamento', doc, v.id, cid, null,
      case when troca_volta > 0 then 'Inclui crédito de troca usado na venda' end, p_usuario, null);
  end if;
  update public.titulos set situacao = 'cancelado', cancelado_em = public.agora() where venda_id = v.id and situacao = 'aberto';
  select coalesce(jsonb_agg(jsonb_build_object('forma', f.nome, 'tipo', p.tipo, 'valor', p.valor)), '[]') into estornos
  from public.venda_pagamentos p join public.formas_pagamento f on f.id = p.forma_id
  where p.venda_id = v.id and p.ativo and p.tipo in ('credito', 'debito', 'pix', 'vale', 'outro');
  insert into public.cancelamentos (venda_id, caixa_id, motivo, observacao, dinheiro_devolvido, credito_devolvido, estornos, usuario_id, autorizador_id)
  values (v.id, cid, p_motivo, nota, greatest(dinheiro, 0), credito, estornos, p_usuario, p_autorizador)
  returning id into cancel_id;
  update public.vendas set situacao = 'cancelada', cancelada_em = public.agora(), cancelada_por = p_usuario where id = v.id;
  if v.cliente_id is not null then perform interno.recalcular_etiquetas(v.cliente_id); end if;
  return jsonb_build_object('venda_id', v.id, 'cancelamento_id', cancel_id, 'caixa_id', cid, 'dinheiro_a_devolver', greatest(dinheiro, 0),
                            'credito_devolvido', credito, 'estornos', estornos);
end
$$;

create or replace function public.estoque_saida(
  p_loja_id uuid, p_produto_id uuid, p_local text, p_quantidade integer, p_motivo text,
  p_observacao text default null, p_token uuid default null, p_uuid_local uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  mov uuid;
  ex public.estoque_movimentos;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('estoque_movimento:' || p_uuid_local::text, 0));
    select * into ex from public.estoque_movimentos m where m.uuid_local = p_uuid_local;
    if found then
      if ex.loja_id <> p_loja_id or ex.produto_id <> p_produto_id or ex.local <> p_local or ex.tipo <> 'saida'
         or -ex.quantidade <> p_quantidade or ex.motivo is distinct from p_motivo then
        perform interno.erro('uuid_local_em_uso', 'Esta saída já foi registrada com outros dados');
      end if;
      return ex.id;
    end if;
  end if;
  perform interno.autorizacao('estoque.saida', p_token, 'produtos', p_produto_id, null, p_loja_id);
  if p_local not in ('frente', 'fundo') then perform interno.erro('local_invalido', 'Escolha Frente de loja ou Fundo de loja'); end if;
  if coalesce(p_quantidade, 0) <= 0 then perform interno.erro('quantidade_invalida', 'Informe uma quantidade inteira maior que zero'); end if;
  if p_motivo not in ('perda_avaria', 'vencido', 'uso_interno', 'brinde_amostra', 'ajuste_inventario', 'furto_extravio', 'outro') then
    perform interno.erro('motivo_obrigatorio', 'Escolha o motivo');
  end if;
  if p_motivo = 'outro' and nullif(trim(coalesce(p_observacao, '')), '') is null then
    perform interno.erro('observacao_obrigatoria', 'Descreva o motivo em Observação');
  end if;
  -- na Frente, o que está reservado em venda aberta (ou pedido do site) não sai: disponível = Frente − reservado
  if p_local = 'frente' and p_quantidade <= interno.saldo(p_loja_id, p_produto_id, p_local)
     and p_quantidade > interno.saldo(p_loja_id, p_produto_id, p_local) - interno.reservado(p_loja_id, p_produto_id) then
    perform interno.erro('saida_maior_que_disponivel', 'A saída não pode passar do disponível na Frente de loja (' ||
      greatest(interno.saldo(p_loja_id, p_produto_id, p_local) - interno.reservado(p_loja_id, p_produto_id), 0) || ' disponíveis; ' ||
      interno.reservado(p_loja_id, p_produto_id) || ' reservados em venda aberta ou pedido do site)');
  end if;
  if p_quantidade > interno.saldo(p_loja_id, p_produto_id, p_local) then
    perform interno.erro('saida_maior_que_estoque', 'A saída não pode ser maior que o estoque de ' || interno.nome_local(p_local));
  end if;
  mov := interno.mover_estoque(p_loja_id, p_produto_id, p_local, -p_quantidade, 'saida', p_motivo, p_observacao,
                               null, null, null, null, u.id, null);
  update public.estoque_movimentos set uuid_local = p_uuid_local where id = mov and p_uuid_local is not null;
  return mov;
end
$$;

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
  cdoc text;
begin
  v := interno.venda_aberta(p_venda_id, u.id);
  if p_cliente_id is not null then
    select id, bloqueado, documento into c from public.clientes where id = p_cliente_id;
    if not found then perform interno.erro('cliente_inexistente', 'Cliente não encontrado'); end if;
    cdoc := c.documento;
    if c.bloqueado then perform interno.erro('cliente_bloqueado', 'Vendas bloqueadas, fale com o gerente'); end if;
  end if;
  update public.vendas set cliente_id = p_cliente_id,
    cpf_na_nota = case when tipo = 'nfce' and p_cliente_id is not null then coalesce(cpf_na_nota, cdoc) else cpf_na_nota end
  where id = v.id;
end
$$;

do $$ begin perform interno.aplicar_grants(); end $$;
