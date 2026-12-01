-- ECO-01 · pedido do site: loja_criar_pedido (3 por 2, Pix sobre subtotal - promoção, taxa de entrega, uuid_local, sem boleto, 18+, reserva da Frente)
-- requer: public.loja_criar_pedido(text, jsonb), public.pedidos_site, public.atualizar_pedido(uuid, text, uuid, text), public.loja_config
--
-- Dados: BD-08 (loja PNZ, sedas Zomo "3 por 2", Isqueiro Clipper e Bolador). O pedido é público (anon): nenhum login é preciso para criar.
-- Preços e estoque dos produtos do teste são fixados dentro da transação. Relógio: app.agora em 03/12/2026 10:00; a maioridade é testada às 22:00 e 00:00.
select plan(61);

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

-- Preparação: z1 (R$ 10,00) e z2 (R$ 20,00) com "3 por 2"; pn (R$ 18,00) sem promoção; pl (R$ 15,00, só 5 na Frente) para o estoque
create function pg_temp.carrinho(p_produto text, p_qtd int) returns jsonb language sql stable as $$
  select jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c(p_produto)::uuid, 'quantidade', p_qtd))
$$;
-- pedir(itens, forma, extra, loja): cliente maior de idade, retirada na loja; o terceiro argumento sobrescreve chaves do pedido
create function pg_temp.pedir(p_itens jsonb, p_forma text default 'debito', p_extra jsonb default '{}', p_loja text default 'PNZ') returns jsonb language plpgsql as $$
declare r record;
begin
  select * into r from public.loja_criar_pedido(p_loja, jsonb_build_object(
    'itens', p_itens,
    'cliente', jsonb_build_object('nome', 'Maria Souza', 'whatsapp', '87999990001', 'nascimento', '1990-05-10'),
    'entrega', jsonb_build_object('tipo', 'retirada', 'horario', 'O quanto antes'),
    'pagamento', jsonb_build_object('forma', p_forma, 'parcelas', 1)) || p_extra);
  return to_jsonb(r);
end $$;
create function pg_temp.reservado(p_produto text) returns integer language sql stable as $$
  select interno.reservado(pg_temp.c('pnz')::uuid, pg_temp.c(p_produto)::uuid)
$$;
do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  t1 uuid := (select id from public.terminais where loja_id = pnz and numero = 1);
  z1 uuid := (select id from public.produtos where descricao = 'Seda Zomo King Size Brown');
  z2 uuid := (select id from public.produtos where descricao = 'Seda Zomo King Size Rosa');
  pn uuid := (select id from public.produtos where descricao = 'Isqueiro Clipper Grande');
  pl uuid := (select id from public.produtos where descricao = 'Bolador King Size 110 mm');
  cx uuid;
begin
  assert z1 is not null and z2 is not null and pn is not null and pl is not null and t1 is not null, 'dados de teste (BD-08) ausentes: rode scripts/db/semear.sh';
  update public.usuarios set auth_id = gen_random_uuid(), senha_hash = extensions.crypt('111111', extensions.gen_salt('bf'))
   where login in ('arthur', 'admin.teste');
  update public.produtos set preco_venda = 10.00, preco_atacado = null, site_promocao = true, visivel_site = true, ativo = true where id = z1;
  update public.produtos set preco_venda = 20.00, preco_atacado = null, site_promocao = true, visivel_site = true, ativo = true where id = z2;
  update public.produtos set preco_venda = 18.00, preco_atacado = null, site_promocao = false, visivel_site = true, ativo = true where id = pn;
  update public.produtos set preco_venda = 15.00, preco_atacado = null, site_promocao = false, visivel_site = true, ativo = true where id = pl;
  delete from public.reservas where loja_id = pnz and produto_id in (z1, z2, pn, pl);
  update public.estoque_saldos set quantidade = 500 where loja_id = pnz and local = 'frente' and produto_id in (z1, z2, pn);
  update public.estoque_saldos set quantidade = 5 where loja_id = pnz and local = 'frente' and produto_id = pl;
  update public.loja_config set promo_3por2 = true, desconto_pix_pct = 5.00 where loja_id = pnz;
  update public.caixas set fechado_em = greatest(public.agora(), aberto_em) where terminal_id = t1 and fechado_em is null;
  perform pg_temp.como('arthur');
  cx := public.abrir_caixa(t1, '111111', 100);
  insert into ctx values ('pnz', pnz), ('t1', t1), ('z1', z1), ('z2', z2), ('pn', pn), ('pl', pl), ('cx', cx);
