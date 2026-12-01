-- 0220: estoque_transferir, estoque_entrada e estoque_saida idempotentes por p_uuid_local. Roda e desfaz: begin … rollback.
-- DB_NAME=pdv_teste scripts/db/sql.sh supabase/tests/0005_estoque_idempotente.sql
-- Usuários e produto criados aqui só existem dentro da transação.
begin;
set local client_min_messages = notice;
set local app.agora = '2026-11-30 10:00:00-03';

create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;

do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  adm uuid; op uuid; sup uuid;
begin
  insert into public.usuarios (auth_id, nome, login, perfil_id, loja_id, senha_hash)
  values (gen_random_uuid(), 'T Admin', 't.admin', (select id from public.perfis where codigo = 'administrador'), null, extensions.crypt('111111', extensions.gen_salt('bf')))
  returning id into adm;
  -- operador sem a permissão de estoque: precisa de token do supervisor (gerente, senha local 333333)
  insert into public.usuarios (auth_id, nome, login, perfil_id, loja_id)
  values (gen_random_uuid(), 'T Operador', 't.op', (select id from public.perfis where codigo = 'operador_caixa'), pnz)
  returning id into op;
  insert into public.usuarios (auth_id, nome, login, perfil_id, loja_id, senha_hash)
  values (null, 'T Gerente', 't.ger', (select id from public.perfis where codigo = 'gerente'), pnz, extensions.crypt('333333', extensions.gen_salt('bf')))
  returning id into sup;
  insert into ctx values ('pnz', pnz), ('sup', sup),
    ('adm_auth', (select auth_id from public.usuarios where id = adm)),
    ('op_auth', (select auth_id from public.usuarios where id = op));
end $$;

select set_config('request.jwt.claims', json_build_object('sub', (select v from ctx where k = 'adm_auth'), 'role', 'authenticated')::text, true);

do $$
declare
  pnz uuid := (select v from ctx where k = 'pnz');
  prod uuid;
begin
  prod := public.salvar_produto(null, jsonb_build_object('descricao', 'Teste Idempotência Estoque', 'custo', 2.50, 'preco_venda', 5.00,
          'codigo_barras', public.gerar_codigo_barras(), 'ncm', '48131000', 'csosn', '102', 'cfop', '5102',
          'estoque_inicial', 20, 'local_inicial', 'fundo'), pnz);
  insert into ctx values ('prod', prod);
  assert interno.saldo(pnz, prod, 'fundo') = 20 and interno.saldo(pnz, prod, 'frente') = 0, 'saldo inicial';
end $$;

-- 1) Transferir: o mesmo uuid devolve a transferência já feita e não move em dobro.
do $$
declare
  pnz uuid := (select v from ctx where k = 'pnz');
  prod uuid := (select v::uuid from ctx where k = 'prod');
  u1 uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  u2 uuid := 'aaaaaaaa-0000-4000-8000-000000000002';
  itens jsonb := jsonb_build_array(jsonb_build_object('produto_id', prod, 'quantidade', 4));
  t1 uuid; t1b uuid; t2 uuid; t3 uuid; n_mov integer; n_transf integer; h text;
