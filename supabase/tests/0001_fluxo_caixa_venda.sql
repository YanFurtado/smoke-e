-- Teste de fumaça das RPCs principais (BD-02 a BD-06). Roda e desfaz: begin … rollback.
-- scripts/db/sql.sh supabase/tests/0001_fluxo_caixa_venda.sql
-- Usuários e produto criados aqui só existem dentro da transação.
begin;
set local client_min_messages = notice;
set local app.agora = '2026-11-30 10:00:00-03';

create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;

do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  t1 uuid := (select id from public.terminais where loja_id = (select id from public.lojas where codigo = 'PNZ') and numero = 1);
  adm uuid; op uuid; sup uuid;
begin
  insert into public.usuarios (auth_id, nome, login, perfil_id, loja_id, senha_hash)
  values (gen_random_uuid(), 'T Admin', 't.admin', (select id from public.perfis where codigo = 'administrador'), null, extensions.crypt('111111', extensions.gen_salt('bf')))
  returning id into adm;
  insert into public.usuarios (auth_id, nome, login, perfil_id, loja_id, terminal_fixo_id, senha_hash)
  values (null, 'T Operador', 't.op', (select id from public.perfis where codigo = 'operador_caixa'), pnz, t1, extensions.crypt('222222', extensions.gen_salt('bf')))
  returning id into op;
  insert into public.usuarios (auth_id, nome, login, perfil_id, loja_id, senha_hash)
  values (null, 'T Supervisor', 't.sup', (select id from public.perfis where codigo = 'supervisor_caixa'), pnz, extensions.crypt('333333', extensions.gen_salt('bf')))
  returning id into sup;
  -- operador e supervisor sem conta no Auth: a senha conferida é a local (0995). A sessão do teste é a do admin.
  update public.terminais set usuario_fixo_id = op where id = t1;
  update public.caixas set fechado_em = public.agora() where terminal_id = t1 and fechado_em is null;  -- caixa do seed, se houver
  update public.vendas set situacao = 'cancelada' where terminal_id = t1 and situacao = 'aberta';
  -- segundo operador, com sessão (auth_id) e sem a permissão de desconto: é quem vende no teste
  insert into public.usuarios (auth_id, nome, login, perfil_id, loja_id) values (gen_random_uuid(), 'T Operador 2', 't.op2',
    (select id from public.perfis where codigo = 'operador_caixa'), pnz);
  insert into ctx values ('op2_auth', (select auth_id from public.usuarios where login = 't.op2'));
  insert into ctx values ('pnz', pnz), ('t1', t1), ('adm', adm), ('op', op), ('sup', sup),
    ('adm_auth', (select auth_id from public.usuarios where id = adm));
end $$;

-- Como administrador: produto e estoque
select set_config('request.jwt.claims', json_build_object('sub', (select v from ctx where k = 'adm_auth'), 'role', 'authenticated')::text, true);
-- (roda como postgres com o JWT simulado; os grants de authenticated são conferidos à parte)

do $$
declare
  pnz uuid := (select v from ctx where k = 'pnz');
  prod uuid;
begin
  prod := public.salvar_produto(null, jsonb_build_object('descricao', 'Teste Seda Fumaça', 'custo', 2.50, 'preco_venda', 5.00,
          'codigo_barras', public.gerar_codigo_barras(), 'ncm', '48131000', 'csosn', '102', 'cfop', '5102',
          'estoque_inicial', 10, 'local_inicial', 'fundo', 'minimo_frente', 3), pnz);
  perform public.estoque_transferir(pnz, 'fundo', 'frente', jsonb_build_array(jsonb_build_object('produto_id', prod, 'quantidade', 6)));
  insert into ctx values ('prod', prod);
  assert interno.saldo(pnz, prod, 'frente') = 6 and interno.saldo(pnz, prod, 'fundo') = 4, 'transferência';
  begin
    perform public.salvar_produto(null, jsonb_build_object('descricao', 'Cigarro sem CEST', 'custo', 5, 'preco_venda', 10, 'ncm', '24022000'), pnz);
    raise exception 'devia recusar NCM 2402 sem CEST';
  exception when others then
    assert sqlerrm = 'Cigarro, charuto e fumo (NCM 2402 e 2403) exigem CEST', sqlerrm;
  end;
  raise notice 'ok produto, estoque inicial no fundo, transferência e P5';
end $$;

-- Ainda como administrador (sessão do terminal): abre o caixa do usuário fixo com a senha dele, vende, desconto, fecha
do $$
declare
  pnz uuid := (select v from ctx where k = 'pnz');
  t1 uuid := (select v from ctx where k = 't1');
  prod uuid := (select v from ctx where k = 'prod');
  sup uuid := (select v from ctx where k = 'sup');
  cx uuid; v1 uuid; v2 uuid; r record; tok uuid; dinheiro uuid; li record;
  msg text;
