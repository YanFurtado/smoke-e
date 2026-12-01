-- VE-05 · finalizar_venda contra o banco real: o que a tela D07 assume (pagamento misto, troco, crédito, desconto, troca, NFC-e)
-- requer: public.finalizar_venda(uuid, jsonb, numeric, numeric, jsonb, uuid, uuid), public.registrar_troca(uuid, uuid, jsonb, text, uuid, uuid), public.nfce
--
-- Dados: BD-08 (PNZ, Terminal 01, arthur/bruno/admin.teste). Tudo o que o teste cria some no rollback.
select plan(38);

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

-- Preparação: senhas conhecidas, caixa novo, produtos com preço fixo, clientes
do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  t1 uuid := (select id from public.terminais where loja_id = pnz and numero = 1);
  pa uuid := (select id from public.produtos where descricao = 'Isqueiro Clipper Grande');
  pb uuid := (select id from public.produtos where descricao = 'Carvão de coco 1 kg');
  cx uuid; cli uuid; cli2 uuid;
begin
  assert pa is not null and pb is not null and t1 is not null, 'dados de teste (BD-08) ausentes: rode scripts/db/semear.sh';
  update public.usuarios set auth_id = gen_random_uuid(), senha_hash = extensions.crypt('111111', extensions.gen_salt('bf'))
   where login in ('arthur', 'bruno', 'admin.teste');
  update public.produtos set preco_venda = 18.00, preco_atacado = null where id = pa;
  update public.produtos set preco_venda = 22.00, preco_atacado = null where id = pb;
  update public.caixas set fechado_em = greatest(public.agora(), aberto_em) where terminal_id = t1 and fechado_em is null;
  perform pg_temp.como('arthur');
  cx := public.abrir_caixa(t1, '111111', 100);
  perform pg_temp.como('admin.teste');
  perform public.estoque_entrada(pnz, pa, 'frente', 200, 'ajuste_inventario');
  perform public.estoque_entrada(pnz, pb, 'frente', 200, 'ajuste_inventario');
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente QA VE-05', '87999990005', 0) returning id into cli;
  perform public.ajustar_credito_cliente(cli, 'adicionar', 40, 'QA VE-05');
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente QA VE-05 Troca', '87999990006', 0) returning id into cli2;
  insert into ctx values ('pnz', pnz), ('t1', t1), ('pa', pa), ('pb', pb), ('cx', cx), ('cli', cli), ('cli2', cli2);
end $$;

-- Abre uma venda de R$ 58,00 (2 × R$ 18,00 + 1 × R$ 22,00) sem finalizar
create function pg_temp.abrir58(p_chave text, p_tipo text default 'dav') returns uuid language plpgsql as $$
declare vid uuid;
begin
  perform pg_temp.como('arthur');
  vid := public.abrir_venda(pg_temp.c('t1')::uuid, p_tipo);
  perform public.lancar_item(vid, pg_temp.c('pa')::uuid, 2);
  perform public.lancar_item(vid, pg_temp.c('pb')::uuid, 1);
  insert into ctx values (p_chave, vid::text);
  return vid;
end $$;

-- ───────── pagamento misto com troco ─────────
do $$
declare v1 uuid := pg_temp.abrir58('v1');
begin
  insert into ctx values ('ultimo_dav', (select ultimo::text from public.numeracoes where loja_id = pg_temp.c('pnz')::uuid and tipo = 'dav' and serie = 0)),
    ('frente_pa', interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pa')::uuid, 'frente')::text);
  -- PIX R$ 30,00 + dinheiro R$ 40,00 = R$ 70,00 para R$ 58,00: troco R$ 12,00 (só o dinheiro dá troco)
  create temp table r1 as select * from public.finalizar_venda(v1, jsonb_build_array(
    jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 30),
    jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'dinheiro'), 'valor', 40)));
