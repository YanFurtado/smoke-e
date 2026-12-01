-- CX-05 · troca (P11): a janela Troca registra só os devolvidos e gera o crédito de troca, pelo valor pago de fato
-- requer: public.registrar_troca(uuid, uuid, jsonb, text, uuid, uuid), public.desfazer_troca(uuid), public.itens_para_troca(uuid), public.trocas
--
-- Dados: BD-08 (PNZ, Terminal 01, arthur/bruno/admin.teste). Tudo o que o teste cria some no rollback.
-- Relógio: app.agora fixo em 03/12/2026 10:00; o prazo de troca (7 dias) é testado em 26/11 (dentro) e 25/11 (fora).
select plan(41);

set local app.agora = '2026-12-03 10:00:00-03';

-- ───────── preâmbulo comum dos testes de dinheiro (cada arquivo é autossuficiente) ─────────
create temp table ctx (k text primary key, v text);
create function pg_temp.c(chave text) returns text language sql stable as $$ select v from ctx where k = chave $$;
create function pg_temp.como(p_login text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = p_login), 'role', 'authenticated')::text, true)
$$;
create function pg_temp.uid(p_login text) returns uuid language sql stable as $$ select id from public.usuarios where login = p_login $$;
-- tenta(sql): 'ok' ou 'mensagem [código estável]' (o código vem no HINT de interno.erro)
create function pg_temp.tenta(p_sql text) returns text language plpgsql as $$
declare m text; h text;
begin
  execute p_sql;
  return 'ok';
exception when others then
  get stacked diagnostics m = message_text, h = pg_exception_hint;
  return m || coalesce(' [' || nullif(h, '') || ']', '');
end $$;
create function pg_temp.forma(p_loja text, p_tipo text) returns uuid language sql stable as $$
  select f.id from public.formas_pagamento f join public.lojas l on l.id = f.loja_id where l.codigo = p_loja and f.tipo = p_tipo order by f.ordem limit 1
$$;
-- vender(login, terminal, itens, pagamentos, cliente, prazo, tipo): abre, lança, identifica e finaliza pelas RPCs reais
create function pg_temp.vender(p_login text, p_terminal uuid, p_itens jsonb, p_pagamentos jsonb, p_cliente uuid default null,
                               p_prazo jsonb default null, p_tipo text default 'dav') returns uuid language plpgsql as $$
declare vid uuid; it jsonb;
begin
  perform pg_temp.como(p_login);
  vid := public.abrir_venda(p_terminal, p_tipo);
  for it in select * from jsonb_array_elements(p_itens) loop
    perform public.lancar_item(vid, (it ->> 'produto_id')::uuid, (it ->> 'quantidade')::int);
  end loop;
  if p_cliente is not null then perform public.definir_cliente_venda(vid, p_cliente); end if;
  perform public.finalizar_venda(vid, p_pagamentos, 0, 0, p_prazo);
  return vid;
end $$;
-- ───────── fim do preâmbulo ─────────

-- Preparação: senhas conhecidas, caixa novo, produtos com preço fixo (R$ 40,00 e R$ 60,00), clientes
do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  t1 uuid := (select id from public.terminais where loja_id = pnz and numero = 1);
  pa uuid := (select id from public.produtos where descricao = 'Isqueiro Clipper Grande');
  pb uuid := (select id from public.produtos where descricao = 'Carvão de coco 1 kg');
  cx uuid; cli uuid; cli_prazo uuid;
begin
  assert pa is not null and pb is not null and t1 is not null, 'dados de teste (BD-08) ausentes: rode scripts/db/semear.sh';
  update public.usuarios set auth_id = gen_random_uuid(), senha_hash = extensions.crypt('111111', extensions.gen_salt('bf'))
   where login in ('arthur', 'bruno', 'admin.teste');
  update public.produtos set preco_venda = 40.00, preco_atacado = null where id = pa;
  update public.produtos set preco_venda = 60.00, preco_atacado = null where id = pb;
  update public.caixas set fechado_em = greatest(public.agora(), aberto_em) where terminal_id = t1 and fechado_em is null;
  perform pg_temp.como('arthur');
  cx := public.abrir_caixa(t1, '111111', 100);
  perform pg_temp.como('admin.teste');
  perform public.estoque_entrada(pnz, pa, 'frente', 200, 'ajuste_inventario');
  perform public.estoque_entrada(pnz, pb, 'frente', 200, 'ajuste_inventario');
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente QA CX-05 Troca', '87999990051', 0) returning id into cli;
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente QA CX-05 Prazo', '87999990052', 1000) returning id into cli_prazo;
  insert into ctx values ('pnz', pnz), ('t1', t1), ('pa', pa), ('pb', pb), ('cx', cx), ('cli', cli), ('cli_prazo', cli_prazo);
