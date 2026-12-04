-- BD-13 · pagar_conta, salvar_conta_pagar e pagar_comissoes idempotentes por p_uuid_local; pagar_comissoes com p_total_esperado (migração 1080)
-- requer: public.pagar_conta(uuid, uuid, numeric, uuid), public.salvar_conta_pagar(uuid, uuid, jsonb, uuid), public.pagar_comissoes(uuid, numeric, uuid),
--         public.comissao_pagamentos, public.lancamentos.uuid_local, public.contas_pagar.uuid_local
--
-- Dados: BD-08 (PNZ e LEM; colaboradores carla da PNZ e bia da LEM; admin.teste vê as duas lojas; arthur é operador, sem loja.equipe nem financeiro.pagar;
-- bruno é supervisor só da PNZ). Padrão da 1010: repetir o mesmo uuid devolve o que já foi feito, sem pagar de novo; o mesmo uuid com outros dados
-- é recusado com uuid_local_em_uso. total_mudou: o total que o dono viu na tela não bate com o total a receber agora.
select plan(73);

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
-- detalhe(sql): o DETAIL do erro (interno.erro grava aí o dado que a tela precisa)
create function pg_temp.detalhe(p_sql text) returns text language plpgsql as $$
declare d text;
begin
  execute p_sql;
  return 'sem erro';
exception when others then
  get stacked diagnostics d = pg_exception_detail;
  return d;
end $$;
-- nova comissão a receber para o colaborador (pedido do site concluído + comissão), como o concluir_pedido deixa
create function pg_temp.comissao_nova(p_colaborador uuid, p_valor numeric) returns uuid language plpgsql as $$
declare c public.colaboradores; vid uuid; pid uuid; cid uuid; n bigint;
begin
  select * into c from public.colaboradores where id = p_colaborador;
  select coalesce(max(numero), 900000) + 1 into n from public.pedidos_site where loja_id = c.loja_id and numero >= 900000;
  insert into public.vendas (loja_id, tipo, origem, colaborador_id) values (c.loja_id, 'dav', 'site', c.id) returning id into vid;
  insert into public.pedidos_site (loja_id, numero, codigo, venda_id, colaborador_id, cliente_nome, cliente_whatsapp, cliente_nascimento, tipo_entrega,
    forma_pagamento, subtotal, total, situacao, concluido_em)
  values (c.loja_id, n, 'BD13-' || n, vid, c.id, 'Cliente BD-13', '87999990013', '1990-01-01', 'retirada', 'pix', p_valor * 20, p_valor * 20, 'concluido', public.agora())
  returning id into pid;
  insert into public.comissoes (colaborador_id, pedido_id, base, pct, valor) values (c.id, pid, p_valor * 20, 5, p_valor) returning id into cid;
  return cid;
end $$;
create function pg_temp.a_receber(p_colaborador uuid) returns numeric language sql stable as $$
  select coalesce(sum(valor), 0) from public.comissoes where colaborador_id = p_colaborador and situacao = 'a_receber'
$$;
-- ───────── fim do preâmbulo ─────────

do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  lem uuid := (select id from public.lojas where codigo = 'LEM');
begin
  assert pnz is not null and lem is not null, 'dados de teste (BD-08) ausentes: rode scripts/db/semear.sh';
  update public.usuarios set auth_id = gen_random_uuid() where login in ('admin.teste', 'arthur', 'bruno');
  insert into ctx values ('pnz', pnz), ('lem', lem),
    ('carla', (select id from public.colaboradores where slug = 'carla' and loja_id = pnz)),
    ('bia', (select id from public.colaboradores where slug = 'bia' and loja_id = lem)),
    ('banco', (select id from public.contas where loja_id = pnz and tipo = 'banco')),
    ('pix', (select id from public.contas where loja_id = pnz and tipo = 'pix')),
    ('u1', '00000000-0000-4000-8000-00000000d131'), ('u2', '00000000-0000-4000-8000-00000000d132'), ('u3', '00000000-0000-4000-8000-00000000d133'),
    ('u4', '00000000-0000-4000-8000-00000000d134'), ('u5', '00000000-0000-4000-8000-00000000d135'), ('u6', '00000000-0000-4000-8000-00000000d136'),
    ('u7', '00000000-0000-4000-8000-00000000d137'), ('u8', '00000000-0000-4000-8000-00000000d138'), ('u9', '00000000-0000-4000-8000-00000000d139');
  perform pg_temp.como('admin.teste');
  insert into ctx values
    ('cp1', public.salvar_conta_pagar(null, pnz, '{"descricao": "BD-13 aluguel", "valor": 100, "vencimento": "2026-12-20"}')),
    ('cp2', public.salvar_conta_pagar(null, pnz, '{"descricao": "BD-13 energia", "valor": 50, "vencimento": "2026-12-21"}')),
    ('cp3', public.salvar_conta_pagar(null, pnz, '{"descricao": "BD-13 internet", "valor": 80, "vencimento": "2026-12-22"}'));