end $$;
select is((select total from r1), 58.00::numeric, 'VE-05 · pagamento misto: total da venda R$ 58,00');
select is((select troco from r1), 12.00::numeric, 'VE-05 · pagamento misto PIX 30,00 + dinheiro 40,00: troco R$ 12,00');
select is((select numero from r1), pg_temp.c('ultimo_dav')::bigint + 1, 'VE-05 · DAV recebe o próximo número da loja');
select is((select situacao from public.vendas where id = pg_temp.c('v1')::uuid), 'finalizada', 'VE-05 · DAV pago fica "finalizada"');
select is((select troco from public.vendas where id = pg_temp.c('v1')::uuid), 12.00::numeric, 'VE-05 · o troco fica gravado na venda');
select is((select count(*)::int from public.venda_pagamentos where venda_id = pg_temp.c('v1')::uuid and ativo), 2,
  'VE-05 · uma linha de pagamento por forma (PIX e dinheiro)');
select is((select sum(valor) from public.venda_pagamentos where venda_id = pg_temp.c('v1')::uuid), 70.00::numeric,
  'VE-05 · os pagamentos gravados somam o que o cliente entregou (R$ 70,00)');
select is(interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pa')::uuid, 'frente'), pg_temp.c('frente_pa')::int - 2,
  'VE-05 · finalizar baixa da Frente: 2 isqueiros a menos');
select is((public.resumo_caixa(pg_temp.c('cx')::uuid) ->> 'dinheiro_gaveta')::numeric, 128.00::numeric,
  'VE-05 · gaveta: fundo 100,00 + dinheiro 40,00 - troco 12,00 = R$ 128,00');
select is((select count(*)::int from public.reservas where venda_id = pg_temp.c('v1')::uuid), 0,
  'VE-05 · a reserva da venda some quando ela finaliza');

-- ───────── finalizar duas vezes: a segunda é recusada e não lança nada de novo ─────────
select is(pg_temp.tenta(format($$select * from public.finalizar_venda(%L, %L::jsonb)$$, pg_temp.c('v1'),
  jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 58)))),
  'Esta venda já foi finalizada ou cancelada [venda_nao_aberta]',
  'VE-05 · finalizar_venda duas vezes: a segunda é recusada');
select is((select count(*)::int from public.venda_pagamentos where venda_id = pg_temp.c('v1')::uuid), 2,
  'VE-05 · a segunda chamada não lançou pagamento de novo');
select is((select ultimo from public.numeracoes where loja_id = pg_temp.c('pnz')::uuid and tipo = 'dav' and serie = 0), pg_temp.c('ultimo_dav')::bigint + 1,
  'VE-05 · a segunda chamada não gastou número de DAV');
select is(interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pa')::uuid, 'frente'), pg_temp.c('frente_pa')::int - 2,
  'VE-05 · a segunda chamada não baixou o estoque de novo');

-- ───────── forma sem troco acima do restante ─────────
do $$ begin perform pg_temp.abrir58('v2'); end $$;
select is(pg_temp.tenta(format($$select * from public.finalizar_venda(%L, %L::jsonb)$$, pg_temp.c('v2'),
  jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 60)))),
  'PIX não aceita troco: o valor não pode passar do restante [valor_acima_restante]',
  'VE-05 · PIX de R$ 60,00 para R$ 58,00 (forma sem troco acima do restante) é recusado');
select is(pg_temp.tenta(format($$select * from public.finalizar_venda(%L, %L::jsonb)$$, pg_temp.c('v2'),
  jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'debito'), 'valor', 58.01)))),
  'Débito não aceita troco: o valor não pode passar do restante [valor_acima_restante]',
  'VE-05 · débito com 1 centavo a mais também é recusado');
select is((select situacao from public.vendas where id = pg_temp.c('v2')::uuid), 'aberta',
  'VE-05 · depois das recusas a venda continua aberta, pronta para outra forma');
select is(pg_temp.tenta(format($$select * from public.finalizar_venda(%L, %L::jsonb)$$, pg_temp.c('v2'),
  jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 50)))),
  'Falta pagar R$ 8,00 [pagamento_incompleto]',
  'VE-05 · pagar menos que o total: "Falta pagar R$ 8,00" (vírgula, como na tela)');

-- ───────── crédito do cliente: sem cliente, acima do saldo e dentro do saldo ─────────
select is(pg_temp.tenta(format($$select * from public.finalizar_venda(%L, %L::jsonb)$$, pg_temp.c('v2'),
  jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'credito_cliente'), 'valor', 20),
                    jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 38)))),
  'Crédito do cliente exige o cliente identificado (F1) [cliente_obrigatorio]',
  'VE-05 · crédito do cliente sem cliente identificado é recusado');
