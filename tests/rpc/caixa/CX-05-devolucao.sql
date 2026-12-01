-- CX-05 · devolução (P10): valor pago de fato, venda a prazo abate a parcela mais nova primeiro, reembolso pelo que sobra
-- requer: public.registrar_devolucao(uuid, jsonb, text, uuid, uuid, uuid, uuid, numeric, uuid), public.devolucoes, public.abatimentos, public.dar_baixa(uuid[], numeric, jsonb, numeric, boolean, uuid, uuid, uuid, uuid, uuid)
--
-- Dados: BD-08 (PNZ, Terminal 01, arthur/bruno/admin.teste). Tudo o que o teste cria some no rollback.
-- Relógio: app.agora fixo em 03/12/2026 10:00 (e 10:05/10:10 no teste de desfazer baixa depois da devolução).
select plan(46);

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
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente QA CX-05 Devolucao', '87999990053', 0) returning id into cli;
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente QA CX-05 Prazo', '87999990054', 2000) returning id into cli_prazo;
  insert into ctx values ('pnz', pnz), ('t1', t1), ('pa', pa), ('pb', pb), ('cx', cx), ('cli', cli), ('cli_prazo', cli_prazo);
end $$;

-- devolver(venda, produto, qtd, forma de reembolso, forma, cliente, token): uma linha de item, como a tela D19
create function pg_temp.devolver(p_venda uuid, p_produto uuid, p_qtd int, p_forma text, p_forma_id uuid default null,
                                 p_cliente uuid default null, p_token uuid default null) returns uuid language plpgsql as $$
declare item uuid;
begin
  perform pg_temp.como('arthur');
  select id into item from public.venda_itens where venda_id = p_venda and produto_id = p_produto and not cancelado limit 1;
  return (public.registrar_devolucao(p_venda, jsonb_build_array(jsonb_build_object('venda_item_id', item, 'quantidade', p_qtd)),
                                     p_forma, p_forma_id, p_cliente, null, p_token) ->> 'id')::uuid;
end $$;
create function pg_temp.parcela(p_venda uuid, p_n int) returns public.titulos language sql stable as $$
  select t from public.titulos t where t.venda_id = p_venda and t.parcela = p_n
$$;