begin
  t1 := public.estoque_transferir(pnz, 'fundo', 'frente', itens, 'primeira', null, u1);
  assert interno.saldo(pnz, prod, 'fundo') = 16 and interno.saldo(pnz, prod, 'frente') = 4, 'primeira transferência moveu 4';

  -- resposta perdida: a tela repete com o mesmo uuid
  t1b := public.estoque_transferir(pnz, 'fundo', 'frente', itens, 'primeira', null, u1);
  assert t1b = t1, 'mesmo uuid devolve a mesma transferência';
  assert interno.saldo(pnz, prod, 'fundo') = 16 and interno.saldo(pnz, prod, 'frente') = 4, 'repetição não moveu de novo';
  select count(*) into n_transf from public.transferencias where uuid_local = u1;
  select count(*) into n_mov from public.estoque_movimentos where origem_tabela = 'transferencias' and origem_id = t1;
  assert n_transf = 1 and n_mov = 2, format('uma transferência e dois movimentos (%s, %s)', n_transf, n_mov);
  raise notice 'ok transferir: mesmo uuid devolve a transferência % sem mover de novo (fundo 16, frente 4)', t1;

  -- o mesmo uuid com outra quantidade é outra operação (0872): a tela precisa saber, nada se move
  begin
    perform public.estoque_transferir(pnz, 'fundo', 'frente', jsonb_build_array(jsonb_build_object('produto_id', prod, 'quantidade', 9)), null, null, u1);
    raise exception 'devia recusar o uuid com outra quantidade';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'uuid_local_em_uso', coalesce(h, sqlerrm);
  end;
  assert interno.saldo(pnz, prod, 'fundo') = 16, 'uuid com outra quantidade não moveu nada';

  -- o mesmo uuid em outra rota é um erro da tela, não uma repetição
  begin
    perform public.estoque_transferir(pnz, 'frente', 'fundo', itens, null, null, u1);
    raise exception 'devia recusar o uuid em outra rota';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'uuid_local_em_uso', coalesce(h, sqlerrm);
  end;
  assert interno.saldo(pnz, prod, 'fundo') = 16 and interno.saldo(pnz, prod, 'frente') = 4, 'uuid em uso não moveu nada';

  -- outro uuid é outra operação
  t2 := public.estoque_transferir(pnz, 'fundo', 'frente', itens, null, null, u2);
  assert t2 <> t1 and interno.saldo(pnz, prod, 'fundo') = 12 and interno.saldo(pnz, prod, 'frente') = 8, 'uuid novo move de novo';

  -- sem uuid continua como antes (cada chamada é uma transferência)
  t3 := public.estoque_transferir(pnz, 'fundo', 'frente', itens);
  assert t3 <> t2 and interno.saldo(pnz, prod, 'fundo') = 8 and interno.saldo(pnz, prod, 'frente') = 12, 'sem uuid segue como antes';
  assert (select uuid_local from public.transferencias where id = t3) is null, 'sem uuid grava nulo';

  -- a falha não deixa o uuid preso: transferência recusada por estoque insuficiente volta tudo e o uuid pode ser usado depois
  begin
    perform public.estoque_transferir(pnz, 'fundo', 'frente', jsonb_build_array(jsonb_build_object('produto_id', prod, 'quantidade', 999)), null, null,
                                      'aaaaaaaa-0000-4000-8000-000000000003');
    raise exception 'devia recusar por estoque';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'estoque_insuficiente', coalesce(h, sqlerrm);
  end;
  assert not exists (select 1 from public.transferencias where uuid_local = 'aaaaaaaa-0000-4000-8000-000000000003'), 'falha não grava uuid';
  raise notice 'ok transferir: uuid em outra rota recusado (uuid_local_em_uso), uuid novo e sem uuid movem, falha não prende o uuid';
end $$;

-- 2) Transferir com token (operador): a repetição não pede a senha de novo; token novo não vale para outro uuid depois de gasto.
select set_config('request.jwt.claims', json_build_object('sub', (select v from ctx where k = 'op_auth'), 'role', 'authenticated')::text, true);

do $$
declare
  pnz uuid := (select v from ctx where k = 'pnz');
  prod uuid := (select v::uuid from ctx where k = 'prod');
  sup uuid := (select v::uuid from ctx where k = 'sup');
  u4 uuid := 'aaaaaaaa-0000-4000-8000-000000000004';
  itens jsonb := jsonb_build_array(jsonb_build_object('produto_id', prod, 'quantidade', 2));
  tok uuid; t4 uuid; t4b uuid; aut_antes integer; aut_depois integer; h text;
