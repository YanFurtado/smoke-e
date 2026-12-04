-- BD-10 · sangria, suprimento e lancar_credito_cliente idempotentes por p_uuid_local
-- requer: public.sangria(uuid, numeric, text, text, uuid, uuid, uuid), public.suprimento(uuid, numeric, text, uuid, uuid),
--         public.lancar_credito_cliente(uuid, uuid, numeric, uuid, text, uuid, uuid), public.movimentos_caixa.uuid_local   (migração 1010)
--
-- Dados: BD-08 (PNZ, Terminal 01 de arthur, supervisor bruno, admin.teste). Caixa novo aberto aqui, às 10:00, com fundo de R$ 100,00.
-- Padrão do estoque_transferir: repetir o mesmo uuid devolve o movimento já feito (sem lançar de novo e sem pedir o token outra vez);
-- o mesmo uuid com outros dados é recusado com uuid_local_em_uso.
select plan(28);

set local app.agora = '2026-12-03 10:00:00-03';

-- ───────── preâmbulo comum (cada arquivo é autossuficiente) ─────────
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
create function pg_temp.gaveta() returns numeric language sql stable as $$ select (public.resumo_caixa(pg_temp.c('cx')::uuid) ->> 'dinheiro_gaveta')::numeric $$;
-- ───────── fim do preâmbulo ─────────

do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  t1 uuid := (select id from public.terminais where loja_id = pnz and numero = 1);
  cx uuid; cli uuid;
begin
  assert t1 is not null, 'dados de teste (BD-08) ausentes: rode scripts/db/semear.sh';
  update public.usuarios set auth_id = gen_random_uuid(), senha_hash = extensions.crypt('111111', extensions.gen_salt('bf'))
   where login in ('arthur', 'bruno', 'admin.teste');
  update public.caixas set fechado_em = greatest(public.agora(), aberto_em) where terminal_id = t1 and fechado_em is null;
  update public.vendas set situacao = 'cancelada' where terminal_id = t1 and situacao = 'aberta';
  perform pg_temp.como('arthur');
  cx := public.abrir_caixa(t1, '111111', 100);
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente QA BD-10', '87999990010', 100) returning id into cli;
  insert into ctx values ('pnz', pnz), ('t1', t1), ('cx', cx), ('cli', cli),
    ('u1', '00000000-0000-4000-8000-00000000b101'), ('u2', '00000000-0000-4000-8000-00000000b102'),
    ('u3', '00000000-0000-4000-8000-00000000b103'), ('u4', '00000000-0000-4000-8000-00000000b104');
end $$;

-- ───────── suprimento ─────────
select pg_temp.como('admin.teste');
do $$ begin insert into ctx values ('sup1', public.suprimento(pg_temp.c('cx')::uuid, 10, 'Troco extra', null, pg_temp.c('u1')::uuid)::text); end $$;
select is((select tipo || ' ' || valor || ' ' || uuid_local from public.movimentos_caixa where id = pg_temp.c('sup1')::uuid),
  'suprimento 10.00 00000000-0000-4000-8000-00000000b101', 'BD-10 · suprimento com p_uuid_local grava o uuid no movimento');
select is(public.suprimento(pg_temp.c('cx')::uuid, 10, 'Troco extra', null, pg_temp.c('u1')::uuid), pg_temp.c('sup1')::uuid,
  'BD-10 · suprimento repetido com o mesmo uuid devolve o mesmo movimento');
select is((select count(*) from public.movimentos_caixa where uuid_local = pg_temp.c('u1')::uuid), 1::bigint, 'BD-10 · e não grava outro movimento');
select is((select count(*) from public.lancamentos where origem_tabela = 'movimentos_caixa' and origem_id = pg_temp.c('sup1')::uuid), 1::bigint,
  'BD-10 · nem outro lançamento no Caixa geral');
select is(pg_temp.gaveta(), 110.00::numeric, 'BD-10 · a gaveta tem R$ 100,00 + R$ 10,00, uma vez só');
select is(pg_temp.tenta(format($$select public.suprimento(%L, 11, 'Troco extra', null, %L)$$, pg_temp.c('cx'), pg_temp.c('u1'))),
  'Este suprimento já foi registrado com outros dados [uuid_local_em_uso]', 'BD-10 · mesmo uuid com outro valor: uuid_local_em_uso');