end $$;

-- venda de origem sem desconto: 1 × R$ 40,00 pago em PIX (vira origem de troca nos testes de regra)
create function pg_temp.origem(p_chave text) returns uuid language plpgsql as $$
declare v uuid;
begin
  v := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 40)));
  insert into ctx values (p_chave, v::text) on conflict (k) do update set v = excluded.v;
  return v;
end $$;
-- troca de 1 unidade do único item da venda de origem para uma venda nova (devolve o id da troca)
create function pg_temp.trocar(p_origem uuid, p_ticket text default null, p_token uuid default null, p_produto uuid default null) returns uuid language plpgsql as $$
declare d uuid; item uuid;
begin
  perform pg_temp.como('arthur');
  d := public.abrir_venda(pg_temp.c('t1')::uuid, 'dav');
  select id into item from public.venda_itens where venda_id = p_origem and not cancelado and (p_produto is null or produto_id = p_produto) limit 1;
  return public.registrar_troca(p_origem, d, jsonb_build_array(jsonb_build_object('venda_item_id', item, 'quantidade', 1)), p_ticket, p_token);
end $$;
-- desfaz a troca e descarta a venda de destino (para não passar de 4 vendas abertas)
create function pg_temp.limpar(p_troca uuid) returns void language plpgsql as $$
declare d uuid := (select venda_destino_id from public.trocas where id = p_troca);
begin
  perform pg_temp.como('arthur');
  perform public.desfazer_troca(p_troca);
  perform public.cancelar_venda_aberta(d);
end $$;