-- Venda S1: 1 × R$ 40,00 + 1 × R$ 60,00 = R$ 100,00 com R$ 5,00 de desconto = R$ 95,00, paga com R$ 100,00 em dinheiro (troco R$ 5,00)
do $$
declare s1 uuid;
begin
  perform pg_temp.como('arthur');
  s1 := public.abrir_venda(pg_temp.c('t1')::uuid, 'dav');
  perform public.lancar_item(s1, pg_temp.c('pa')::uuid, 1);
  perform public.lancar_item(s1, pg_temp.c('pb')::uuid, 1);
  perform public.finalizar_venda(s1, jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'dinheiro'), 'valor', 100)), 5.00);
  insert into ctx values ('s1', s1), ('frente_pb', interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pb')::uuid, 'frente')::text);
  insert into ctx values ('d1', pg_temp.devolver(s1, pg_temp.c('pb')::uuid, 1, 'dinheiro')::text);
end $$;

-- ───────── valor pago de fato, reembolso em dinheiro, estoque e gaveta ─────────
select pg_temp.como('arthur');
select is((select valor_total from public.devolucoes where id = pg_temp.c('d1')::uuid), 57.00::numeric,
  'CX-05 · devolução vale o valor pago de fato: R$ 60,00 com 5% de desconto = R$ 57,00');
select is((select reembolsado from public.devolucoes where id = pg_temp.c('d1')::uuid), 57.00::numeric,
  'CX-05 · venda à vista: reembolso de R$ 57,00 em dinheiro, nada abatido de prazo');
select is((select abatido_prazo from public.devolucoes where id = pg_temp.c('d1')::uuid), 0.00::numeric,
  'CX-05 · venda à vista não abate parcela nenhuma');
select is((select devolvido_valor from public.vendas where id = pg_temp.c('s1')::uuid), 57.00::numeric,
  'CX-05 · a venda guarda quanto já foi devolvido (R$ 57,00)');
select is(interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pb')::uuid, 'frente'), pg_temp.c('frente_pb')::int + 1,
  'CX-05 · o produto devolvido volta à Frente de loja');
select is((select count(*)::int from public.estoque_movimentos m where m.origem_id = pg_temp.c('d1')::uuid and m.tipo = 'devolucao'
           and m.local = 'frente' and m.quantidade = 1 and m.documento like 'Devolução % (venda %)'), 1,
  'CX-05 · movimento "devolucao" de +1 na Frente, visível no rastreio do produto');
select is((select usuario_id from public.devolucoes where id = pg_temp.c('d1')::uuid), pg_temp.uid('arthur'),
  'CX-05 · a devolução grava o operador');
select is((select autorizador_id from public.devolucoes where id = pg_temp.c('d1')::uuid), pg_temp.uid('arthur'),
  'CX-05 · sem "devolução pede senha", o autorizador é o próprio operador (permissão direta)');
select is((public.resumo_caixa(pg_temp.c('cx')::uuid) ->> 'dinheiro_gaveta')::numeric, 138.00::numeric,
  'CX-05 · gaveta: fundo 100,00 + dinheiro 95,00 (já sem o troco) - devolução em dinheiro 57,00 = R$ 138,00');
select is((public.resumo_caixa(pg_temp.c('cx')::uuid) ->> 'devolucoes_dinheiro')::numeric, 57.00::numeric,
  'CX-05 · o fechamento mostra R$ 57,00 de devoluções em dinheiro');

select is(pg_temp.tenta(format($$select pg_temp.devolver(%L, %L, 1, 'dinheiro')$$, pg_temp.c('s1'), pg_temp.c('pb'))),
  'Quantidade maior que a disponível para devolução: Carvão de coco 1 kg [quantidade_invalida]',
  'CX-05 · devolver de novo o item já devolvido é recusado');
select is(pg_temp.tenta(format($$select public.registrar_devolucao(%L, '[]'::jsonb, 'dinheiro')$$, pg_temp.c('s1'))),
  'Escolha os itens devolvidos [lista_vazia]', 'CX-05 · devolução sem item é recusada');
select is(pg_temp.tenta(format($$select pg_temp.devolver(%L, %L, 1, 'cheque')$$, pg_temp.c('s1'), pg_temp.c('pa'))),
  'Escolha a forma de reembolso [forma_invalida]', 'CX-05 · forma de reembolso fora da lista é recusada');

-- ───────── reembolso em crédito do cliente (e sem cliente na venda) ─────────
do $$
declare s2 uuid; s3 uuid;
begin
  s2 := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 40)), pg_temp.c('cli')::uuid);
  s3 := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 40)));
  insert into ctx values ('s2', s2), ('s3', s3), ('d2', pg_temp.devolver(s2, pg_temp.c('pa')::uuid, 1, 'credito_cliente')::text);
end $$;
select is((select credito_saldo from public.clientes where id = pg_temp.c('cli')::uuid), 40.00::numeric,
  'CX-05 · reembolso em Crédito do cliente: o crédito vai para o cliente da venda (R$ 40,00)');
select is((select origem from public.credito_movimentos where cliente_id = pg_temp.c('cli')::uuid and venda_id = pg_temp.c('s2')::uuid), 'devolucao',
  'CX-05 · movimento de crédito com origem "devolucao"');
select is((select cliente_id from public.devolucoes where id = pg_temp.c('d2')::uuid), pg_temp.c('cli')::uuid,
  'CX-05 · a devolução guarda o cliente que recebeu o crédito');
select is(pg_temp.tenta(format($$select pg_temp.devolver(%L, %L, 1, 'credito_cliente')$$, pg_temp.c('s3'), pg_temp.c('pa'))),
  'Crédito do cliente: informe CPF, CNPJ ou telefone de um cliente cadastrado [cliente_obrigatorio]',
  'CX-05 · crédito do cliente numa venda sem cliente pede um cliente cadastrado');
do $$ begin perform pg_temp.devolver(pg_temp.c('s3')::uuid, pg_temp.c('pa')::uuid, 1, 'credito_cliente', null, pg_temp.c('cli')::uuid); end $$;
select is((select credito_saldo from public.clientes where id = pg_temp.c('cli')::uuid), 80.00::numeric,
  'CX-05 · informando o cliente na devolução, o crédito vai para ele (saldo R$ 80,00)');

-- ───────── reembolso na forma original (PIX) não sai da gaveta ─────────
do $$
declare s4 uuid;
begin
  s4 := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 40)));
  insert into ctx values ('s4', s4), ('d4', pg_temp.devolver(s4, pg_temp.c('pa')::uuid, 1, 'forma', pg_temp.forma('PNZ', 'pix'))::text);