end $$;

-- ───────── pagar_conta ─────────
select pg_temp.como('admin.teste');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 30, %L)$$, pg_temp.c('cp1'), pg_temp.c('banco'), pg_temp.c('u1'))), 'ok', 'BD-13 · pagar_conta: primeiro pagamento com p_uuid_local');
select is((select uuid_local from public.lancamentos where origem_tabela = 'contas_pagar' and origem_id = pg_temp.c('cp1')::uuid), pg_temp.c('u1')::uuid,
  'BD-13 · pagar_conta: o uuid fica no lançamento de saída');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 30, %L)$$, pg_temp.c('cp1'), pg_temp.c('banco'), pg_temp.c('u1'))), 'ok',
  'BD-13 · pagar_conta: repetir o mesmo uuid não dá erro');
select is((select pago_valor from public.contas_pagar where id = pg_temp.c('cp1')::uuid), 30.00::numeric, 'BD-13 · pagar_conta: e não pagou de novo (pago R$ 30,00)');
select is((select count(*) from public.lancamentos where origem_tabela = 'contas_pagar' and origem_id = pg_temp.c('cp1')::uuid), 1::bigint,
  'BD-13 · pagar_conta: nem lançou outra saída no Caixa geral');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 31, %L)$$, pg_temp.c('cp1'), pg_temp.c('banco'), pg_temp.c('u1'))),
  'Este pagamento já foi registrado com outros dados [uuid_local_em_uso]', 'BD-13 · pagar_conta: mesmo uuid com outro valor: uuid_local_em_uso');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 30, %L)$$, pg_temp.c('cp1'), pg_temp.c('pix'), pg_temp.c('u1'))),
  'Este pagamento já foi registrado com outros dados [uuid_local_em_uso]', 'BD-13 · pagar_conta: mesmo uuid com outra conta de saída: uuid_local_em_uso');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 30, %L)$$, pg_temp.c('cp2'), pg_temp.c('banco'), pg_temp.c('u1'))),
  'Este pagamento já foi registrado com outros dados [uuid_local_em_uso]', 'BD-13 · pagar_conta: mesmo uuid em outra conta a pagar: uuid_local_em_uso');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, null, %L)$$, pg_temp.c('cp1'), pg_temp.c('banco'), pg_temp.c('u1'))),
  'Este pagamento já foi registrado com outros dados [uuid_local_em_uso]',
  'BD-13 · pagar_conta: mesmo uuid sem valor ("o que falta") quando a conta ainda está aberta é outro pedido: uuid_local_em_uso');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 70, %L)$$, pg_temp.c('cp1'), pg_temp.c('banco'), pg_temp.c('u2'))), 'ok', 'BD-13 · pagar_conta: uuid novo paga o resto (R$ 70,00)');
select is((select situacao from public.contas_pagar where id = pg_temp.c('cp1')::uuid), 'paga', 'BD-13 · pagar_conta: a conta ficou paga');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 30, %L)$$, pg_temp.c('cp1'), pg_temp.c('banco'), pg_temp.c('u1'))), 'ok',
  'BD-13 · pagar_conta: repetir o primeiro uuid com a conta já paga devolve (a repetição vem antes de "já paga")');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 5, %L)$$, pg_temp.c('cp1'), pg_temp.c('banco'), pg_temp.c('u3'))),
  'Conta não encontrada ou já paga [conta_invalida]', 'BD-13 · pagar_conta: uuid novo na conta já paga continua recusado');