-- Venda de origem principal: 1 × R$ 40,00 + 1 × R$ 60,00 = R$ 100,00 com R$ 5,00 de desconto (5%, sem senha) = R$ 95,00, pago em dinheiro
do $$
declare vo uuid;
begin
  perform pg_temp.como('arthur');
  vo := public.abrir_venda(pg_temp.c('t1')::uuid, 'dav');
  perform public.lancar_item(vo, pg_temp.c('pa')::uuid, 1);
  perform public.lancar_item(vo, pg_temp.c('pb')::uuid, 1);
  perform public.finalizar_venda(vo, jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'dinheiro'), 'valor', 100)), 5.00);
  insert into ctx values ('vo', vo),
    ('frente_pb', interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pb')::uuid, 'frente')::text),
    ('frente_pa', interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pa')::uuid, 'frente')::text);
end $$;

-- ───────── crédito pelo valor pago de fato (com o desconto da venda) ─────────
select pg_temp.como('arthur');
select is((select total from public.vendas where id = pg_temp.c('vo')::uuid), 95.00::numeric, 'CX-05 · venda de origem: R$ 100,00 com R$ 5,00 de desconto = R$ 95,00');
select is((select valor_unitario from public.itens_para_troca(pg_temp.c('vo')::uuid) where produto_id = pg_temp.c('pb')::uuid), 57.00::numeric,
  'CX-05 · valor pago de fato do carvão: R$ 60,00 com 5% de desconto = R$ 57,00');
select is((select valor_unitario from public.itens_para_troca(pg_temp.c('vo')::uuid) where produto_id = pg_temp.c('pa')::uuid), 38.00::numeric,
  'CX-05 · valor pago de fato do isqueiro: R$ 40,00 com 5% de desconto = R$ 38,00');
select is((select min(disponivel) from public.itens_para_troca(pg_temp.c('vo')::uuid)), 1,
  'CX-05 · antes da troca cada item tem 1 unidade disponível');

-- ───────── P11: a troca registra só o devolvido e põe o crédito na venda aberta (ainda vazia) ─────────
do $$
declare d uuid; item uuid; tid uuid;
begin
  perform pg_temp.como('arthur');
  d := public.abrir_venda(pg_temp.c('t1')::uuid, 'dav');
  select id into item from public.venda_itens where venda_id = pg_temp.c('vo')::uuid and produto_id = pg_temp.c('pb')::uuid;
  tid := public.registrar_troca(pg_temp.c('vo')::uuid, d, jsonb_build_array(jsonb_build_object('venda_item_id', item, 'quantidade', 1)));
  insert into ctx values ('d1', d), ('item_pb', item), ('troca1', tid);
end $$;
select is((select valor_credito from public.trocas where id = pg_temp.c('troca1')::uuid), 57.00::numeric,
  'CX-05 · trocas.valor_credito = R$ 57,00 (valor pago, não o preço de tabela de R$ 60,00)');
select is((select credito_troca from public.vendas where id = pg_temp.c('d1')::uuid), 57.00::numeric,
  'CX-05 · P11: o Crédito de troca de R$ 57,00 aparece na venda aberta');
select is((select qtd_itens from public.vendas where id = pg_temp.c('d1')::uuid), 0,
  'CX-05 · P11: a troca não lança produto novo; ele é lançado depois, na própria venda');
select is((select valor_unitario from public.troca_itens where troca_id = pg_temp.c('troca1')::uuid), 57.00::numeric,
  'CX-05 · troca_itens guarda o valor unitário pago de fato');
select is(interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pb')::uuid, 'frente'), pg_temp.c('frente_pb')::int + 1,
  'CX-05 · o produto devolvido volta à Frente (configuração "volta ao estoque" ligada)');
select is((select count(*)::int from public.estoque_movimentos m where m.origem_id = pg_temp.c('troca1')::uuid and m.tipo = 'troca'
           and m.local = 'frente' and m.quantidade = 1 and m.documento like 'Troca % (venda %)'), 1,
  'CX-05 · movimento "troca" de +1 na Frente, aparece no rastreio com o documento da troca');
select is(pg_temp.tenta(format($$select public.cancelar_venda_aberta(%L)$$, pg_temp.c('d1'))),
  'Esta venda tem crédito de troca: desfaça a troca antes de cancelar [venda_com_troca]',
  'CX-05 · venda com crédito de troca não cancela sem desfazer a troca');
select is((select min(disponivel) filter (where produto_id = pg_temp.c('pb')::uuid) from public.itens_para_troca(pg_temp.c('vo')::uuid)), 0,
  'CX-05 · o carvão já trocado não tem mais unidade disponível');
select is(pg_temp.tenta(format($$select pg_temp.trocar(%L, null, null, %L)$$, pg_temp.c('vo'), pg_temp.c('pa'))),
  'ok', 'CX-05 · o outro item (isqueiro) ainda pode ser trocado');
do $$
begin
  -- a tentativa acima criou a troca do isqueiro numa venda nova: desfaz para voltar ao estado anterior
  perform pg_temp.como('arthur');
  perform pg_temp.limpar((select id from public.trocas where venda_origem_id = pg_temp.c('vo')::uuid and situacao = 'aberta' and id <> pg_temp.c('troca1')::uuid));
end $$;
select is(pg_temp.tenta(format($$select public.registrar_troca(%L, %L, %L::jsonb)$$, pg_temp.c('vo'), pg_temp.c('d1'),
  jsonb_build_array(jsonb_build_object('venda_item_id', pg_temp.c('item_pb')::uuid, 'quantidade', 1)))),
  'Quantidade maior que a disponível para troca: Carvão de coco 1 kg [quantidade_invalida]',
  'CX-05 · trocar de novo o item já trocado é recusado (quantidade maior que a disponível)');

-- aplica o crédito: produtos novos lançados na venda (2 × R$ 40,00 = R$ 80,00) e o resto pago em dinheiro
do $$
begin
  perform pg_temp.como('arthur');
  perform public.lancar_item(pg_temp.c('d1')::uuid, pg_temp.c('pa')::uuid, 2);
  create temp table r1 as select * from public.finalizar_venda(pg_temp.c('d1')::uuid,
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'dinheiro'), 'valor', 30)));
end $$;
select is((select total from r1), 80.00::numeric, 'CX-05 · venda nova com 2 produtos: total R$ 80,00');
select is((select troco from r1), 7.00::numeric, 'CX-05 · R$ 80,00 - crédito de troca R$ 57,00 = R$ 23,00; R$ 30,00 em dinheiro dão troco de R$ 7,00');
select is((select situacao from public.trocas where id = pg_temp.c('troca1')::uuid), 'usada', 'CX-05 · a troca fica "usada" ao finalizar a venda');
select is(pg_temp.tenta(format($$select public.desfazer_troca(%L)$$, pg_temp.c('troca1'))),
  'Troca não encontrada ou já usada [troca_inexistente]', 'CX-05 · troca já usada não desfaz');

