-- 0610: ficha_prazo (H14): limite, em aberto e vencido somando todas as lojas, bloqueios e disponível calculado no servidor.
-- Precisa dos dados de teste. Roda e desfaz: begin … rollback.
-- DB_NAME=pdv_teste scripts/db/sql.sh supabase/tests/0007_ficha_prazo.sql
begin;
set local client_min_messages = notice;
set local app.agora = '2026-11-30 10:00:00-03';   -- hoje = 30/11/2026

do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  lem uuid := (select id from public.lojas where codigo = 'LEM');
  cli uuid; v_pnz uuid; v_lem uuid; f jsonb; h text; tit_quitado uuid;
begin
  -- cliente novo, limite R$ 1.000,00, com dívida nas duas lojas
  insert into public.clientes (nome, telefone, limite_prazo) values ('Teste Ficha Prazo', '87999990123', 1000) returning id into cli;
  select id into v_pnz from public.vendas where loja_id = pnz and situacao = 'finalizada' limit 1;
  select id into v_lem from public.vendas where loja_id = lem and situacao = 'finalizada' limit 1;
  assert v_pnz is not null and v_lem is not null, 'dados de teste: precisa de venda finalizada nas duas lojas';
  insert into public.titulos (loja_id, cliente_id, venda_id, parcela, total_parcelas, vencimento, valor, principal_aberto, juros_desde) values
    (pnz, cli, v_pnz, 98, 99, '2026-11-20', 300, 300, '2026-11-20'),   -- PNZ, vencida há 10 dias
    (pnz, cli, v_pnz, 99, 99, '2026-12-20', 100, 100, '2026-12-20'),   -- PNZ, a vencer
    (lem, cli, v_lem, 99, 99, '2026-12-25', 200, 200, '2026-12-25');   -- LEM, a vencer
  insert into public.titulos (loja_id, cliente_id, venda_id, parcela, total_parcelas, vencimento, valor, principal_aberto, juros_desde, situacao, quitado_em)
  values (lem, cli, v_lem, 98, 99, '2026-10-01', 500, 0, '2026-10-01', 'quitado', public.agora())
  returning id into tit_quitado;   -- quitado não conta

  -- administrador (as duas lojas)
  perform set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = 'admin.teste'), 'role', 'authenticated')::text, true);
  f := public.ficha_prazo(cli);
  assert (f ->> 'limite')::numeric = 1000, 'limite: ' || f::text;
  assert (f ->> 'em_aberto')::numeric = 600, 'em aberto soma PNZ (300+100) e LEM (200): ' || f::text;
  assert (f ->> 'vencido')::numeric = 300, 'vencido só a parcela de 20/11: ' || f::text;
  assert (f ->> 'disponivel')::numeric = 400, 'disponível = 1000 - 600: ' || f::text;
  assert not (f ->> 'bloqueado')::boolean and f ->> 'situacao' = 'em_atraso', 'situação em atraso: ' || f::text;
  assert f ->> 'nome' = 'Teste Ficha Prazo' and f ->> 'cliente_id' = cli::text, 'identifica o cliente';
  raise notice 'ok ficha_prazo com dívida nas duas lojas: limite 1000, em aberto 600 (PNZ 400 + LEM 200), vencido 300, disponível 400';

  -- usuário de uma loja só (faturista PNZ, tem financeiro.receber_ver) vê o total das duas: o limite é do cliente
  perform set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = 'faturista'), 'role', 'authenticated')::text, true);
  f := public.ficha_prazo(cli);
  assert (f ->> 'em_aberto')::numeric = 600 and (f ->> 'disponivel')::numeric = 400, 'quem só vê a PNZ recebe o total das duas lojas: ' || f::text;
  raise notice 'ok usuário da PNZ vê o total das duas lojas (em aberto 600, disponível 400)';

  -- mesma conta que a venda a prazo confere (finalizar_venda): em aberto + valor <= limite
  assert (select coalesce(sum(ti.principal_aberto), 0) from public.titulos ti where ti.cliente_id = cli and ti.situacao = 'aberto') = (f ->> 'em_aberto')::numeric,
    'em aberto igual ao da conferência do limite na venda';

  -- sem a permissão (operador): recusa
  perform set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = 'arthur'), 'role', 'authenticated')::text, true);
  begin
    perform public.ficha_prazo(cli);
    raise exception 'operador devia ser recusado';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'sem_permissao', coalesce(h, sqlerrm);
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = 'admin.teste'), 'role', 'authenticated')::text, true);

  -- bloqueado para prazo: disponível zera, o resto continua igual
  update public.clientes set bloqueado_prazo = true where id = cli;
  f := public.ficha_prazo(cli);
  assert (f ->> 'disponivel')::numeric = 0 and (f ->> 'bloqueado')::boolean and (f ->> 'bloqueado_prazo')::boolean and not (f ->> 'bloqueado_vendas')::boolean
    and f ->> 'situacao' = 'bloqueado', 'bloqueio a prazo: ' || f::text;
  assert (f ->> 'em_aberto')::numeric = 600 and (f ->> 'vencido')::numeric = 300 and (f ->> 'limite')::numeric = 1000, 'bloqueio não muda os números';
  raise notice 'ok bloqueado para prazo: disponível 0, em aberto e vencido iguais';

  -- vendas bloqueadas (a venda recusa qualquer forma): também zera o disponível
  update public.clientes set bloqueado_prazo = false, bloqueado = true where id = cli;
  f := public.ficha_prazo(cli);
  assert (f ->> 'disponivel')::numeric = 0 and (f ->> 'bloqueado')::boolean and (f ->> 'bloqueado_vendas')::boolean and not (f ->> 'bloqueado_prazo')::boolean,
    'vendas bloqueadas: ' || f::text;
  update public.clientes set bloqueado = false where id = cli;
  assert (public.ficha_prazo(cli) ->> 'disponivel')::numeric = 400, 'desbloqueado volta a 400';

  -- dívida acima do limite (limite reduzido depois): disponível nunca negativo
  update public.clientes set limite_prazo = 500 where id = cli;
  f := public.ficha_prazo(cli);
  assert (f ->> 'disponivel')::numeric = 0 and not (f ->> 'bloqueado')::boolean, 'acima do limite: disponível 0 sem bloqueio: ' || f::text;

  -- tudo quitado: sem vencido, em dia, disponível = limite
  update public.titulos set principal_aberto = 0, situacao = 'quitado', quitado_em = public.agora() where cliente_id = cli and situacao = 'aberto';
  f := public.ficha_prazo(cli);
  assert (f ->> 'em_aberto')::numeric = 0 and (f ->> 'vencido')::numeric = 0 and (f ->> 'disponivel')::numeric = 500 and f ->> 'situacao' = 'em_dia',
    'quitado: ' || f::text;
  raise notice 'ok vendas bloqueadas zeram o disponível; acima do limite fica 0 (nunca negativo); quitado volta ao limite inteiro';

  -- cliente inexistente
  begin
    perform public.ficha_prazo(gen_random_uuid());
    raise exception 'devia recusar cliente inexistente';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'cliente_inexistente', coalesce(h, sqlerrm);
  end;

  -- acesso: logado sim, anon não
  assert has_function_privilege('authenticated', 'public.ficha_prazo(uuid)', 'execute'), 'authenticated executa';
  assert not has_function_privilege('anon', 'public.ficha_prazo(uuid)', 'execute'), 'anon não executa';
  raise notice 'ok ficha_prazo: sem permissão e cliente inexistente recusados; só logado executa';
end $$;
rollback;