select is((select count(*) from public.lancamentos where origem_tabela = 'contas_pagar' and origem_id = pg_temp.c('cp1')::uuid), 2::bigint, 'BD-13 · pagar_conta: dois lançamentos, de R$ 30,00 e R$ 70,00');
-- p_valor nulo = pagar o que falta
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, null, %L)$$, pg_temp.c('cp2'), pg_temp.c('banco'), pg_temp.c('u4'))), 'ok', 'BD-13 · pagar_conta: sem valor paga o que falta (R$ 50,00)');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, null, %L)$$, pg_temp.c('cp2'), pg_temp.c('banco'), pg_temp.c('u4'))), 'ok', 'BD-13 · pagar_conta: repetir sem valor, com a conta já paga, devolve');
select is((select count(*) from public.lancamentos where origem_tabela = 'contas_pagar' and origem_id = pg_temp.c('cp2')::uuid), 1::bigint, 'BD-13 · pagar_conta: e não pagou de novo');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 49, %L)$$, pg_temp.c('cp2'), pg_temp.c('banco'), pg_temp.c('u4'))),
  'Este pagamento já foi registrado com outros dados [uuid_local_em_uso]', 'BD-13 · pagar_conta: repetir com outro valor: uuid_local_em_uso');
-- sem uuid: como antes
do $$
begin
  perform public.pagar_conta(pg_temp.c('cp3')::uuid, pg_temp.c('banco')::uuid, 10);
  perform public.pagar_conta(pg_temp.c('cp3')::uuid, pg_temp.c('banco')::uuid, 10);
end $$;
select is((select pago_valor from public.contas_pagar where id = pg_temp.c('cp3')::uuid), 20.00::numeric, 'BD-13 · pagar_conta: sem p_uuid_local nada muda: duas chamadas, dois pagamentos');
select is((select count(*) from public.lancamentos where origem_tabela = 'contas_pagar' and origem_id = pg_temp.c('cp3')::uuid and uuid_local is null), 2::bigint,
  'BD-13 · pagar_conta: os dois sem uuid gravados');
-- quem repete passa pela loja e pela permissão antes
select pg_temp.como('arthur');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 30, %L)$$, pg_temp.c('cp1'), pg_temp.c('banco'), pg_temp.c('u1'))),
  'Você não tem permissão para esta função [sem_permissao]', 'BD-13 · pagar_conta: operador sem permissão não repete nem por uuid');
select pg_temp.como('bruno');
do $$ begin insert into public.usuario_permissoes (usuario_id, chave, permitido) values (pg_temp.uid('bruno'), 'financeiro.pagar', true) on conflict (usuario_id, chave) do update set permitido = true; end $$;
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 30, %L)$$, pg_temp.c('cp1'), pg_temp.c('banco'), pg_temp.c('u1'))), 'ok',
  'BD-13 · pagar_conta: supervisor da mesma loja com a permissão repete');
select pg_temp.como('admin.teste');
do $$
declare lem_cp uuid; lem_banco uuid;
begin
  lem_cp := public.salvar_conta_pagar(null, pg_temp.c('lem')::uuid, '{"descricao": "BD-13 LEM", "valor": 40, "vencimento": "2026-12-25"}');
  lem_banco := (select id from public.contas where loja_id = pg_temp.c('lem')::uuid and tipo = 'banco');
  insert into ctx values ('cp_lem', lem_cp::text), ('banco_lem', lem_banco::text);
  perform public.pagar_conta(lem_cp, lem_banco, 15, pg_temp.c('u5')::uuid);
end $$;
select pg_temp.como('bruno');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 15, %L)$$, pg_temp.c('cp_lem'), pg_temp.c('banco_lem'), pg_temp.c('u5'))),
  'Sem acesso a esta loja [sem_acesso_loja]', 'BD-13 · pagar_conta: supervisor da PNZ não repete pagamento da LEM');
select pg_temp.como('admin.teste');
select is(pg_temp.tenta(format($$insert into public.lancamentos (loja_id, tipo, categoria, valor, data, uuid_local) values (%L, 'saida', 'Outros', 1, public.hoje(), %L)$$, pg_temp.c('pnz'), pg_temp.c('u1'))),
  'duplicate key value violates unique constraint "lancamentos_uuid_local"', 'BD-13 · pagar_conta: o índice único é a última barreira contra o mesmo uuid em dois lançamentos');