end $$;

-- ───────── 3 por 2: a cada 3 unidades em promoção, a de menor valor sai de graça ─────────
create temp table p (k text primary key, j jsonb);
do $$
begin
  insert into p values
    ('t3x1', pg_temp.pedir(pg_temp.carrinho('z1', 3))),
    ('t3x1pix', pg_temp.pedir(pg_temp.carrinho('z1', 3), 'pix')),
    ('t6x1', pg_temp.pedir(pg_temp.carrinho('z1', 6))),
    ('t_misto', pg_temp.pedir(pg_temp.carrinho('z1', 2) || pg_temp.carrinho('z2', 1))),
    ('t_sem_promo', pg_temp.pedir(pg_temp.carrinho('z1', 2) || pg_temp.carrinho('pn', 1))),
    ('t2x2', pg_temp.pedir(pg_temp.carrinho('z2', 2)));
end $$;
select is((select j ->> 'subtotal' from p where k = 't3x1')::numeric, 30.00::numeric, 'ECO-01 · 3 sedas de R$ 10,00: subtotal R$ 30,00');
select is((select j ->> 'desconto_promocao' from p where k = 't3x1')::numeric, 10.00::numeric, 'ECO-01 · 3 por 2: a terceira unidade sai de graça (R$ 10,00 de desconto)');
select is((select j ->> 'total' from p where k = 't3x1')::numeric, 20.00::numeric, 'ECO-01 · 3 por 2 no débito: total R$ 20,00');
select is((select j ->> 'desconto_promocao' from p where k = 't6x1')::numeric, 20.00::numeric, 'ECO-01 · 3 por 2: 6 unidades levam 2 de graça (R$ 20,00)');
select is((select j ->> 'desconto_promocao' from p where k = 't_misto')::numeric, 10.00::numeric,
  'ECO-01 · 3 por 2 misto (2 × R$ 10,00 + 1 × R$ 20,00): sai de graça a de menor valor (R$ 10,00)');
select is((select j ->> 'subtotal' from p where k = 't_misto')::numeric, 40.00::numeric, 'ECO-01 · 3 por 2 misto: subtotal R$ 40,00');
select is((select j ->> 'desconto_promocao' from p where k = 't_sem_promo')::numeric, 0.00::numeric,
  'ECO-01 · produto fora da promoção não conta para o 3 por 2 (2 promoção + 1 comum = nenhum de graça)');
select is((select j ->> 'desconto_promocao' from p where k = 't2x2')::numeric, 0.00::numeric, 'ECO-01 · 2 unidades não completam o 3 por 2');

-- ───────── Pix: 5% sobre (subtotal - promoção), nunca sobre o subtotal ─────────
select is((select j ->> 'desconto_pix' from p where k = 't3x1pix')::numeric, 1.00::numeric, 'ECO-01 · Pix: 5% de (R$ 30,00 - R$ 10,00 de promoção) = R$ 1,00, e não 5% de R$ 30,00 = R$ 1,50');
select is((select j ->> 'total' from p where k = 't3x1pix')::numeric, 19.00::numeric, 'ECO-01 · Pix: total R$ 30,00 - R$ 10,00 - R$ 1,00 = R$ 19,00');
select is((select j ->> 'desconto_pix' from p where k = 't3x1')::numeric, 0.00::numeric, 'ECO-01 · débito não ganha desconto de Pix');
-- a mensagem que a loja recebe no WhatsApp também é feita pelo servidor: vírgula nos centavos e ponto no milhar, como a tela
do $$ begin insert into p values ('t_grande', pg_temp.pedir(pg_temp.carrinho('z2', 100))); end $$;
select is((select j ->> 'mensagem_whatsapp' from p where k = 't3x1pix') like '%*Total: R$ 19,00*%', true,
  'ECO-01 · mensagem do WhatsApp da loja: total com vírgula nos centavos (R$ 19,00)');
select is((select j ->> 'mensagem_whatsapp' from p where k = 't_grande') like '%*Total: R$ 1.340,00*%', true,
  'ECO-01 · mensagem do WhatsApp da loja: R$ 1.340,00 com ponto no milhar e vírgula nos centavos');
select is((select j ->> 'total' from p where k = 't_misto')::numeric, 30.00::numeric, 'ECO-01 · 3 por 2 misto no débito: total R$ 30,00');