end $$;
select is((select reembolsado from public.devolucoes where id = pg_temp.c('d4')::uuid), 40.00::numeric,
  'CX-05 · reembolso em outra forma (PIX): R$ 40,00 reembolsados');
select is((public.resumo_caixa(pg_temp.c('cx')::uuid) ->> 'devolucoes_dinheiro')::numeric, 57.00::numeric,
  'CX-05 · devolução em PIX ou crédito não sai da gaveta: devoluções em dinheiro continuam R$ 57,00');

-- ───────── devolução parcial por quantidade ─────────
do $$
declare s5 uuid;
begin
  s5 := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 3)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 120)));
  insert into ctx values ('s5', s5);
  perform pg_temp.devolver(s5, pg_temp.c('pa')::uuid, 2, 'forma', pg_temp.forma('PNZ', 'pix'));
end $$;
select is((select disponivel from public.itens_para_troca(pg_temp.c('s5')::uuid)), 1,
  'CX-05 · 3 vendidos, 2 devolvidos: resta 1 disponível para devolver ou trocar');
select is(pg_temp.tenta(format($$select pg_temp.devolver(%L, %L, 2, 'dinheiro')$$, pg_temp.c('s5'), pg_temp.c('pa'))),
  'Quantidade maior que a disponível para devolução: Isqueiro Clipper Grande [quantidade_invalida]',
  'CX-05 · devolver 2 quando só resta 1 é recusado');
select is(pg_temp.tenta(format($$select pg_temp.devolver(%L, %L, 1, 'forma', pg_temp.forma('PNZ', 'pix'))$$, pg_temp.c('s5'), pg_temp.c('pa'))), 'ok',
  'CX-05 · devolver o último que resta é aceito');

-- ───────── P10: venda a prazo abate a parcela em aberto mais nova primeiro ─────────
-- R$ 100,00 em 3 parcelas (33,33 + 33,33 + 33,34), vencendo 02/01, 02/02 e 02/03 de 2027
do $$
declare s6 uuid;
begin
  s6 := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 1), jsonb_build_object('produto_id', pg_temp.c('pb')::uuid, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'prazo'), 'valor', 100)), pg_temp.c('cli_prazo')::uuid,
    jsonb_build_object('parcelas', 3, 'primeiro_vencimento', '2027-01-02'));
  insert into ctx values ('s6', s6);
end $$;
select is((select string_agg(valor::text, ' + ' order by parcela) from public.titulos where venda_id = pg_temp.c('s6')::uuid), '33.33 + 33.33 + 33.34',
  'CX-05 · venda a prazo de R$ 100,00 em 3x: parcelas 33,33 + 33,33 + 33,34');
select is((select string_agg(vencimento::text, ' ' order by parcela) from public.titulos where venda_id = pg_temp.c('s6')::uuid), '2027-01-02 2027-02-02 2027-03-02',
  'CX-05 · vencimentos 02/01, 02/02 e 02/03/2027');
do $$
begin
  insert into ctx values ('d6', pg_temp.devolver(pg_temp.c('s6')::uuid, pg_temp.c('pb')::uuid, 1, 'dinheiro')::text);
end $$;
select is((select abatido_prazo from public.devolucoes where id = pg_temp.c('d6')::uuid), 60.00::numeric,
  'CX-05 · P10: a devolução de R$ 60,00 abate R$ 60,00 das parcelas em aberto');
select is((select reembolsado from public.devolucoes where id = pg_temp.c('d6')::uuid), 0.00::numeric,
  'CX-05 · P10: venda a prazo não devolve dinheiro enquanto houver parcela em aberto');
select is((pg_temp.parcela(pg_temp.c('s6')::uuid, 3)).situacao || ' ' || (pg_temp.parcela(pg_temp.c('s6')::uuid, 3)).principal_aberto, 'quitado 0.00',
  'CX-05 · P10: a parcela mais nova (3/3, vence 02/03) é a primeira a ser abatida: quitada');
select is((pg_temp.parcela(pg_temp.c('s6')::uuid, 2)).principal_aberto, 6.67::numeric,
  'CX-05 · P10: o resto (R$ 26,66) abate a parcela 2/3: sobram R$ 6,67');
select is((pg_temp.parcela(pg_temp.c('s6')::uuid, 1)).principal_aberto, 33.33::numeric,
  'CX-05 · P10: a parcela mais antiga (1/3) não foi tocada');