-- ───────── salvar_conta_pagar ─────────
do $$
begin
  insert into ctx values ('nova1', public.salvar_conta_pagar(null, pg_temp.c('pnz')::uuid,
    '{"descricao": "BD-13 nova", "valor": 90, "vencimento": "2026-12-28", "categoria": "Energia", "documento": "NF 1"}', pg_temp.c('u6')::uuid)::text);
end $$;
select is(public.salvar_conta_pagar(null, pg_temp.c('pnz')::uuid, '{"descricao": "BD-13 nova", "valor": 90, "vencimento": "2026-12-28", "categoria": "Energia", "documento": "NF 1"}', pg_temp.c('u6')::uuid),
  pg_temp.c('nova1')::uuid, 'BD-13 · salvar_conta_pagar: repetir o mesmo uuid devolve a mesma conta');
select is((select count(*) from public.contas_pagar where uuid_local = pg_temp.c('u6')::uuid), 1::bigint, 'BD-13 · salvar_conta_pagar: e não criou outra');
select is((select count(*) from public.contas_pagar where descricao = 'BD-13 nova'), 1::bigint, 'BD-13 · salvar_conta_pagar: uma despesa só');
select is(pg_temp.tenta(format($$select public.salvar_conta_pagar(null, %L, '{"descricao": "BD-13 nova", "valor": 91, "vencimento": "2026-12-28", "categoria": "Energia", "documento": "NF 1"}', %L)$$, pg_temp.c('pnz'), pg_temp.c('u6'))),
  'Esta conta a pagar já foi lançada com outros dados [uuid_local_em_uso]', 'BD-13 · salvar_conta_pagar: mesmo uuid com outro valor: uuid_local_em_uso');
select is(pg_temp.tenta(format($$select public.salvar_conta_pagar(null, %L, '{"descricao": "BD-13 outra", "valor": 90, "vencimento": "2026-12-28", "categoria": "Energia", "documento": "NF 1"}', %L)$$, pg_temp.c('pnz'), pg_temp.c('u6'))),
  'Esta conta a pagar já foi lançada com outros dados [uuid_local_em_uso]', 'BD-13 · salvar_conta_pagar: mesmo uuid com outra descrição: uuid_local_em_uso');
select is(pg_temp.tenta(format($$select public.salvar_conta_pagar(null, %L, '{"descricao": "BD-13 nova", "valor": 90, "vencimento": "2026-12-29", "categoria": "Energia", "documento": "NF 1"}', %L)$$, pg_temp.c('pnz'), pg_temp.c('u6'))),
  'Esta conta a pagar já foi lançada com outros dados [uuid_local_em_uso]', 'BD-13 · salvar_conta_pagar: mesmo uuid com outro vencimento: uuid_local_em_uso');
select is(pg_temp.tenta(format($$select public.salvar_conta_pagar(null, %L, '{"descricao": "BD-13 nova", "valor": 90, "vencimento": "2026-12-28", "categoria": "Energia", "documento": "NF 1"}', %L)$$, pg_temp.c('lem'), pg_temp.c('u6'))),
  'Esta conta a pagar já foi lançada com outros dados [uuid_local_em_uso]', 'BD-13 · salvar_conta_pagar: mesmo uuid em outra loja: uuid_local_em_uso');
select is(pg_temp.tenta(format($$select public.salvar_conta_pagar(null, %L, '{"descricao": "BD-13 nova", "valor": 90, "vencimento": "2026-12-28", "categoria": "Aluguel", "documento": "NF 1"}', %L)$$, pg_temp.c('pnz'), pg_temp.c('u6'))),
  'Esta conta a pagar já foi lançada com outros dados [uuid_local_em_uso]', 'BD-13 · salvar_conta_pagar: mesmo uuid com outra categoria: uuid_local_em_uso');
select is(public.salvar_conta_pagar(null, pg_temp.c('pnz')::uuid, '{"descricao": "BD-13 nova", "valor": 90, "vencimento": "2026-12-28", "categoria": "Energia", "documento": "NF 1"}', pg_temp.c('u7')::uuid) <> pg_temp.c('nova1')::uuid,
  true, 'BD-13 · salvar_conta_pagar: uuid novo cria outra conta, mesmo com os mesmos dados (quem decide é o uuid)');