-- o 3 por 2 desligado nas configurações da loja
do $$
begin
  update public.loja_config set promo_3por2 = false where loja_id = pg_temp.c('pnz')::uuid;
  insert into p values ('t_sem_3por2', pg_temp.pedir(pg_temp.carrinho('z1', 3)));
  update public.loja_config set promo_3por2 = true where loja_id = pg_temp.c('pnz')::uuid;
end $$;
select is((select j ->> 'desconto_promocao' from p where k = 't_sem_3por2')::numeric, 0.00::numeric, 'ECO-01 · com "3 por 2" desligado na loja, ninguém ganha a unidade de graça');

-- ───────── taxa de entrega por bairro ─────────
do $$
begin
  insert into p values
    ('t_entrega', pg_temp.pedir(pg_temp.carrinho('z1', 3), 'pix',
       jsonb_build_object('entrega', jsonb_build_object('tipo', 'entrega', 'bairro', 'Centro', 'rua', 'Rua das Flores', 'numero', '120')))),
    ('t_entrega_dep', pg_temp.pedir(pg_temp.carrinho('z1', 3), 'debito',
       jsonb_build_object('entrega', jsonb_build_object('tipo', 'entrega', 'bairro', 'Dom Avelar', 'rua', 'Rua das Flores', 'numero', '120'))));
end $$;
select is((select j ->> 'taxa_entrega' from p where k = 't_entrega')::numeric, 5.00::numeric, 'ECO-01 · entrega no Centro: taxa R$ 5,00');
select is((select j ->> 'total' from p where k = 't_entrega')::numeric, 24.00::numeric,
  'ECO-01 · entrega com Pix: R$ 30,00 - R$ 10,00 - R$ 1,00 + R$ 5,00 de taxa = R$ 24,00 (taxa fora do desconto do Pix)');
select is((select j ->> 'taxa_entrega' from p where k = 't_entrega_dep')::numeric, 9.00::numeric, 'ECO-01 · entrega em Dom Avelar: taxa R$ 9,00');
select is((select total from public.vendas where id = (select venda_id from public.pedidos_site where id = (select (j ->> 'pedido_id')::uuid from p where k = 't_entrega'))), 24.00::numeric,
  'ECO-01 · a venda aberta do pedido tem o mesmo total do pedido (R$ 24,00)');
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'pix', %L::jsonb)$$, pg_temp.carrinho('z1', 1),
  jsonb_build_object('entrega', jsonb_build_object('tipo', 'entrega', 'bairro', 'Lugar Nenhum', 'rua', 'R', 'numero', '1')))),
  'Escolha o bairro. [bairro_invalido]', 'ECO-01 · entrega em bairro que a loja não atende é recusada');
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'pix', %L::jsonb)$$, pg_temp.carrinho('z1', 1),
  jsonb_build_object('entrega', jsonb_build_object('tipo', 'entrega', 'bairro', 'Centro', 'numero', '1')))),
  'Digite a rua. [rua_obrigatoria]', 'ECO-01 · entrega sem rua é recusada');
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'pix', %L::jsonb, 'LEM')$$, pg_temp.carrinho('z1', 1),
  jsonb_build_object('entrega', jsonb_build_object('tipo', 'entrega', 'bairro', 'Centro', 'rua', 'R', 'numero', '1')))),
  'Escolha o bairro. [bairro_invalido]', 'ECO-01 · a LEM não tem bairros de entrega cadastrados: só retirada');

-- ───────── sem boleto (P7) e formas aceitas ─────────
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'boleto')$$, pg_temp.carrinho('z1', 1))),
  'Boleto não é aceito. Pague por Pix ou cartão. [forma_invalida]', 'ECO-01 · P7: boleto é recusado no servidor');
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'cheque')$$, pg_temp.carrinho('z1', 1))),
  'Escolha a forma de pagamento. [forma_invalida]', 'ECO-01 · forma desconhecida é recusada');
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'carteira')$$, pg_temp.carrinho('z1', 1))), 'ok', 'ECO-01 · carteira digital é aceita');
select is((select count(*)::int from public.pedidos_site where forma_pagamento = 'boleto'), 0, 'ECO-01 · nenhum pedido com boleto existe no banco');
select is((select count(*)::int from pg_constraint where conrelid = 'public.pedidos_site'::regclass and contype = 'c'
           and pg_get_constraintdef(oid) like '%forma_pagamento%' and pg_get_constraintdef(oid) not like '%boleto%'), 1,
  'ECO-01 · a tabela pedidos_site também não deixa gravar boleto (check da forma de pagamento)');