do $$ begin perform public.definir_cliente_venda(pg_temp.c('v2')::uuid, pg_temp.c('cli')::uuid); end $$;
select is(pg_temp.tenta(format($$select * from public.finalizar_venda(%L, %L::jsonb)$$, pg_temp.c('v2'),
  jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'credito_cliente'), 'valor', 50),
                    jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 8)))),
  'O valor passa do saldo do cliente (R$ 40,00) [credito_insuficiente]',
  'VE-05 · crédito do cliente de R$ 50,00 com saldo de R$ 40,00 é recusado (valor com vírgula)');
select is((select credito_saldo from public.clientes where id = pg_temp.c('cli')::uuid), 40.00::numeric,
  'VE-05 · a recusa não mexeu no saldo de crédito do cliente');
-- F1 também tira o cliente da venda aberta (comentário da RPC: "põe ou tira (null)")
select is(pg_temp.tenta(format($$select public.definir_cliente_venda(%L, null)$$, pg_temp.c('v2'))), 'ok',
  'VE-05 · definir_cliente_venda com null tira o cliente da venda aberta');
do $$ begin
  perform public.definir_cliente_venda(pg_temp.c('v2')::uuid, pg_temp.c('cli')::uuid);
  perform public.finalizar_venda(pg_temp.c('v2')::uuid, jsonb_build_array(
    jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'credito_cliente'), 'valor', 30),
    jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 28)));
end $$;
select is((select credito_saldo from public.clientes where id = pg_temp.c('cli')::uuid), 10.00::numeric,
  'VE-05 · crédito de R$ 30,00 usado: saldo do cliente cai de R$ 40,00 para R$ 10,00');

-- ───────── desconto: limite de 5% sem senha, acima só com token, token de uso único ─────────
-- R$ 40,00 (1 × 18 + 1 × 22) com R$ 2,00 de desconto = exatamente 5%: passa sem senha
do $$
declare v uuid;
begin
  perform pg_temp.como('arthur');
  v := public.abrir_venda(pg_temp.c('t1')::uuid, 'dav');
  perform public.lancar_item(v, pg_temp.c('pa')::uuid, 1);
  perform public.lancar_item(v, pg_temp.c('pb')::uuid, 1);
  insert into ctx values ('v3', v);
end $$;
select is(pg_temp.tenta(format($$select * from public.finalizar_venda(%L, %L::jsonb, 2.00)$$, pg_temp.c('v3'),
  jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 38)))),
  'ok',
  'VE-05 · desconto de exatamente 5% (R$ 2,00 em R$ 40,00) passa sem senha');

-- R$ 58,00 com R$ 3,00 de desconto = 5,17%: acima do limite
do $$ begin perform pg_temp.abrir58('v4'); end $$;
select is(pg_temp.tenta(format($$select * from public.finalizar_venda(%L, %L::jsonb, 3.00)$$, pg_temp.c('v4'),
  jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 55)))),
  'Esta função pede a senha do supervisor [senha_supervisor]',
  'VE-05 · desconto de 5,17% sem token: "Esta função pede a senha do supervisor"');
select is((select situacao from public.vendas where id = pg_temp.c('v4')::uuid), 'aberta',
  'VE-05 · desconto recusado não finaliza a venda');

do $$
declare tok uuid;
begin
  perform pg_temp.como('arthur');
  tok := public.autorizar('venda.desconto_acima_limite', pg_temp.uid('bruno'), '111111', 'Cliente fiel');
  insert into ctx values ('tok_desc', tok);
  create temp table r4 as select * from public.finalizar_venda(pg_temp.c('v4')::uuid, jsonb_build_array(
    jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 55)), 3.00, 0, null, tok);
end $$;
select is((select total from r4), 55.00::numeric, 'VE-05 · desconto de R$ 3,00 com token do supervisor: total R$ 55,00');
select is((select desconto_valor from public.vendas where id = pg_temp.c('v4')::uuid), 3.00::numeric,
  'VE-05 · o desconto fica gravado na venda');