-- ───────── F6: troca com crédito e sem produto novo oferece desfazer ─────────
do $$
declare d uuid; tid uuid;
begin
  tid := pg_temp.trocar(pg_temp.c('vo')::uuid, null, null, pg_temp.c('pa')::uuid);
  insert into ctx values ('troca2', tid), ('frente_pa_com_troca', interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pa')::uuid, 'frente')::text),
    ('d2', (select venda_destino_id::text from public.trocas where id = tid));
end $$;
select is((select credito_troca from public.vendas where id = pg_temp.c('d2')::uuid), 38.00::numeric,
  'CX-05 · troca do isqueiro: crédito de R$ 38,00 (R$ 40,00 com 5% de desconto)');
do $$ begin perform pg_temp.como('arthur'); perform public.desfazer_troca(pg_temp.c('troca2')::uuid); end $$;
select is(interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pa')::uuid, 'frente'), pg_temp.c('frente_pa_com_troca')::int - 1,
  'CX-05 · desfazer a troca: o isqueiro sai da Frente de novo');
select is((select credito_troca from public.vendas where id = pg_temp.c('d2')::uuid), 0.00::numeric,
  'CX-05 · desfazer a troca: o crédito some da venda');
select is((select situacao from public.trocas where id = pg_temp.c('troca2')::uuid), 'desfeita', 'CX-05 · a troca fica "desfeita"');
select is((select min(disponivel) filter (where produto_id = pg_temp.c('pa')::uuid) from public.itens_para_troca(pg_temp.c('vo')::uuid)), 1,
  'CX-05 · depois de desfeita o isqueiro volta a poder ser trocado');
do $$ begin perform public.cancelar_venda_aberta(pg_temp.c('d2')::uuid); end $$;

-- ───────── regra: exigir ticket de troca ─────────
do $$ begin
  perform pg_temp.origem('o_ticket');
  update public.configuracoes set troca_exige_ticket = true where loja_id = pg_temp.c('pnz')::uuid;
end $$;
select is(pg_temp.tenta(format($$select pg_temp.trocar(%L)$$, pg_temp.c('o_ticket'))),
  'Informe o número do ticket de troca desta venda [ticket_invalido]', 'CX-05 · exigir ticket ligado: sem ticket a troca é recusada');
select is(pg_temp.tenta(format($$select pg_temp.trocar(%L, 'T1')$$, pg_temp.c('o_ticket'))),
  'Informe o número do ticket de troca desta venda [ticket_invalido]', 'CX-05 · ticket de outra venda é recusado');
select is(pg_temp.tenta(format($$select pg_temp.limpar(pg_temp.trocar(%L, ' t' || %L))$$, pg_temp.c('o_ticket'), (select numero from public.vendas where id = pg_temp.c('o_ticket')::uuid))),
  'ok', 'CX-05 · ticket "T" + número da venda (sem diferenciar maiúscula) libera a troca');
update public.configuracoes set troca_exige_ticket = false where loja_id = (select id from public.lojas where codigo = 'PNZ');

-- ───────── regra: senha na troca ─────────
update public.configuracoes set troca_pede_senha = true where loja_id = (select id from public.lojas where codigo = 'PNZ');
select is(pg_temp.tenta(format($$select pg_temp.trocar(%L)$$, pg_temp.c('o_ticket'))),
  'Esta função pede a senha do supervisor [senha_supervisor]', 'CX-05 · troca pede senha ligado: operador sem token é recusado');
do $$
declare tok uuid; tid uuid;
begin
  perform pg_temp.como('arthur');
  tok := public.autorizar('venda.devolucao_autorizar', pg_temp.uid('bruno'), '111111', 'Troca');
  tid := pg_temp.trocar(pg_temp.c('o_ticket')::uuid, null, tok);
  insert into ctx values ('troca_senha', tid);
end $$;
select is((select autorizador_id from public.trocas where id = pg_temp.c('troca_senha')::uuid), pg_temp.uid('bruno'),
  'CX-05 · troca com a senha do supervisor guarda quem autorizou');
do $$ begin perform pg_temp.limpar(pg_temp.c('troca_senha')::uuid); end $$;
update public.configuracoes set troca_pede_senha = false where loja_id = (select id from public.lojas where codigo = 'PNZ');

-- ───────── regra: prazo para trocar (7 dias): no limite passa, um dia depois pede o supervisor ─────────
set local app.agora = '2026-11-26 23:59:00-03';
select pg_temp.origem('o_7dias');
set local app.agora = '2026-11-25 12:00:00-03';
select pg_temp.origem('o_8dias');
set local app.agora = '2026-12-03 10:00:00-03';
select is(pg_temp.tenta(format($$select pg_temp.limpar(pg_temp.trocar(%L))$$, pg_temp.c('o_7dias'))), 'ok',
  'CX-05 · venda de 26/11 23:59 (Recife) em 03/12: 7 dias, dentro do prazo, sem senha');
select is(pg_temp.tenta(format($$select pg_temp.trocar(%L)$$, pg_temp.c('o_8dias'))),
  'Esta função pede a senha do supervisor [senha_supervisor]', 'CX-05 · venda de 25/11 em 03/12: 8 dias, fora do prazo, pede o supervisor');
do $$
declare tok uuid; tid uuid;
begin
  perform pg_temp.como('arthur');
  tok := public.autorizar('venda.troca_fora_prazo', pg_temp.uid('bruno'), '111111', 'Fora do prazo');
  tid := pg_temp.trocar(pg_temp.c('o_8dias')::uuid, null, tok);
  insert into ctx values ('troca_fora', tid);
end $$;
select is((select autorizador_id from public.trocas where id = pg_temp.c('troca_fora')::uuid), pg_temp.uid('bruno'),
  'CX-05 · troca fora do prazo com o token do supervisor fica registrada com ele');
do $$ begin perform pg_temp.limpar(pg_temp.c('troca_fora')::uuid); end $$;

-- ───────── regra: produto não volta ao estoque ─────────
do $$ begin
  perform pg_temp.origem('o_sem_estoque');
  update public.configuracoes set troca_volta_estoque = false where loja_id = pg_temp.c('pnz')::uuid;
  insert into ctx values ('frente_pa_antes', interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pa')::uuid, 'frente')::text);
  insert into ctx values ('troca_sem_estoque', pg_temp.trocar(pg_temp.c('o_sem_estoque')::uuid)::text);
end $$;
select is(interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pa')::uuid, 'frente'), pg_temp.c('frente_pa_antes')::int,
  'CX-05 · "volta ao estoque" desligado: a Frente não recebe o produto da troca');
select is((select volta_estoque from public.troca_itens where troca_id = pg_temp.c('troca_sem_estoque')::uuid), false,
  'CX-05 · troca_itens marca que o item não voltou ao estoque');
select is((select valor_credito from public.trocas where id = pg_temp.c('troca_sem_estoque')::uuid), 40.00::numeric,
  'CX-05 · mesmo sem voltar ao estoque o crédito é de R$ 40,00');
do $$ begin perform pg_temp.limpar(pg_temp.c('troca_sem_estoque')::uuid); end $$;
update public.configuracoes set troca_volta_estoque = true where loja_id = (select id from public.lojas where codigo = 'PNZ');

-- ───────── regra: sobra da troca vira crédito (com cliente) ou troco (desligado) ─────────
-- origem com cliente; crédito de R$ 40,00 contra venda nova de R$ 40,00 menos... aqui a venda nova é de 1 × R$ 40,00 e a troca é de R$ 60,00
do $$
declare vo uuid; d uuid; item uuid; tid uuid;
begin
  perform pg_temp.como('arthur');
  vo := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pb')::uuid, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 60)), pg_temp.c('cli')::uuid);
  d := public.abrir_venda(pg_temp.c('t1')::uuid, 'dav');
  perform public.lancar_item(d, pg_temp.c('pa')::uuid, 1);
  select id into item from public.venda_itens where venda_id = vo;
  tid := public.registrar_troca(vo, d, jsonb_build_array(jsonb_build_object('venda_item_id', item, 'quantidade', 1)));
  insert into ctx values ('d_sobra', d), ('troca_sobra', tid);
end $$;
select is((select cliente_id from public.vendas where id = pg_temp.c('d_sobra')::uuid), pg_temp.c('cli')::uuid,
  'CX-05 · a troca leva o cliente da venda de origem para a venda nova');
do $$ begin
  create temp table r2 as select * from public.finalizar_venda(pg_temp.c('d_sobra')::uuid, '[]'::jsonb);
end $$;
select is((select sobra_credito from r2), 20.00::numeric, 'CX-05 · crédito de R$ 60,00 em venda de R$ 40,00: sobra de R$ 20,00 vira crédito do cliente');
select is((select credito_saldo from public.clientes where id = pg_temp.c('cli')::uuid), 20.00::numeric,
  'CX-05 · saldo de crédito do cliente = sobra da troca (R$ 20,00)');
select is((select origem from public.credito_movimentos where cliente_id = pg_temp.c('cli')::uuid), 'sobra_troca',
  'CX-05 · movimento de crédito com origem "sobra_troca"');

-- sobra como troco quando a configuração manda devolver em dinheiro
do $$
declare vo uuid; d uuid; item uuid;
begin
  update public.configuracoes set sobra_troca_vira_credito = false where loja_id = pg_temp.c('pnz')::uuid;
  vo := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pb')::uuid, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 60)));
  d := public.abrir_venda(pg_temp.c('t1')::uuid, 'dav');
  perform public.lancar_item(d, pg_temp.c('pa')::uuid, 1);
  select id into item from public.venda_itens where venda_id = vo;
  perform public.registrar_troca(vo, d, jsonb_build_array(jsonb_build_object('venda_item_id', item, 'quantidade', 1)));
  create temp table r3 as select * from public.finalizar_venda(d, '[]'::jsonb);
end $$;
select is((select troco from r3), 20.00::numeric, '"CX-05 · sobra vira crédito" desligado: a sobra de R$ 20,00 sai como troco');
select is((select credito_saldo from public.clientes where id = pg_temp.c('cli')::uuid), 20.00::numeric,
  'CX-05 · sobra desligada: nenhum crédito novo foi lançado');
update public.configuracoes set sobra_troca_vira_credito = true where loja_id = (select id from public.lojas where codigo = 'PNZ');

-- ───────── troca de venda a prazo (abater parcelas): ainda não implementada na RPC ─────────
do $$
declare vp uuid;
begin
  vp := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'prazo'), 'valor', 40)), pg_temp.c('cli_prazo')::uuid,
    jsonb_build_object('parcelas', 2, 'primeiro_vencimento', '2027-01-02'));
  insert into ctx values ('o_prazo', vp);
end $$;
select case
  when pg_temp.tenta(format($$select pg_temp.trocar(%L)$$, pg_temp.c('o_prazo'))) like 'nao_implementado%'
    then skip('CX-05 · troca de venda a prazo abate parcelas: a RPC registrar_troca responde "nao_implementado" (use a devolução)', 1)
  else fail('CX-05 · troca de venda a prazo foi implementada: escrever a asserção do abatimento das parcelas')
end;

select * from finish();