select is(pg_temp.tenta(format($$select public.suprimento(%L, 10, 'Outro motivo', null, %L)$$, pg_temp.c('cx'), pg_temp.c('u1'))),
  'Este suprimento já foi registrado com outros dados [uuid_local_em_uso]', 'BD-10 · mesmo uuid com outra justificativa: uuid_local_em_uso');
select is(pg_temp.tenta(format($$select public.sangria(%L, 10, 'Troco extra', 'conta_banco', null, null, %L)$$, pg_temp.c('cx'), pg_temp.c('u1'))),
  'Esta sangria já foi registrada com outros dados [uuid_local_em_uso]', 'BD-10 · mesmo uuid de um suprimento numa sangria: uuid_local_em_uso');

-- ───────── sangria (operador com o token do supervisor; o token é de uso único) ─────────
select pg_temp.como('arthur');
do $$
declare tok uuid;
begin
  tok := public.autorizar('caixa.sangria', pg_temp.uid('bruno'), '111111', 'Sangria BD-10');
  insert into ctx values ('tok', tok::text);
  insert into ctx values ('san1', public.sangria(pg_temp.c('cx')::uuid, 30, 'Depósito', 'conta_banco', null, tok, pg_temp.c('u2')::uuid)::text);
end $$;
select is(pg_temp.gaveta(), 80.00::numeric, 'BD-10 · sangria de R$ 30,00: a gaveta cai para R$ 80,00');
select is(public.sangria(pg_temp.c('cx')::uuid, 30, 'Depósito', 'conta_banco', null, pg_temp.c('tok')::uuid, pg_temp.c('u2')::uuid), pg_temp.c('san1')::uuid,
  'BD-10 · sangria repetida com o mesmo uuid e o token já gasto devolve a mesma sangria (sem pedir a senha de novo)');
select is(pg_temp.gaveta(), 80.00::numeric, 'BD-10 · a repetição não tirou dinheiro da gaveta de novo');
select is((select count(*) from public.autorizacoes where acao = 'caixa.sangria' and registro_id = pg_temp.c('cx')::uuid), 1::bigint,
  'BD-10 · a repetição não gravou outra autorização');
select is(pg_temp.tenta(format($$select public.sangria(%L, 30, 'Depósito', 'pagamento_fornecedor', null, %L, %L)$$, pg_temp.c('cx'), pg_temp.c('tok'), pg_temp.c('u2'))),
  'Esta sangria já foi registrada com outros dados [uuid_local_em_uso]', 'BD-10 · mesmo uuid com outro destino: uuid_local_em_uso');
select is(pg_temp.tenta(format($$select public.sangria(%L, 30, 'Outro motivo', 'conta_banco', null, %L, %L)$$, pg_temp.c('cx'), pg_temp.c('tok'), pg_temp.c('u2'))),
  'Esta sangria já foi registrada com outros dados [uuid_local_em_uso]', 'BD-10 · mesmo uuid com outra justificativa: uuid_local_em_uso');
select is(pg_temp.tenta(format($$select public.sangria(%L, 31, 'Depósito', 'conta_banco', null, %L, %L)$$, pg_temp.c('cx'), pg_temp.c('tok'), pg_temp.c('u2'))),
  'Esta sangria já foi registrada com outros dados [uuid_local_em_uso]', 'BD-10 · mesmo uuid com outro valor: uuid_local_em_uso');
select is(pg_temp.tenta(format($$select public.sangria(%L, 5, 'Sem uuid', 'conta_banco', null, %L)$$, pg_temp.c('cx'), pg_temp.c('tok'))),
  'Esta autorização já foi usada. Peça a senha de novo [token_usado]', 'BD-10 · sem uuid o token gasto continua recusado (nada mudou para quem não manda uuid)');

-- ───────── crédito lançado (senha do administrador: o admin passa direto) ─────────
select pg_temp.como('admin.teste');
do $$
begin
  insert into ctx values ('cre1', public.lancar_credito_cliente(pg_temp.c('cx')::uuid, pg_temp.c('cli')::uuid, 25, pg_temp.forma('PNZ', 'dinheiro'), 'Adiantamento', null, pg_temp.c('u3')::uuid)::text);