select is((select count(*)::int from public.autorizacoes a where a.acao = 'venda.desconto_acima_limite' and a.registro_id = pg_temp.c('v4')::uuid
           and a.autorizador_id = pg_temp.uid('bruno') and a.token_id = pg_temp.c('tok_desc')::uuid), 1,
  'VE-05 · autorizacoes registra o desconto acima do limite com o supervisor que liberou');

do $$ begin perform pg_temp.abrir58('v5'); end $$;
select is(pg_temp.tenta(format($$select * from public.finalizar_venda(%L, %L::jsonb, 3.00, 0, null, %L)$$, pg_temp.c('v5'),
  jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 55)), pg_temp.c('tok_desc'))),
  'Esta autorização já foi usada. Peça a senha de novo [token_usado]',
  'VE-05 · o mesmo token de desconto reaproveitado em outra venda é recusado');

-- ───────── sobra de troca: sem cliente é recusada; com cliente vira crédito ─────────
-- venda de origem (sem cliente): 1 × carvão R$ 22,00; a troca devolve o carvão; a venda nova leva só 1 isqueiro de R$ 18,00 (sobra R$ 4,00)
do $$
declare vo uuid; item uuid; vd uuid;
begin
  vo := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pb')::uuid, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 22)));
  select id into item from public.venda_itens where venda_id = vo;
  perform pg_temp.como('arthur');
  vd := public.abrir_venda(pg_temp.c('t1')::uuid, 'dav');
  perform public.lancar_item(vd, pg_temp.c('pa')::uuid, 1);
  perform public.registrar_troca(vo, vd, jsonb_build_array(jsonb_build_object('venda_item_id', item, 'quantidade', 1)));
  insert into ctx values ('vo', vo), ('vd', vd);
end $$;
select is((select credito_troca from public.vendas where id = pg_temp.c('vd')::uuid), 22.00::numeric,
  'VE-05 · troca de R$ 22,00 vira crédito de troca na venda aberta');
select is(pg_temp.tenta(format($$select * from public.finalizar_venda(%L, '[]'::jsonb)$$, pg_temp.c('vd'))),
  'A sobra da troca vira crédito: identifique o cliente (F1) [cliente_obrigatorio]',
  'VE-05 · sobra de troca (R$ 4,00) sem cliente identificado é recusada');
do $$
begin
  perform public.definir_cliente_venda(pg_temp.c('vd')::uuid, pg_temp.c('cli2')::uuid);
  create temp table r6 as select * from public.finalizar_venda(pg_temp.c('vd')::uuid, '[]'::jsonb);
end $$;
select is((select sobra_credito from r6), 4.00::numeric, 'VE-05 · com cliente identificado a sobra de R$ 4,00 volta como sobra_credito');
select is((select credito_saldo from public.clientes where id = pg_temp.c('cli2')::uuid), 4.00::numeric,
  'VE-05 · a sobra de R$ 4,00 vira crédito do cliente');
select is((select situacao from public.trocas where venda_destino_id = pg_temp.c('vd')::uuid), 'usada',
  'VE-05 · a troca fica "usada" depois de aplicada na venda');

-- ───────── NFC-e fica aguardando autorização ─────────
do $$
declare vn uuid := pg_temp.abrir58('vn', 'nfce');
begin
  create temp table rn as select * from public.finalizar_venda(vn, jsonb_build_array(
    jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 58)));
end $$;
select is((select situacao from public.vendas where id = pg_temp.c('vn')::uuid), 'aguardando_autorizacao',
  'VE-05 · NFC-e finalizada fica "aguardando_autorizacao" até a SEFAZ autorizar');
select is((select serie from rn), (select serie_nfce from public.terminais where id = pg_temp.c('t1')::uuid),
  'VE-05 · NFC-e sai na série do terminal');
select is((select count(*)::int from public.nfce n where n.venda_id = pg_temp.c('vn')::uuid and n.situacao = 'pendente' and n.valor_total = 58.00
           and n.numero = (select numero from rn)), 1,
  'VE-05 · cria a NFC-e "pendente" com o mesmo número e o valor total da venda');

select * from finish();
