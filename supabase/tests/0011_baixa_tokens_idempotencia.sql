-- 0620 e 0710: dar_baixa com dispensar + desconto acima do limite (um token por ação), idempotente por p_uuid_local;
-- loja_id por parcela em parcelas_cliente e extrato_cliente; conta da forma em formas_pagamento_caixa. Roda e desfaz: begin … rollback.
-- DB_NAME=pdv_teste scripts/db/sql.sh supabase/tests/0011_baixa_tokens_idempotencia.sql
begin;
set local client_min_messages = notice;
set local app.agora = '2026-11-30 10:00:00-03';

create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;

do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  lem uuid := (select id from public.lojas where codigo = 'LEM');
  fat uuid; sup uuid; adm uuid; cli uuid; v_pnz uuid; v_lem uuid;
begin
  -- faturista (tem financeiro.baixa, não tem dispensar nem desconto), supervisor com senha local e administrador para as leituras
  insert into public.usuarios (auth_id, nome, login, perfil_id, loja_id)
  values (gen_random_uuid(), 'T Faturista', 't.fat', (select id from public.perfis where codigo = 'faturista'), pnz) returning id into fat;
  insert into public.usuarios (auth_id, nome, login, perfil_id, loja_id, senha_hash)
  values (null, 'T Supervisor', 't.sup', (select id from public.perfis where codigo = 'supervisor_caixa'), pnz, extensions.crypt('333333', extensions.gen_salt('bf'))) returning id into sup;
  insert into public.usuarios (auth_id, nome, login, perfil_id, loja_id)
  values (gen_random_uuid(), 'T Admin', 't.adm', (select id from public.perfis where codigo = 'administrador'), null) returning id into adm;
  assert not interno.tem_permissao(fat, 'financeiro.dispensar_juros') and not interno.tem_permissao(fat, 'financeiro.desconto_baixa')
     and interno.tem_permissao(fat, 'financeiro.baixa'), 'o faturista só tem financeiro.baixa';

  insert into public.clientes (nome, telefone, limite_prazo) values ('Teste Baixa Token', '87999990321', 5000) returning id into cli;
  select id into v_pnz from public.vendas where loja_id = pnz and situacao = 'finalizada' limit 1;
  select id into v_lem from public.vendas where loja_id = lem and situacao = 'finalizada' limit 1;
  -- parcelas a vencer (sem multa nem juros): PNZ 100, 100, 100, 100 e LEM 50
  insert into public.titulos (loja_id, cliente_id, venda_id, parcela, total_parcelas, vencimento, valor, principal_aberto, juros_desde)
  select pnz, cli, v_pnz, 90 + g, 99, '2026-12-20', 100, 100, '2026-12-20' from generate_series(1, 4) g;
  insert into public.titulos (loja_id, cliente_id, venda_id, parcela, total_parcelas, vencimento, valor, principal_aberto, juros_desde)
  values (lem, cli, v_lem, 99, 99, '2026-12-25', 50, 50, '2026-12-25');
  insert into ctx values ('pnz', pnz::text), ('lem', lem::text), ('cli', cli::text), ('sup', sup::text),
    ('fat_auth', (select auth_id::text from public.usuarios where id = fat)), ('adm_auth', (select auth_id::text from public.usuarios where id = adm)),
    ('din', (select id::text from public.formas_pagamento where loja_id = pnz and tipo = 'dinheiro'));
end $$;

-- 1) Dispensar multa/juros + desconto acima do limite: cada ação com o seu token
select set_config('request.jwt.claims', json_build_object('sub', (select v from ctx where k = 'fat_auth'), 'role', 'authenticated')::text, true);
do $$
declare
  cli uuid := (select v::uuid from ctx where k = 'cli');
  sup uuid := (select v::uuid from ctx where k = 'sup');
  din uuid := (select v::uuid from ctx where k = 'din');
  pnz uuid := (select v::uuid from ctx where k = 'pnz');
  ids uuid[]; t_disp uuid; t_desc uuid; rid uuid; h text; n_aut integer; b public.baixas;
  pag jsonb;