-- ───────── parcelas no crédito: até 3x a partir de R$ 60, parcela mínima de R$ 30 ─────────
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'credito', '{"pagamento": {"forma": "credito", "parcelas": 3}}'::jsonb)$$, pg_temp.carrinho('z2', 4))),
  'Até 3x sem juros a partir de R$ 60 (parcela mínima de R$ 30). [parcelas_invalidas]',
  'ECO-01 · 4 × R$ 20,00 com 3 por 2 = R$ 60,00: só dá para 2x (parcela mínima de R$ 30), 3x é recusado');
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'credito', '{"pagamento": {"forma": "credito", "parcelas": 2}}'::jsonb)$$, pg_temp.carrinho('z2', 4))), 'ok',
  'ECO-01 · os mesmos R$ 60,00 em 2x são aceitos');
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'credito', '{"pagamento": {"forma": "credito", "parcelas": 3}}'::jsonb)$$, pg_temp.carrinho('z2', 7))), 'ok',
  'ECO-01 · 7 × R$ 20,00 com 3 por 2 = R$ 100,00 em 3x são aceitos');
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'credito', '{"pagamento": {"forma": "credito", "parcelas": 2}}'::jsonb)$$, pg_temp.carrinho('z2', 3))),
  'Até 3x sem juros a partir de R$ 60 (parcela mínima de R$ 30). [parcelas_invalidas]', 'ECO-01 · abaixo de R$ 60,00 (3 × R$ 20,00 com promoção = R$ 40,00) só à vista');

-- ───────── dinheiro com troco ─────────
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'dinheiro', '{"pagamento": {"forma": "dinheiro", "troco_para": "10"}}'::jsonb)$$, pg_temp.carrinho('z1', 3))),
  'O troco precisa ser para um valor igual ou maior que o total do pedido (R$ 20,00). [troco_insuficiente]',
  'ECO-01 · troco para R$ 10,00 num pedido de R$ 20,00 é recusado (valor com vírgula, como na tela)');
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'dinheiro', '{"pagamento": {"forma": "dinheiro", "troco_para": "abc"}}'::jsonb)$$, pg_temp.carrinho('z1', 3))),
  'Digite só o valor do troco, ex.: 100. [troco_invalido]', 'ECO-01 · troco que não é número é recusado');
do $$
begin
  insert into p values ('t_troco', pg_temp.pedir(pg_temp.carrinho('z1', 3), 'dinheiro', '{"pagamento": {"forma": "dinheiro", "troco_para": "50,50"}}'::jsonb));
end $$;
select is((select troco_para from public.pedidos_site where id = (select (j ->> 'pedido_id')::uuid from p where k = 't_troco')), 50.50::numeric,
  'ECO-01 · troco para "50,50" (vírgula) é aceito como R$ 50,50');

-- ───────── 18 anos ─────────
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'pix', %L::jsonb)$$, pg_temp.carrinho('z1', 1),
  jsonb_build_object('cliente', jsonb_build_object('nome', 'Maria Souza', 'whatsapp', '87999990001', 'nascimento', '2008-12-04')))),
  'A compra é permitida apenas para maiores de 18 anos. [menor_de_idade]', 'ECO-01 · 18+: nascido em 04/12/2008 só faz 18 anos amanhã (03/12/2026): recusado');
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'pix', %L::jsonb)$$, pg_temp.carrinho('z1', 1),
  jsonb_build_object('cliente', jsonb_build_object('nome', 'Maria Souza', 'whatsapp', '87999990001', 'nascimento', '2008-12-03')))), 'ok',
  'ECO-01 · 18+: nascido em 03/12/2008 faz 18 anos hoje: aceito');
set local app.agora = '2026-12-03 22:00:00-03';
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'pix', %L::jsonb)$$, pg_temp.carrinho('z1', 1),
  jsonb_build_object('cliente', jsonb_build_object('nome', 'Maria Souza', 'whatsapp', '87999990001', 'nascimento', '2008-12-04')))),
  'A compra é permitida apenas para maiores de 18 anos. [menor_de_idade]',
  'ECO-01 · 18+ às 22:00 de 03/12 em Recife (já 04/12 em UTC): quem faz 18 anos em 04/12 ainda é menor');