begin
  begin
    perform public.abrir_caixa(t1, '000000', 100);
    raise exception 'devia recusar senha';
  exception when others then
    assert sqlerrm = 'Senha incorreta', sqlerrm;
  end;
  cx := public.abrir_caixa(t1, '222222', 100);
  raise notice 'ok abrir_caixa (Senha incorreta recusada)';
  perform set_config('request.jwt.claims', json_build_object('sub', (select v from ctx where k = 'op2_auth'), 'role', 'authenticated')::text, true);

  v1 := public.abrir_venda(t1, 'dav');
  assert public.abrir_venda(t1, 'dav') = v1, 'venda vazia reaproveitada';
  select * into li from public.lancar_item(v1, prod, 2);
  assert public.disponivel_frente(prod, pnz) = 4, 'reserva entre terminais';
  begin
    perform public.lancar_item(v1, prod, 5);
    raise exception 'devia recusar estoque';
  exception when others then
    assert sqlerrm like 'Só há 4 disponível na frente de loja', sqlerrm;
  end;
  select * into li from public.lancar_item(v1, prod, 1);
  assert li.alerta_estoque = 'Teste Seda Fumaça ficou com 3 na frente · mínimo 3', coalesce(li.alerta_estoque, 'sem alerta');
  raise notice 'ok lançar item, reserva, recusa sem estoque e alerta P14';

  -- fechar com venda em andamento
  begin
    perform public.fechar_caixa(cx);
    raise exception 'devia recusar fechar';
  exception when others then
    assert sqlerrm = 'Há venda em andamento', sqlerrm;
  end;

  select id into dinheiro from public.formas_pagamento where loja_id = pnz and tipo = 'dinheiro';
  -- desconto de 10% sem senha: recusa
  begin
    perform public.finalizar_venda(v1, jsonb_build_array(jsonb_build_object('forma_id', dinheiro, 'valor', 20)), 1.50);
    raise exception 'devia pedir senha';
  exception when others then
    assert sqlerrm = 'Esta função pede a senha do supervisor', sqlerrm;
  end;
  tok := public.autorizar('venda.desconto_acima_limite', sup, '333333', 'Desconto de 10%');
  select * into r from public.finalizar_venda(v1, jsonb_build_array(jsonb_build_object('forma_id', dinheiro, 'valor', 20)), 1.50, 0, null, tok);
  assert r.total = 13.50 and r.troco = 6.50 and r.numero is not null, format('total %s troco %s', r.total, r.troco);
  assert interno.saldo(pnz, prod, 'frente') = 3, 'baixa da frente';
  assert exists (select 1 from public.autorizacoes a where a.registro_id = v1 and a.autorizador_id = sup and not a.direto), 'autorizacoes';
  begin
    perform public.autorizar('venda.desconto_acima_limite', sup, '999999');
    raise exception 'devia recusar';
  exception when others then
    assert sqlerrm = 'Senha incorreta', sqlerrm;
  end;
  raise notice 'ok finalizar_venda DAV % com token (total 13,50, troco 6,50), autorizacoes gravada', r.numero;

  msg := (public.resumo_caixa(cx) ->> 'dinheiro_gaveta');
  assert msg::numeric = 113.50, 'gaveta ' || msg;
  perform public.sangria(cx, 50, 'Depósito');
  assert (public.resumo_caixa(cx) ->> 'dinheiro_gaveta')::numeric = 63.50, 'gaveta depois da sangria';
  perform public.fechar_caixa(cx);
  assert (select fechado_em is not null from public.caixas where id = cx), 'fechado';
  raise notice 'ok resumo (gaveta 113,50 → 63,50 após sangria) e fechar_caixa';
end $$;

-- Prazo: exemplo da especificação (devido R$ 318,76, pago R$ 300,00 → R$ 18,76 em aberto)
reset role;
do $$
declare
  pnz uuid := (select v from ctx where k = 'pnz');
  cli uuid; vid uuid; tid uuid; s jsonb;
begin
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente Prazo Teste', '87999990000', 1000) returning id into cli;
  insert into public.vendas (loja_id, tipo, situacao, numero, serie, cliente_id, total, finalizada_em)
  values (pnz, 'dav', 'finalizada', 999999, 0, cli, 300, '2026-07-01') returning id into vid;
  -- vencimento 25/07/2026; multa 2% = 6,00; juros 1% a.m. ao dia sobre 300 = 0,10/dia → 127,6 dias ≈ não exato;
  -- usamos juros_pendente para chegar no total do exemplo
  insert into public.titulos (loja_id, cliente_id, venda_id, parcela, total_parcelas, vencimento, valor, principal_aberto, juros_desde, juros_pendente)
  values (pnz, cli, vid, 1, 1, '2026-11-29', 300, 300, '2026-11-30', 12.76) returning id into tid;
  s := interno.alocar_baixa(array[tid], 300, 0, false);
  assert (s ->> 'total_devido')::numeric = 318.76, 'devido ' || (s ->> 'total_devido');
  assert (s -> 'parcelas' -> 0 ->> 'principal_depois')::numeric = 18.76, 'resta ' || (s -> 'parcelas' -> 0 ->> 'principal_depois');
  raise notice 'ok baixa parcial do exemplo: devido 318,76, pago 300,00 → 18,76 em aberto';
end $$;

-- Numeração concorrente é testada no pdv_teste (duas sessões). Aqui só a ordem dentro da transação.
select 'numeracao_dav_pnz' as k, ultimo from public.numeracoes where tipo = 'dav' and loja_id = (select id from public.lojas where codigo = 'PNZ');
rollback;