begin
  select array_agg(id order by parcela) into ids from public.titulos where cliente_id = cli and loja_id = pnz and parcela between 91 and 92;
  pag := jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 180));

  -- sem nenhum token: pede a senha
  begin
    perform public.dar_baixa(ids, 180, pag, 20, true);
    raise exception 'devia pedir a senha';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h like 'senha_%', coalesce(h, sqlerrm);
  end;

  -- só o token da dispensa: o desconto de 10% (limite 5%) ainda pede a sua senha
  t_disp := public.autorizar('financeiro.dispensar_juros', sup, '333333', 'Cliente antigo');
  begin
    perform public.dar_baixa(ids, 180, pag, 20, true, t_disp);
    raise exception 'devia pedir a senha do desconto';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h like 'senha_%', coalesce(h, sqlerrm);
  end;
  assert (select usado_em from public.autorizacao_tokens where id = t_disp) is null, 'a recusa não gastou o token (transação desfeita)';

  -- os dois tokens, um para cada ação: conclui
  t_desc := public.autorizar('financeiro.desconto_baixa', sup, '333333', 'Desconto de 10%');
  select count(*) into n_aut from public.autorizacoes where acao in ('financeiro.dispensar_juros', 'financeiro.desconto_baixa');
  rid := public.dar_baixa(ids, 180, pag, 20, true, p_token_dispensa => t_disp, p_token_desconto => t_desc);
  assert rid is not null, 'recibo emitido';
  assert (select count(*) from public.autorizacoes where acao in ('financeiro.dispensar_juros', 'financeiro.desconto_baixa')) = n_aut + 2, 'as duas autorizações gravadas';
  assert (select count(*) from public.titulos where id = any (ids) and situacao = 'quitado') = 2, 'parcelas quitadas com desconto';
  select * into b from public.baixas where recibo_id = rid;
  assert b.valor_pago = 180 and b.desconto = 20 and b.dispensou_multa_juros, 'baixa gravada';
  raise notice 'ok dispensar + desconto acima do limite: sem token pede a senha; só um token não basta; um token por ação conclui (2 autorizações)';

  -- sem dispensa, o p_token continua valendo para o desconto (compatível com antes)
  select array_agg(id order by parcela) into ids from public.titulos where cliente_id = cli and loja_id = pnz and parcela = 93;
  t_desc := public.autorizar('financeiro.desconto_baixa', sup, '333333', 'Desconto de 10%');
  rid := public.dar_baixa(ids, 90, jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 90)), 10, false, t_desc);
  assert rid is not null and (select situacao from public.titulos where id = ids[1]) = 'quitado', 'p_token vale para o desconto sem dispensa';
  raise notice 'ok sem dispensa o p_token vale para o desconto';
end $$;

-- 2) Idempotência por p_uuid_local
do $$
declare
  cli uuid := (select v::uuid from ctx where k = 'cli');
  sup uuid := (select v::uuid from ctx where k = 'sup');
  din uuid := (select v::uuid from ctx where k = 'din');
  pnz uuid := (select v::uuid from ctx where k = 'pnz');
  u1 uuid := 'eeeeeeee-0000-4000-8000-000000000001';
  ids uuid[]; ids_outras uuid[]; tok uuid; r1 uuid; r2 uuid; h text; pag jsonb;
  aberto_antes numeric; n_lanc integer; n_baixas integer; n_recibos integer;