set local app.agora = '2026-12-04 00:00:00-03';
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'pix', %L::jsonb)$$, pg_temp.carrinho('z1', 1),
  jsonb_build_object('cliente', jsonb_build_object('nome', 'Maria Souza', 'whatsapp', '87999990001', 'nascimento', '2008-12-04')))), 'ok',
  'ECO-01 · 18+ à meia-noite de 04/12: o mesmo cliente já é maior de idade');
set local app.agora = '2026-12-03 10:00:00-03';
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'pix', %L::jsonb)$$, pg_temp.carrinho('z1', 1),
  jsonb_build_object('cliente', jsonb_build_object('nome', 'Maria Souza', 'whatsapp', '87999990001', 'nascimento', 'abc')))),
  'Use o formato dd/mm/aaaa. [nascimento_invalido]', 'ECO-01 · nascimento que não é data é recusado');
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'pix', %L::jsonb)$$, pg_temp.carrinho('z1', 1),
  jsonb_build_object('cliente', jsonb_build_object('nome', 'Maria', 'whatsapp', '87999990001', 'nascimento', '1990-05-10')))),
  'Digite nome e sobrenome. [nome_invalido]', 'ECO-01 · nome sem sobrenome é recusado');
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'pix', %L::jsonb)$$, pg_temp.carrinho('z1', 1),
  jsonb_build_object('cliente', jsonb_build_object('nome', 'Maria Souza', 'whatsapp', '8799', 'nascimento', '1990-05-10')))),
  'Digite o WhatsApp com DDD. [whatsapp_invalido]', 'ECO-01 · WhatsApp curto demais é recusado');
select is(pg_temp.tenta($$select pg_temp.pedir('[]'::jsonb, 'pix')$$), 'O carrinho está vazio. [carrinho_vazio]', 'ECO-01 · carrinho vazio é recusado');

-- ───────── P6: o pedido entra como venda aberta e reserva a Frente (sem baixar) ─────────
do $$
begin
  insert into p values ('pedido_a', pg_temp.pedir(pg_temp.carrinho('pl', 3), 'pix'));
end $$;
select is((select situacao || ' ' || origem || ' ' || tipo from public.vendas where id = (select venda_id from public.pedidos_site where id = (select (j ->> 'pedido_id')::uuid from p where k = 'pedido_a'))),
  'aberta site dav', 'ECO-01 · P6: o pedido do site entra como venda aberta (origem "site")');