select is((select string_agg(a.valor::text, ' + ' order by a.valor desc) from public.abatimentos a where a.devolucao_id = pg_temp.c('d6')::uuid), '33.34 + 26.66',
  'CX-05 · abatimentos registra cada parcela abatida (33,34 e 26,66), ligada à devolução');
select is((public.resumo_caixa(pg_temp.c('cx')::uuid) ->> 'prazo_liquido')::numeric, 40.00::numeric,
  'CX-05 · fechamento: PRAZO líquido = R$ 100,00 vendidos a prazo - R$ 60,00 abatidos = R$ 40,00');
select is((public.resumo_caixa(pg_temp.c('cx')::uuid) ->> 'devolucoes_dinheiro')::numeric, 57.00::numeric,
  'CX-05 · abater parcela não tira dinheiro da gaveta (devoluções em dinheiro seguem R$ 57,00)');

-- devolve o resto: sobra R$ 40,00 em aberto (6,67 + 33,33) e a devolução é de R$ 40,00: tudo abatido, nada em dinheiro
do $$ begin insert into ctx values ('d6b', pg_temp.devolver(pg_temp.c('s6')::uuid, pg_temp.c('pa')::uuid, 1, 'dinheiro')::text); end $$;
select is((select abatido_prazo || ' / ' || reembolsado from public.devolucoes where id = pg_temp.c('d6b')::uuid), '40.00 / 0.00',
  'CX-05 · P10: devolução do restante abate os R$ 40,00 que faltavam e não devolve dinheiro');
select is((select count(*)::int from public.titulos where venda_id = pg_temp.c('s6')::uuid and situacao = 'quitado'), 3,
  'CX-05 · P10: as 3 parcelas ficam quitadas depois das duas devoluções');

-- ───────── prazo + à vista: só o que passa do saldo em aberto volta pela forma escolhida ─────────
-- R$ 100,00: R$ 50,00 em PIX + R$ 50,00 a prazo em 2x (25 + 25); devolve R$ 60,00 → abate os R$ 50,00 e devolve R$ 10,00 em crédito
do $$
declare s7 uuid; cred0 numeric;
begin
  s7 := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 1), jsonb_build_object('produto_id', pg_temp.c('pb')::uuid, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 50), jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'prazo'), 'valor', 50)),
    pg_temp.c('cli_prazo')::uuid, jsonb_build_object('parcelas', 2, 'primeiro_vencimento', '2027-01-02'));
  insert into ctx values ('s7', s7), ('d7', pg_temp.devolver(s7, pg_temp.c('pb')::uuid, 1, 'credito_cliente')::text);
end $$;
select is((select abatido_prazo from public.devolucoes where id = pg_temp.c('d7')::uuid), 50.00::numeric,
  'CX-05 · P10: devolução de R$ 60,00 abate os R$ 50,00 a prazo');
select is((select reembolsado from public.devolucoes where id = pg_temp.c('d7')::uuid), 10.00::numeric,
  'CX-05 · P10: só os R$ 10,00 que passam do saldo em aberto voltam pela forma escolhida');
select is((select credito_saldo from public.clientes where id = pg_temp.c('cli_prazo')::uuid), 10.00::numeric,
  'CX-05 · P10: esses R$ 10,00 viram crédito do cliente da venda');

-- ───────── desfazer baixa não vale depois de uma devolução naquela parcela ─────────
set local app.agora = '2026-12-03 10:00:00-03';
do $$
declare s8 uuid; t2 uuid; b uuid;
begin
  s8 := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 1), jsonb_build_object('produto_id', pg_temp.c('pb')::uuid, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'prazo'), 'valor', 100)), pg_temp.c('cli_prazo')::uuid,
    jsonb_build_object('parcelas', 2, 'primeiro_vencimento', '2027-01-02'));
  select id into t2 from public.titulos where venda_id = s8 and parcela = 2;
  perform pg_temp.como('admin.teste');
  perform public.dar_baixa(array[t2], 10.00, jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 10)));
  select id into b from public.baixas where cliente_id = pg_temp.c('cli_prazo')::uuid and desfeita_em is null order by criado_em desc limit 1;
  insert into ctx values ('s8', s8), ('baixa8', b);
end $$;
set local app.agora = '2026-12-03 10:05:00-03';
do $$ begin perform pg_temp.devolver(pg_temp.c('s8')::uuid, pg_temp.c('pb')::uuid, 1, 'dinheiro'); end $$;
set local app.agora = '2026-12-03 10:10:00-03';
select pg_temp.como('admin.teste');
select is(pg_temp.tenta(format($$select public.desfazer_baixa(%L, 'Parcela errada')$$, pg_temp.c('baixa8'))),
  'A baixa não pode ser desfeita depois de uma devolução [depois_de_devolucao]',
  'CX-05 · baixa de uma parcela não pode ser desfeita depois de uma devolução');