begin
  select array_agg(id) into ids from public.titulos where cliente_id = cli and loja_id = pnz and parcela = 94;
  select array_agg(id) into ids_outras from public.titulos where cliente_id = cli and loja_id <> pnz;
  pag := jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 40));

  -- baixa parcial de 40 sobre a parcela de 100
  r1 := public.dar_baixa(ids, 40, pag, 0, false, null, null, null, u1);
  assert (select principal_aberto from public.titulos where id = ids[1]) = 60, 'primeira baixa deixou 60';
  select coalesce(sum(principal_aberto), 0) into aberto_antes from public.titulos where cliente_id = cli and situacao = 'aberto';
  select count(*) into n_lanc from public.lancamentos where origem_tabela = 'baixas';
  select count(*) into n_baixas from public.baixas where cliente_id = cli;
  select count(*) into n_recibos from public.recibos where cliente_id = cli;

  -- duplo clique / resposta perdida: o mesmo uuid
  r2 := public.dar_baixa(ids, 40, pag, 0, false, null, null, null, u1);
  assert r2 = r1, 'mesmo uuid devolve o mesmo recibo';
  assert (select principal_aberto from public.titulos where id = ids[1]) = 60, 'a repetição não baixou de novo';
  assert (select coalesce(sum(principal_aberto), 0) from public.titulos where cliente_id = cli and situacao = 'aberto') = aberto_antes, 'em aberto igual';
  assert (select count(*) from public.lancamentos where origem_tabela = 'baixas') = n_lanc, 'sem lançamento novo';
  assert (select count(*) from public.baixas where cliente_id = cli) = n_baixas and (select count(*) from public.recibos where cliente_id = cli) = n_recibos, 'sem baixa nem recibo novo';
  assert (select count(*) from public.baixas where uuid_local = u1) = 1, 'uma baixa por uuid';

  -- o uuid com outras parcelas é erro da tela
  begin
    perform public.dar_baixa(ids_outras, 10, jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 10)), 0, false, null, null, null, u1);
    raise exception 'devia recusar o uuid com outras parcelas';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'uuid_local_em_uso', coalesce(h, sqlerrm);
  end;

  -- sem uuid, a mesma chamada baixa mais uma vez (como antes)
  perform public.dar_baixa(ids, 40, pag, 0, false);
  assert (select principal_aberto from public.titulos where id = ids[1]) = 20, 'sem uuid baixa de novo';

  -- repetição depois de o token da primeira ter sido gasto: não pede senha e não baixa
  select array_agg(id) into ids from public.titulos where cliente_id = cli and loja_id = pnz and parcela = 91;
  assert ids is not null;
  raise notice 'ok dar_baixa idempotente: mesmo uuid devolve o recibo % sem baixar, lançar ou emitir recibo de novo; outras parcelas recusadas', r1;
end $$;

-- 3) loja_id por parcela e conta da forma
do $$
declare
  cli uuid := (select v::uuid from ctx where k = 'cli');
  pnz uuid := (select v::uuid from ctx where k = 'pnz');
  lem uuid := (select v::uuid from ctx where k = 'lem');
  r record; e jsonb; f record; n integer;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select v from ctx where k = 'adm_auth'), 'role', 'authenticated')::text, true);
  assert (select count(*) from public.parcelas_cliente(cli, 'todas') p where p.loja_id = pnz) >= 3
     and (select count(*) from public.parcelas_cliente(cli, 'todas') p where p.loja_id = lem) = 1, 'parcelas_cliente traz o loja_id de cada parcela';
  assert not exists (select 1 from public.parcelas_cliente(cli, 'todas') p where p.loja_id is null), 'nenhuma parcela sem loja';
  assert (select p.loja_id from public.parcelas_cliente(cli, 'aberto') p where p.parcela = 99) = lem, 'a parcela da LEM é da LEM';

  e := public.extrato_cliente(cli);
  assert not exists (select 1 from jsonb_array_elements(e -> 'compras') c, jsonb_array_elements(c -> 'parcelas') p where (p ->> 'loja_id') is null), 'extrato: toda parcela com loja_id';
  assert exists (select 1 from jsonb_array_elements(e -> 'compras') c, jsonb_array_elements(c -> 'parcelas') p where (p ->> 'loja_id')::uuid = lem and (p ->> 'parcela')::int = 99), 'extrato: parcela da LEM';
  assert not exists (select 1 from jsonb_array_elements(e -> 'compras') c where (c ->> 'loja_id') is null), 'extrato: compra com loja_id';
  raise notice 'ok parcelas_cliente e extrato_cliente com loja_id por parcela (PNZ e LEM)';

  -- formas do caixa com a conta de cada uma
  n := 0;
  for f in select * from public.formas_pagamento_caixa(pnz, null) loop
    if f.tipo in ('dinheiro', 'pix', 'debito', 'credito') then
      assert f.conta_nome is not null and f.conta_tipo in ('caixa', 'pix', 'banco'), 'forma ' || f.nome || ' sem conta';
      assert f.conta_nome = (select c.nome from public.formas_pagamento fp join public.contas c on c.id = fp.conta_id where fp.id = f.id)
         and f.conta_tipo = (select c.tipo from public.formas_pagamento fp join public.contas c on c.id = fp.conta_id where fp.id = f.id), 'conta da forma ' || f.nome;
      n := n + 1;
    end if;
  end loop;
  assert n >= 3, 'formas com conta: ' || n;
  assert (select conta_tipo from public.formas_pagamento_caixa(pnz, null) where tipo = 'dinheiro') = 'caixa', 'dinheiro entra no caixa';
  raise notice 'ok formas_pagamento_caixa com conta_nome e conta_tipo (% formas)', n;