do $$
begin
  perform public.salvar_conta_pagar(null, pg_temp.c('pnz')::uuid, '{"descricao": "BD-13 sem uuid", "valor": 5, "vencimento": "2026-12-28"}');
  perform public.salvar_conta_pagar(null, pg_temp.c('pnz')::uuid, '{"descricao": "BD-13 sem uuid", "valor": 5, "vencimento": "2026-12-28"}');
end $$;
select is((select count(*) from public.contas_pagar where descricao = 'BD-13 sem uuid'), 2::bigint, 'BD-13 · salvar_conta_pagar: sem p_uuid_local nada muda: duas chamadas, duas contas');
select is(pg_temp.tenta(format($$select public.salvar_conta_pagar(%L, %L, '{"descricao": "BD-13 editada", "valor": 95, "vencimento": "2026-12-28"}', %L)$$, pg_temp.c('nova1'), pg_temp.c('pnz'), pg_temp.c('u8'))), 'ok',
  'BD-13 · salvar_conta_pagar: edição com p_uuid_local edita normalmente');
select is((select uuid_local from public.contas_pagar where id = pg_temp.c('nova1')::uuid), pg_temp.c('u6')::uuid, 'BD-13 · salvar_conta_pagar: e o uuid da edição é ignorado (a conta guarda o da criação)');
select is(pg_temp.tenta(format($$insert into public.contas_pagar (loja_id, descricao, valor, vencimento, uuid_local) values (%L, 'x', 1, '2026-12-30', %L)$$, pg_temp.c('pnz'), pg_temp.c('u6'))),
  'duplicate key value violates unique constraint "contas_pagar_uuid_local"', 'BD-13 · salvar_conta_pagar: o índice único é a última barreira');

-- ───────── pagar_comissoes: total esperado ─────────
do $$
begin
  -- a Carla tem as comissões do BD-08; a "tela" viu o total de agora
  insert into ctx values ('total_tela', pg_temp.a_receber(pg_temp.c('carla')::uuid)::text);
  assert (pg_temp.c('total_tela'))::numeric > 0, 'a Carla precisa ter comissão a receber no BD-08';
  insert into ctx values ('lanc_antes', (select count(*) from public.lancamentos)::text);
  -- uma comissão nova entra entre a tela e o clique
  insert into ctx values ('nova_comissao', pg_temp.comissao_nova(pg_temp.c('carla')::uuid, 7.25)::text);
end $$;
select is(pg_temp.a_receber(pg_temp.c('carla')::uuid), (pg_temp.c('total_tela')::numeric) + 7.25, 'BD-13 · preparo: o total a receber subiu R$ 7,25 depois da tela');
select is(pg_temp.tenta(format($$select public.pagar_comissoes(%L, %L)$$, pg_temp.c('carla'), pg_temp.c('total_tela'))),
  'O total a pagar mudou: agora são ' || interno.reais((pg_temp.c('total_tela')::numeric) + 7.25) || '. Confira e tente de novo [total_mudou]',
  'BD-13 · pagar_comissoes: total diferente do que a tela viu é recusado (total_mudou)');
select is(pg_temp.detalhe(format($$select public.pagar_comissoes(%L, %L)$$, pg_temp.c('carla'), pg_temp.c('total_tela'))), (((pg_temp.c('total_tela')::numeric) + 7.25))::text,
  'BD-13 · pagar_comissoes: o erro traz o total de agora no detalhe');
select is(pg_temp.a_receber(pg_temp.c('carla')::uuid), (pg_temp.c('total_tela')::numeric) + 7.25, 'BD-13 · pagar_comissoes: e não pagou nada');
select is((select count(*) from public.comissoes where colaborador_id = pg_temp.c('carla')::uuid and situacao = 'paga' and pagamento_id is not null), 0::bigint,
  'BD-13 · pagar_comissoes: nenhuma comissão da Carla ficou paga');
select is((select count(*) from public.comissao_pagamentos where colaborador_id = pg_temp.c('carla')::uuid), 0::bigint, 'BD-13 · pagar_comissoes: nem gravou pagamento');
select is(pg_temp.tenta(format($$select public.pagar_comissoes(%L, %L, %L)$$, pg_temp.c('carla'), pg_temp.c('total_tela'), pg_temp.c('u9'))),
  'O total a pagar mudou: agora são ' || interno.reais((pg_temp.c('total_tela')::numeric) + 7.25) || '. Confira e tente de novo [total_mudou]',
  'BD-13 · pagar_comissoes: com p_uuid_local também recusa, e a recusa não grava o uuid');