select is((pg_temp.parcela(pg_temp.c('s8')::uuid, 2)).principal_aberto, 0.00::numeric,
  'CX-05 · a devolução abateu a parcela mais nova (2/2) por inteiro, inclusive o que a baixa deixou em aberto');

-- ───────── regras de Configurações: senha, prazo e volta ao estoque ─────────
set local app.agora = '2026-12-03 10:00:00-03';
select pg_temp.como('arthur');
do $$
declare s9 uuid; tok uuid; d uuid;
begin
  s9 := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 3)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 120)));
  insert into ctx values ('s9', s9);
  update public.configuracoes set devolucao_pede_senha = true where loja_id = pg_temp.c('pnz')::uuid;
end $$;
select is(pg_temp.tenta(format($$select pg_temp.devolver(%L, %L, 1, 'forma', pg_temp.forma('PNZ', 'pix'))$$, pg_temp.c('s9'), pg_temp.c('pa'))),
  'Esta função pede a senha do supervisor [senha_supervisor]',
  'CX-05 · "devolução pede senha" ligado: operador sem token é recusado');
do $$
declare tok uuid; d uuid;
begin
  perform pg_temp.como('arthur');
  tok := public.autorizar('venda.devolucao_autorizar', pg_temp.uid('bruno'), '111111', 'Devolução');
  d := pg_temp.devolver(pg_temp.c('s9')::uuid, pg_temp.c('pa')::uuid, 1, 'forma', pg_temp.forma('PNZ', 'pix'), null, tok);
  insert into ctx values ('d9', d);
  update public.configuracoes set devolucao_pede_senha = false where loja_id = pg_temp.c('pnz')::uuid;
end $$;
select is((select autorizador_id from public.devolucoes where id = pg_temp.c('d9')::uuid), pg_temp.uid('bruno'),
  'CX-05 · devolução com a senha do supervisor grava quem autorizou');

-- fora do prazo (venda de 25/11, 8 dias antes de 03/12)
set local app.agora = '2026-11-25 12:00:00-03';
do $$ begin
  insert into ctx values ('s_antiga', pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 40)))::text);
end $$;
set local app.agora = '2026-12-03 10:00:00-03';
select is(pg_temp.tenta(format($$select pg_temp.devolver(%L, %L, 1, 'forma', pg_temp.forma('PNZ', 'pix'))$$, pg_temp.c('s_antiga'), pg_temp.c('pa'))),
  'Esta função pede a senha do supervisor [senha_supervisor]',
  'CX-05 · devolução de venda de 8 dias atrás (prazo de 7) pede o supervisor');

-- volta ao estoque desligado
do $$
declare s10 uuid; antes int; d uuid;
begin
  update public.configuracoes set troca_volta_estoque = false where loja_id = pg_temp.c('pnz')::uuid;
  s10 := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 40)));
  antes := interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pa')::uuid, 'frente');
  d := pg_temp.devolver(s10, pg_temp.c('pa')::uuid, 1, 'forma', pg_temp.forma('PNZ', 'pix'));
  insert into ctx values ('d10', d), ('frente_pa_s10', antes::text);
  update public.configuracoes set troca_volta_estoque = true where loja_id = pg_temp.c('pnz')::uuid;
end $$;
select is(interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pa')::uuid, 'frente'), pg_temp.c('frente_pa_s10')::int,
  'CX-05 · "volta ao estoque" desligado: a Frente não recebe o produto devolvido');
select is((select volta_estoque from public.devolucao_itens where devolucao_id = pg_temp.c('d10')::uuid), false,
  'CX-05 · devolucao_itens marca que o item não voltou ao estoque');

-- ───────── caixa fechado não aceita devolução ─────────
do $$
begin
  perform pg_temp.como('arthur');
  perform public.fechar_caixa(pg_temp.c('cx')::uuid);
end $$;
select is(pg_temp.tenta(format($$select pg_temp.devolver(%L, %L, 1, 'dinheiro')$$, pg_temp.c('s5'), pg_temp.c('pa'))),
  'Caixa fechado [caixa_fechado]', 'CX-05 · com o caixa fechado a devolução não é registrada');

select * from finish();