end $$;
select is(public.lancar_credito_cliente(pg_temp.c('cx')::uuid, pg_temp.c('cli')::uuid, 25, pg_temp.forma('PNZ', 'dinheiro'), 'Adiantamento', null, pg_temp.c('u3')::uuid),
  pg_temp.c('cre1')::uuid, 'BD-10 · crédito repetido com o mesmo uuid devolve o mesmo lançamento');
select is((select count(*) from public.credito_movimentos where cliente_id = pg_temp.c('cli')::uuid and origem = 'lancamento_caixa'), 1::bigint,
  'BD-10 · o cliente recebeu o crédito uma vez só');
select is((select sum(valor) from public.credito_movimentos where cliente_id = pg_temp.c('cli')::uuid), 25.00::numeric, 'BD-10 · saldo do cliente: R$ 25,00');
select is(pg_temp.tenta(format($$select public.lancar_credito_cliente(%L, %L, 26, %L, 'Adiantamento', null, %L)$$, pg_temp.c('cx'), pg_temp.c('cli'), pg_temp.forma('PNZ', 'dinheiro'), pg_temp.c('u3'))),
  'Este crédito já foi lançado com outros dados [uuid_local_em_uso]', 'BD-10 · crédito com o mesmo uuid e outro valor: uuid_local_em_uso');
select is(pg_temp.tenta(format($$select public.lancar_credito_cliente(%L, %L, 25, %L, 'Adiantamento', null, %L)$$, pg_temp.c('cx'), pg_temp.c('cli'), pg_temp.forma('PNZ', 'pix'), pg_temp.c('u3'))),
  'Este crédito já foi lançado com outros dados [uuid_local_em_uso]', 'BD-10 · crédito com o mesmo uuid e outra forma: uuid_local_em_uso');

-- ───────── sem uuid segue como antes; outra loja não enxerga; caixa fechado; índice único ─────────
do $$
begin
  perform public.suprimento(pg_temp.c('cx')::uuid, 1, 'Sem uuid');
  perform public.suprimento(pg_temp.c('cx')::uuid, 1, 'Sem uuid');
end $$;
select is((select count(*) from public.movimentos_caixa where caixa_id = pg_temp.c('cx')::uuid and tipo = 'suprimento' and uuid_local is null), 2::bigint,
  'BD-10 · sem p_uuid_local nada muda: duas chamadas, dois suprimentos');
select pg_temp.como('beatriz');
select is(pg_temp.tenta(format($$select public.suprimento(%L, 10, 'Troco extra', null, %L)$$, pg_temp.c('cx'), pg_temp.c('u1'))),
  'Sem acesso a esta loja [sem_acesso_loja]', 'BD-10 · operador da outra loja (LEM) não vê o movimento da PNZ nem pelo uuid');
select pg_temp.como('arthur');
select is(public.fechar_caixa(pg_temp.c('cx')::uuid) ->> 'fechado_em' is not null, true, 'BD-10 · preparo: caixa fechado');
select is(public.suprimento(pg_temp.c('cx')::uuid, 10, 'Troco extra', null, pg_temp.c('u1')::uuid), pg_temp.c('sup1')::uuid,
  'BD-10 · a repetição com o caixa já fechado devolve o movimento (a busca vem antes de "Caixa fechado")');
select is(pg_temp.tenta(format($$select public.suprimento(%L, 10, 'Troco extra', null, %L)$$, pg_temp.c('cx'), pg_temp.c('u4'))),
  'Caixa fechado [caixa_fechado]', 'BD-10 · uuid novo no caixa fechado continua recusado');
select is(pg_temp.tenta(format($$insert into public.movimentos_caixa (caixa_id, loja_id, tipo, valor, usuario_id, uuid_local) values (%L, %L, 'suprimento', 1, %L, %L)$$,
  pg_temp.c('cx'), pg_temp.c('pnz'), pg_temp.uid('arthur'), pg_temp.c('u1'))),
  'duplicate key value violates unique constraint "movimentos_caixa_uuid_local"', 'BD-10 · o índice único é a última barreira contra o mesmo uuid em dois movimentos');
select is((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('sangria', 'suprimento', 'lancar_credito_cliente')), 3::bigint,
  'BD-10 · cada RPC tem uma assinatura só (as antigas saíram, sem sobrecarga ambígua)');

select * from finish();