select is((select count(*) from public.comissao_pagamentos where uuid_local = pg_temp.c('u9')::uuid), 0::bigint, 'BD-13 · pagar_comissoes: o uuid da tentativa recusada fica livre');
select is(public.pagar_comissoes(pg_temp.c('carla')::uuid, (pg_temp.c('total_tela')::numeric) + 7.25, pg_temp.c('u9')::uuid), (pg_temp.c('total_tela')::numeric) + 7.25,
  'BD-13 · pagar_comissoes: com o total que o dono viu agora, paga e devolve o total');
select is(pg_temp.a_receber(pg_temp.c('carla')::uuid), 0::numeric, 'BD-13 · pagar_comissoes: nada a receber da Carla');
select is((select total::text || ' ' || qtd || ' ' || uuid_local::text from public.comissao_pagamentos where colaborador_id = pg_temp.c('carla')::uuid),
  ((pg_temp.c('total_tela')::numeric) + 7.25)::text || ' ' || ((select count(*) from public.comissoes where colaborador_id = pg_temp.c('carla')::uuid and situacao = 'paga')) || ' ' || pg_temp.c('u9'),
  'BD-13 · pagar_comissoes: um registro de pagamento com total, quantidade e uuid');
select is((select count(*) from public.comissoes where colaborador_id = pg_temp.c('carla')::uuid and pagamento_id = (select id from public.comissao_pagamentos where uuid_local = pg_temp.c('u9')::uuid)),
  (select qtd::bigint from public.comissao_pagamentos where uuid_local = pg_temp.c('u9')::uuid), 'BD-13 · pagar_comissoes: todas as comissões quitadas apontam para esse pagamento');
select is((select pago_em = public.agora() and pago_por = pg_temp.uid('admin.teste') from public.comissoes where id = pg_temp.c('nova_comissao')::uuid), true,
  'BD-13 · pagar_comissoes: pago_em com a hora do servidor (10:00 do relógio fixo) e pago_por quem pagou');
select is((select count(*) from public.lancamentos)::text, pg_temp.c('lanc_antes'), 'BD-13 · pagar_comissoes: não cria lançamento no Caixa geral');

-- repetição
select is(public.pagar_comissoes(pg_temp.c('carla')::uuid, (pg_temp.c('total_tela')::numeric) + 7.25, pg_temp.c('u9')::uuid), (pg_temp.c('total_tela')::numeric) + 7.25,
  'BD-13 · pagar_comissoes: repetir o mesmo uuid devolve o mesmo total');
select is(public.pagar_comissoes(pg_temp.c('carla')::uuid, null, pg_temp.c('u9')::uuid), (pg_temp.c('total_tela')::numeric) + 7.25,
  'BD-13 · pagar_comissoes: e sem p_total_esperado também');
select is((select count(*) from public.comissao_pagamentos where colaborador_id = pg_temp.c('carla')::uuid), 1::bigint, 'BD-13 · pagar_comissoes: um pagamento só');
select is(pg_temp.tenta(format($$select public.pagar_comissoes(%L, 1, %L)$$, pg_temp.c('carla'), pg_temp.c('u9'))),
  'Este pagamento de comissões já foi registrado com outros dados [uuid_local_em_uso]', 'BD-13 · pagar_comissoes: mesmo uuid com outro total esperado: uuid_local_em_uso');
select is(pg_temp.tenta(format($$select public.pagar_comissoes(%L, null, %L)$$, pg_temp.c('bia'), pg_temp.c('u9'))),
  'Este pagamento de comissões já foi registrado com outros dados [uuid_local_em_uso]', 'BD-13 · pagar_comissoes: mesmo uuid em outro colaborador: uuid_local_em_uso');
-- comissão que entra depois da primeira tentativa não é paga pela repetição
do $$ begin insert into ctx values ('depois', pg_temp.comissao_nova(pg_temp.c('carla')::uuid, 3.10)::text); end $$;
select is(public.pagar_comissoes(pg_temp.c('carla')::uuid, null, pg_temp.c('u9')::uuid), (pg_temp.c('total_tela')::numeric) + 7.25,
  'BD-13 · pagar_comissoes: a repetição devolve o total daquele pagamento, não o de agora');