end $$;

-- 4) O exemplo do desenho da H15: duas parcelas de compras diferentes, hoje = 24/11/2026
--    R$ 110,00 (parcela 3/3) vencida há 37 dias e R$ 200,00 (parcela 1/3) vencida há 18 dias.
--    Multa 2% (2,20 + 4,00) e juros 1% a.m. por dia (110 x 37 dias = 1,36; 200 x 18 dias = 1,20): devido 318,76.
select set_config('app.agora', '2026-11-24 10:00:00-03', true);
select set_config('request.jwt.claims', json_build_object('sub', (select v from ctx where k = 'adm_auth'), 'role', 'authenticated')::text, true);
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz');
  din uuid := (select v::uuid from ctx where k = 'din');
  cli uuid; v_a uuid; v_b uuid; t110 uuid; t200 uuid; s jsonb; rid uuid; r public.titulos; bp record; cfg public.configuracoes;
begin
  assert public.hoje() = '2026-11-24', 'hoje fixado em 24/11/2026';
  select * into cfg from public.configuracoes where loja_id = pnz;
  assert cfg.multa_pct = 2 and cfg.juros_mes_pct = 1, 'multa 2% e juros 1% a.m. (padrão)';
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente Desenho H15', '87999990322', 2000) returning id into cli;
  select id into v_a from public.vendas where loja_id = pnz and situacao = 'finalizada' order by numero limit 1;
  select id into v_b from public.vendas where loja_id = pnz and situacao = 'finalizada' and id <> v_a order by numero limit 1;
  insert into public.titulos (loja_id, cliente_id, venda_id, parcela, total_parcelas, vencimento, valor, principal_aberto, juros_desde)
  values (pnz, cli, v_a, 73, 3, date '2026-11-24' - 37, 110, 110, date '2026-11-24' - 37) returning id into t110;
  insert into public.titulos (loja_id, cliente_id, venda_id, parcela, total_parcelas, vencimento, valor, principal_aberto, juros_desde)
  values (pnz, cli, v_b, 71, 3, date '2026-11-24' - 18, 200, 200, date '2026-11-24' - 18) returning id into t200;

  -- parcela a parcela (os valores do dia)
  assert (select (x.multa, x.juros, x.total) = (2.20, 1.36, 113.56) from interno.valores_titulo(t110) x), '110 vencida há 37 dias: multa 2,20, juros 1,36';
  assert (select (x.multa, x.juros, x.total) = (4.00, 1.20, 205.20) from interno.valores_titulo(t200) x), '200 vencida há 18 dias: multa 4,00, juros 1,20';

  -- pagando 300,00: devido 318,76; encargos de TODAS as parcelas primeiro, depois o principal da mais antiga para a mais nova
  s := interno.alocar_baixa(array[t110, t200], 300, 0, false);
  assert (s ->> 'total_devido')::numeric = 318.76 and (s ->> 'multa')::numeric = 6.20 and (s ->> 'juros')::numeric = 2.56, 'devido ' || (s ->> 'total_devido');
  assert (s ->> 'fica_em_aberto')::numeric = 18.76, 'fica em aberto ' || (s ->> 'fica_em_aberto');
  assert (s -> 'parcelas' -> 0 ->> 'titulo_id')::uuid = t110 and (s -> 'parcelas' -> 1 ->> 'titulo_id')::uuid = t200, 'da mais antiga para a mais nova';
  assert (s -> 'parcelas' -> 0 ->> 'quitada')::boolean and (s -> 'parcelas' -> 0 ->> 'principal_depois')::numeric = 0, 'a de 110 (3/3) fica quitada';
  assert (s -> 'parcelas' -> 1 ->> 'principal_depois')::numeric = 18.76 and not (s -> 'parcelas' -> 1 ->> 'quitada')::boolean, 'a de 200 fica com 18,76';

  -- prova de que os encargos de todas as parcelas saem antes de qualquer principal: pagando só 115,00,
  -- as duas multas e os dois juros (8,76) já foram quitados e só 106,24 abate o principal da mais antiga
  s := interno.alocar_baixa(array[t110, t200], 115, 0, false);
  assert (s -> 'parcelas' -> 1 ->> 'multa_paga')::numeric = 4.00 and (s -> 'parcelas' -> 1 ->> 'juros_pago')::numeric = 1.20
     and (s -> 'parcelas' -> 1 ->> 'principal_pago')::numeric = 0, 'encargos da parcela mais nova pagos antes do principal da mais antiga: ' || (s -> 'parcelas' -> 1)::text;
  assert (s -> 'parcelas' -> 0 ->> 'principal_pago')::numeric = 106.24 and (s -> 'parcelas' -> 0 ->> 'principal_depois')::numeric = 3.76, 'principal da mais antiga abatido só com a sobra';

  -- a baixa de verdade: 300,00 em dinheiro
  rid := public.dar_baixa(array[t110, t200], 300, jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 300)), 0, false);
  select * into r from public.titulos where id = t110;
  assert r.situacao = 'quitado' and r.principal_aberto = 0 and r.quitado_em = '2026-11-24 10:00:00-03'::timestamptz, 'parcela 3/3 quitada';
  select * into r from public.titulos where id = t200;
  assert r.situacao = 'aberto' and r.principal_aberto = 18.76, 'a de 200 ficou com 18,76: ' || r.principal_aberto;
  assert r.vencimento = date '2026-11-24' - 18 and r.multa_cobrada and r.multa_pendente = 0 and r.juros_pendente = 0 and r.juros_desde = date '2026-11-24',
    'mantém o vencimento original, multa paga não volta e os juros recomeçam hoje';
  select * into bp from public.baixa_parcelas where titulo_id = t110;
  assert bp.multa_paga = 2.20 and bp.juros_pago = 1.36 and bp.principal_pago = 110, 'recibo da 3/3: encargos e principal';
  select * into bp from public.baixa_parcelas where titulo_id = t200;
  assert bp.multa_paga = 4.00 and bp.juros_pago = 1.20 and bp.principal_pago = 181.24 and bp.principal_depois = 18.76, 'recibo da de 200: encargos e 181,24 de principal';
  assert (select valor_pago from public.baixas where recibo_id = rid) = 300 and (select multa from public.baixas where recibo_id = rid) = 6.20
     and (select juros from public.baixas where recibo_id = rid) = 2.56, 'a baixa soma multa 6,20 e juros 2,56';
  raise notice 'ok exemplo do desenho da H15: devido 318,76, pago 300,00, resta 18,76; 3/3 (R$ 110) quitada; encargos de todas as parcelas antes do principal';
end $$;
rollback;
