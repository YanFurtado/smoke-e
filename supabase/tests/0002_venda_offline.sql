-- registrar_venda_offline: cria e finaliza, idempotente, frente insuficiente vira falta, caixa fechado vai para pendências.
-- Precisa dos dados de teste (usuário arthur, caixa do PNZ Terminal 01 aberto). Roda e desfaz.
begin;
set local client_min_messages = notice;
select set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = 'arthur'), 'role', 'authenticated')::text, true);

do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  t1 uuid := (select id from public.terminais where loja_id = (select id from public.lojas where codigo = 'PNZ') and numero = 1);
  t2 uuid := (select id from public.terminais where loja_id = (select id from public.lojas where codigo = 'PNZ') and numero = 2);
  prod uuid; frente int; din uuid; pz uuid; u uuid := gen_random_uuid(); r record; payload jsonb;
begin
  select s.produto_id, s.quantidade into prod, frente from public.estoque_saldos s join public.produtos p on p.id = s.produto_id
  where s.loja_id = pnz and s.local = 'frente' and s.quantidade between 1 and 40 and p.preco_venda < 50 order by s.quantidade limit 1;
  select id into din from public.formas_pagamento where loja_id = pnz and tipo = 'dinheiro';
  select id into pz from public.formas_pagamento where loja_id = pnz and tipo = 'prazo';
  payload := jsonb_build_object('uuid_local', u, 'terminal_id', t1, 'tipo', 'dav', 'criada_em_local', '2026-11-30T09:00:00-03:00', 'origem_offline', true,
    'itens', jsonb_build_array(jsonb_build_object('produto_id', prod, 'quantidade', frente + 2, 'preco_unitario', 1.00)),
    'pagamentos', jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', frente + 2)));
  select * into r from public.registrar_venda_offline(payload);
  assert r.numero is not null and not r.duplicada and not r.pendente, coalesce(r.erro, 'sem número');
  assert interno.saldo(pnz, prod, 'frente') = 0, 'frente zerada';
  assert (select quantidade_faltante from public.estoque_faltas_offline where venda_id = r.venda_id) = 2, 'falta de 2';
  select * into r from public.registrar_venda_offline(payload);
  assert r.duplicada, 'idempotente';
  raise notice 'ok venda offline DAV %, falta gravada e reenvio duplicado', r.numero;

  select * into r from public.registrar_venda_offline(jsonb_build_object('uuid_local', gen_random_uuid(), 'terminal_id', t1,
    'itens', jsonb_build_array(jsonb_build_object('produto_id', prod, 'quantidade', 1)), 'pagamentos', jsonb_build_array(jsonb_build_object('forma_id', pz, 'valor', 1))));
  assert r.pendente and r.erro = 'Venda offline não aceita PRAZO nem crédito do cliente', r.erro;

  update public.caixas set fechado_em = public.agora() where terminal_id = t2 and fechado_em is null;
  select * into r from public.registrar_venda_offline(jsonb_build_object('uuid_local', gen_random_uuid(), 'terminal_id', t2,
    'itens', jsonb_build_array(jsonb_build_object('produto_id', prod, 'quantidade', 1)), 'pagamentos', jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 5))));
  assert r.pendente and r.erro = 'Caixa já fechado: venda offline pendente de decisão', r.erro;
  assert (select count(*) from public.vendas_offline_pendentes) >= 2, 'pendências gravadas';
  raise notice 'ok recusas (PRAZO, caixa fechado) gravadas em vendas_offline_pendentes';
end $$;
rollback;