select is((select situacao from public.comissoes where id = pg_temp.c('depois')::uuid), 'a_receber', 'BD-13 · pagar_comissoes: e a comissão nova segue a receber (a repetição não a paga)');
-- sem p_total_esperado: como antes
select is(public.pagar_comissoes(pg_temp.c('carla')::uuid), 3.10::numeric, 'BD-13 · pagar_comissoes: sem os parâmetros novos paga o que há e devolve o total (como antes)');
select is(public.pagar_comissoes(pg_temp.c('carla')::uuid), 0::numeric, 'BD-13 · pagar_comissoes: sem nada a receber devolve 0');
select is((select count(*) from public.comissao_pagamentos where colaborador_id = pg_temp.c('carla')::uuid), 2::bigint, 'BD-13 · pagar_comissoes: pagamento de total zero sem uuid não grava registro');
select is(pg_temp.tenta(format($$select public.pagar_comissoes(%L, 5)$$, pg_temp.c('carla'))),
  'O total a pagar mudou: agora são R$ 0,00. Confira e tente de novo [total_mudou]', 'BD-13 · pagar_comissoes: esperava R$ 5,00 e não há nada: total_mudou');
select is(pg_temp.tenta(format($$select public.pagar_comissoes(%L, 0)$$, pg_temp.c('carla'))), 'ok', 'BD-13 · pagar_comissoes: esperava zero e é zero: ok');
select is(public.pagar_comissoes(pg_temp.c('carla')::uuid, 0, pg_temp.uid('admin.teste')), 0::numeric, 'BD-13 · pagar_comissoes: com uuid, o total zero fica gravado');
select is((select total from public.comissao_pagamentos where uuid_local = pg_temp.uid('admin.teste')), 0.00::numeric, 'BD-13 · pagar_comissoes: registro de total zero com o uuid');
do $$ begin insert into ctx values ('depois2', pg_temp.comissao_nova(pg_temp.c('carla')::uuid, 2.00)::text); end $$;
select is(public.pagar_comissoes(pg_temp.c('carla')::uuid, 0, pg_temp.uid('admin.teste')), 0::numeric, 'BD-13 · pagar_comissoes: repetir o zero devolve zero, mesmo com comissão nova depois');
select is((select situacao from public.comissoes where id = pg_temp.c('depois2')::uuid), 'a_receber', 'BD-13 · pagar_comissoes: sem pagar a nova');

-- arredondamento do total esperado
select is(pg_temp.tenta(format($$select public.pagar_comissoes(%L, 2.004)$$, pg_temp.c('carla'))), 'ok', 'BD-13 · pagar_comissoes: o total esperado é arredondado a centavos (2,004 = 2,00)');
select is(pg_temp.a_receber(pg_temp.c('carla')::uuid), 0::numeric, 'BD-13 · pagar_comissoes: e pagou');

-- permissão, loja e colaborador
select pg_temp.como('arthur');
select is(pg_temp.tenta(format($$select public.pagar_comissoes(%L)$$, pg_temp.c('carla'))), 'Você não tem permissão para esta função [sem_permissao]', 'BD-13 · pagar_comissoes: operador sem loja.equipe');
select pg_temp.como('bruno');
do $$ begin insert into public.usuario_permissoes (usuario_id, chave, permitido) values (pg_temp.uid('bruno'), 'loja.equipe', true) on conflict (usuario_id, chave) do update set permitido = true; end $$;
select is(pg_temp.tenta(format($$select public.pagar_comissoes(%L, null, %L)$$, pg_temp.c('bia'), pg_temp.c('u1'))), 'Sem acesso a esta loja [sem_acesso_loja]',
  'BD-13 · pagar_comissoes: usuário só da PNZ não paga comissão da LEM');
select is(pg_temp.tenta(format($$select public.pagar_comissoes(%L)$$, gen_random_uuid())), 'Colaborador não encontrado [colaborador_inexistente]', 'BD-13 · pagar_comissoes: colaborador que não existe');
select pg_temp.como('admin.teste');

select is((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('pagar_conta', 'salvar_conta_pagar', 'pagar_comissoes')), 3::bigint,
  'BD-13 · cada RPC tem uma assinatura só (as antigas saíram, sem sobrecarga ambígua)');

select * from finish();