select is(pg_temp.reservado('pl'), 3, 'ECO-01 · P6: reserva 3 unidades da Frente');
select is(interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pl')::uuid, 'frente'), 5, 'ECO-01 · P6: reservar não baixa o saldo da Frente (continua 5)');
select is(pg_temp.tenta(format($$select pg_temp.pedir(%L::jsonb, 'pix')$$, pg_temp.carrinho('pl', 3))),
  'Só temos 2 de Bolador King Size 110 mm nesta loja. [sem_estoque]', 'ECO-01 · P6: 5 na Frente - 3 reservados = 2 livres; pedir mais 3 é recusado');
select pg_temp.como('arthur');
select is(right(pg_temp.tenta(format($$select public.lancar_item(public.abrir_venda(%L, 'dav'), %L, 3)$$, pg_temp.c('t1'), pg_temp.c('pl'))), 21), ' [sem_estoque_frente]',
  'ECO-01 · P6: o caixa também respeita a reserva do site (não lança 3 quando só 2 estão livres)');

-- concluir o pedido baixa a Frente pelo mesmo movimento da venda do PDV; cancelar só libera a reserva
select pg_temp.como('admin.teste');
do $$
declare pid uuid := (select (j ->> 'pedido_id')::uuid from p where k = 'pedido_a');
begin
  insert into ctx values ('dav_antes', (select ultimo::text from public.numeracoes where loja_id = pg_temp.c('pnz')::uuid and tipo = 'dav' and serie = 0));
  perform public.atualizar_pedido(pid, 'confirmado');
  perform public.atualizar_pedido(pid, 'separado');
  perform public.atualizar_pedido(pid, 'pronto');
  perform public.atualizar_pedido(pid, 'concluido');
end $$;
select is(interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pl')::uuid, 'frente'), 2, 'ECO-01 · pedido concluído baixa a Frente: 5 - 3 = 2');
select is(pg_temp.reservado('pl'), 0, 'ECO-01 · pedido concluído: a reserva some');
select is((select count(*)::int from public.estoque_movimentos where tipo = 'venda' and local = 'frente' and quantidade = -3
           and origem_id = (select venda_id from public.pedidos_site where id = (select (j ->> 'pedido_id')::uuid from p where k = 'pedido_a'))), 1,
  'ECO-01 · o movimento de estoque é o mesmo tipo "venda" do PDV (-3 na Frente)');
select is((select numero from public.vendas where id = (select venda_id from public.pedidos_site where id = (select (j ->> 'pedido_id')::uuid from p where k = 'pedido_a'))),
  pg_temp.c('dav_antes')::bigint + 1, 'ECO-01 · o pedido concluído recebe o próximo número de DAV da loja');
do $$
begin
  insert into p values ('pedido_b', pg_temp.pedir(pg_temp.carrinho('pl', 2), 'pix'));
end $$;
select is(pg_temp.reservado('pl'), 2, 'ECO-01 · novo pedido de 2 reserva 2');
do $$ begin perform public.atualizar_pedido((select (j ->> 'pedido_id')::uuid from p where k = 'pedido_b'), 'cancelado', null, 'Cliente desistiu'); end $$;
select is(pg_temp.reservado('pl') || ' ' || interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pl')::uuid, 'frente'), '0 2',
  'ECO-01 · pedido cancelado libera a reserva e não mexe no saldo (Frente continua 2)');

-- ───────── mesmo uuid_local não duplica ─────────
do $$
declare u uuid := gen_random_uuid(); a jsonb; b jsonb;
begin
  insert into ctx values ('uuid_ped', u::text), ('num_ped_antes', (select ultimo::text from public.numeracoes where loja_id = pg_temp.c('pnz')::uuid and tipo = 'pedido_site')),
    ('res_antes', pg_temp.reservado('z1')::text);
  a := pg_temp.pedir(pg_temp.carrinho('z1', 4), 'pix', jsonb_build_object('uuid_local', u));
  b := pg_temp.pedir(pg_temp.carrinho('z1', 4), 'pix', jsonb_build_object('uuid_local', u));
  insert into p values ('uuid_a', a), ('uuid_b', b);
end $$;
select is((select j ->> 'pedido_id' from p where k = 'uuid_a'), (select j ->> 'pedido_id' from p where k = 'uuid_b'), 'ECO-01 · o mesmo uuid_local devolve o mesmo pedido');
select is((select j ->> 'codigo' from p where k = 'uuid_a'), (select j ->> 'codigo' from p where k = 'uuid_b'), 'ECO-01 · o mesmo uuid_local devolve o mesmo código de pedido');
select is((select count(*)::int from public.pedidos_site where uuid_local = pg_temp.c('uuid_ped')::uuid), 1, 'ECO-01 · o mesmo uuid_local grava um pedido só');
select is(pg_temp.reservado('z1') - pg_temp.c('res_antes')::int, 4, 'ECO-01 · o mesmo uuid_local reserva uma vez só (4, e não 8)');
select is((select ultimo from public.numeracoes where loja_id = pg_temp.c('pnz')::uuid and tipo = 'pedido_site'), pg_temp.c('num_ped_antes')::bigint + 1,
  'ECO-01 · o mesmo uuid_local gasta um número de pedido só');

-- ───────── o pedido é público: anon executa e o servidor grava ─────────
select is(has_function_privilege('anon', 'public.loja_criar_pedido(text, jsonb)', 'execute'), true, 'ECO-01 · anon pode executar loja_criar_pedido');
do $$
declare j jsonb; r record;
begin
  j := jsonb_build_object('itens', pg_temp.carrinho('z1', 1), 'uuid_local', gen_random_uuid(),
    'cliente', jsonb_build_object('nome', 'Maria Souza', 'whatsapp', '87999990001', 'nascimento', '1990-05-10'),
    'entrega', jsonb_build_object('tipo', 'retirada'), 'pagamento', jsonb_build_object('forma', 'pix'));
  set local role anon;
  select * into r from public.loja_criar_pedido('PNZ', j);
  reset role;
  insert into ctx values ('pedido_anon', r.pedido_id::text);
end $$;
select is((select codigo like 'PNZ-%' from public.pedidos_site where id = pg_temp.c('pedido_anon')::uuid), true, 'ECO-01 · pedido criado como anon recebe código "PNZ-" + número');
select is((select (numero >= 1001) from public.pedidos_site where id = pg_temp.c('pedido_anon')::uuid), true, 'ECO-01 · o número do pedido do site começa em 1001');

select * from finish();