begin
  begin
    perform public.estoque_transferir(pnz, 'fundo', 'frente', itens, null, null, u4);
    raise exception 'operador devia pedir a senha do supervisor';
  exception when others then
    assert sqlerrm = 'Esta função pede a senha do supervisor', sqlerrm;
  end;
  tok := public.autorizar('estoque.transferir', sup, '333333', 'Teste de repetição');
  t4 := public.estoque_transferir(pnz, 'fundo', 'frente', itens, null, tok, u4);
  assert interno.saldo(pnz, prod, 'fundo') = 6 and interno.saldo(pnz, prod, 'frente') = 14, 'transferência com token';
  select count(*) into aut_antes from public.autorizacoes where acao = 'estoque.transferir';

  -- a resposta se perdeu: a tela repete com o mesmo uuid e o mesmo token (já gasto)
  t4b := public.estoque_transferir(pnz, 'fundo', 'frente', itens, null, tok, u4);
  assert t4b = t4, 'repetição com token gasto devolve a mesma transferência';
  assert interno.saldo(pnz, prod, 'fundo') = 6 and interno.saldo(pnz, prod, 'frente') = 14, 'repetição com token não moveu';
  select count(*) into aut_depois from public.autorizacoes where acao = 'estoque.transferir';
  assert aut_depois = aut_antes, 'repetição não grava autorização nova';
  -- repetição sem token também devolve (a tela nem precisa pedir a senha outra vez)
  assert public.estoque_transferir(pnz, 'fundo', 'frente', itens, null, null, u4) = t4, 'repetição sem token';

  -- mas o token continua de uso único: com um uuid novo ele não vale
  begin
    perform public.estoque_transferir(pnz, 'fundo', 'frente', itens, null, tok, 'aaaaaaaa-0000-4000-8000-000000000005');
    raise exception 'token gasto devia recusar outra operação';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'token_usado', coalesce(h, sqlerrm);
  end;
  assert interno.saldo(pnz, prod, 'fundo') = 6, 'token gasto não moveu nada';
  raise notice 'ok transferir com token: repetição devolve a mesma transferência sem nova autorização; token gasto não vale para outra operação';
end $$;

-- 3) Entrada e saída: o mesmo uuid devolve o movimento já gravado.
select set_config('request.jwt.claims', json_build_object('sub', (select v from ctx where k = 'adm_auth'), 'role', 'authenticated')::text, true);

do $$
declare
  pnz uuid := (select v from ctx where k = 'pnz');
  prod uuid := (select v::uuid from ctx where k = 'prod');
  ue uuid := 'bbbbbbbb-0000-4000-8000-000000000001';
  us uuid := 'bbbbbbbb-0000-4000-8000-000000000002';
  m1 uuid; m1b uuid; m2 uuid; m2b uuid; m3 uuid; h text; fundo_antes integer := interno.saldo(pnz, prod, 'fundo');
begin
  m1 := public.estoque_entrada(pnz, prod, 'fundo', 5, 'compra_sem_nota', null, null, null, ue);
  assert interno.saldo(pnz, prod, 'fundo') = fundo_antes + 5, 'entrada somou 5';
  m1b := public.estoque_entrada(pnz, prod, 'fundo', 5, 'compra_sem_nota', null, null, null, ue);
  assert m1b = m1 and interno.saldo(pnz, prod, 'fundo') = fundo_antes + 5, 'entrada repetida devolve o mesmo movimento e não soma de novo';
  assert (select count(*) from public.estoque_movimentos where uuid_local = ue) = 1, 'um movimento de entrada';
  begin
    perform public.estoque_entrada(pnz, prod, 'frente', 5, 'compra_sem_nota', null, null, null, ue);
    raise exception 'devia recusar o uuid em outro local';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'uuid_local_em_uso', coalesce(h, sqlerrm);
  end;
  begin
    perform public.estoque_saida(pnz, prod, 'fundo', 5, 'perda_avaria', null, null, ue);
    raise exception 'devia recusar o uuid de entrada numa saída';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'uuid_local_em_uso', coalesce(h, sqlerrm);
  end;

  m2 := public.estoque_saida(pnz, prod, 'fundo', 3, 'perda_avaria', null, null, us);
  assert interno.saldo(pnz, prod, 'fundo') = fundo_antes + 2, 'saída tirou 3';
  m2b := public.estoque_saida(pnz, prod, 'fundo', 3, 'perda_avaria', null, null, us);
  assert m2b = m2 and interno.saldo(pnz, prod, 'fundo') = fundo_antes + 2, 'saída repetida devolve o mesmo movimento e não tira de novo';

  -- sem uuid continua como antes
  m3 := public.estoque_saida(pnz, prod, 'fundo', 1, 'perda_avaria');
  assert m3 <> m2 and interno.saldo(pnz, prod, 'fundo') = fundo_antes + 1, 'saída sem uuid segue como antes';
  assert (select uuid_local from public.estoque_movimentos where id = m3) is null, 'sem uuid grava nulo';
  raise notice 'ok entrada e saída: mesmo uuid devolve o movimento % sem mexer no saldo; uuid de outro tipo ou local é recusado', m1;
end $$;
rollback;
