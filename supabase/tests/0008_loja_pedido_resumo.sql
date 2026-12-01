-- 0940/0941: loja_criar_pedido devolve o que o servidor gravou (criado_em, subtotal, descontos, taxa e itens) e a repetição por uuid_local
-- devolve o mesmo; troco menor que o total é recusado; loja_pedido_por_uuid devolve o pedido já criado. Precisa dos dados de teste. Roda e desfaz: begin … rollback.
-- DB_NAME=pdv_teste scripts/db/sql.sh supabase/tests/0008_loja_pedido_resumo.sql
begin;
set local client_min_messages = notice;
set local app.agora = '2026-11-30 10:00:00-03';

do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  a record; b record; r record; r2 record; r3 record; ps public.pedidos_site; cfg public.loja_config; h text; n_antes integer; reservado_b integer;
  pedido jsonb; reservado_a integer; soma numeric; n_itens integer;
  uid uuid := 'cccccccc-0000-4000-8000-000000000001';
  uid2 uuid := 'cccccccc-0000-4000-8000-000000000002';
  uid3 uuid := 'cccccccc-0000-4000-8000-000000000003';
begin
  select * into cfg from public.loja_config where loja_id = pnz;
  -- dois produtos do site com estoque na frente (sem 3 por 2, para a conta ficar simples)
  select p.id, p.descricao, p.preco_venda into a from public.produtos p join public.estoque_saldos s on s.produto_id = p.id and s.loja_id = pnz and s.local = 'frente'
  where p.ativo and p.visivel_site and not p.site_promocao and s.quantidade - interno.reservado(pnz, p.id) >= 3 order by p.id limit 1;
  select p.id, p.descricao, p.preco_venda into b from public.produtos p join public.estoque_saldos s on s.produto_id = p.id and s.loja_id = pnz and s.local = 'frente'
  where p.ativo and p.visivel_site and not p.site_promocao and p.id <> a.id and s.quantidade - interno.reservado(pnz, p.id) >= 3 order by p.id limit 1;
  assert a.id is not null and b.id is not null, 'dados de teste: precisa de dois produtos do site com estoque na PNZ';

  -- o cliente manda preço falso: o servidor ignora e grava o do cadastro
  pedido := jsonb_build_object(
    'itens', jsonb_build_array(jsonb_build_object('produto_id', a.id, 'quantidade', 2, 'preco_unitario', 0.01), jsonb_build_object('produto_id', b.id, 'quantidade', 1)),
    'cliente', jsonb_build_object('nome', 'Teste Resumo Pedido', 'whatsapp', '87999990002', 'nascimento', '1990-01-01'),
    'entrega', jsonb_build_object('tipo', 'entrega', 'bairro', 'Centro', 'rua', 'Rua Teste', 'numero', '10'),
    'pagamento', jsonb_build_object('forma', 'pix'), 'uuid_local', uid);

  select * into r from public.loja_criar_pedido('PNZ', pedido);
  select * into ps from public.pedidos_site where id = r.pedido_id;

  -- criado_em é a hora do servidor
  assert r.criado_em = '2026-11-30 10:00:00-03'::timestamptz and r.criado_em = ps.criado_em, 'criado_em = hora do servidor: ' || r.criado_em::text;

  -- itens, totais e taxa são os gravados
  n_itens := jsonb_array_length(r.itens);
  assert n_itens = 2, 'dois itens: ' || r.itens::text;
  assert (select count(*) from public.venda_itens where venda_id = ps.venda_id and not cancelado) = n_itens, 'mesmos itens da venda';
  assert exists (select 1 from jsonb_array_elements(r.itens) i where (i ->> 'produto_id')::uuid = a.id and (i ->> 'quantidade')::int = 2
                   and (i ->> 'preco_unitario')::numeric = a.preco_venda and (i ->> 'total')::numeric = a.preco_venda * 2 and i ->> 'descricao' = a.descricao),
    'item A com o preço do cadastro, não o do cliente: ' || r.itens::text;
  assert exists (select 1 from jsonb_array_elements(r.itens) i where (i ->> 'produto_id')::uuid = b.id and (i ->> 'quantidade')::int = 1
                   and (i ->> 'preco_unitario')::numeric = b.preco_venda and (i ->> 'total')::numeric = b.preco_venda), 'item B';
  select coalesce(sum((i ->> 'total')::numeric), 0) into soma from jsonb_array_elements(r.itens) i;
  assert r.subtotal = soma and r.subtotal = a.preco_venda * 2 + b.preco_venda and r.subtotal = ps.subtotal, format('subtotal = soma dos itens (%s)', r.subtotal);
  assert r.desconto_pix = round(r.subtotal * cfg.desconto_pix_pct / 100, 2) and r.desconto_pix = ps.desconto_pix and r.desconto_pix > 0, 'desconto Pix do servidor';
  assert r.desconto_promocao = 0, 'sem 3 por 2';
  assert r.taxa_entrega = (select b2.taxa from public.bairros_entrega b2 where b2.loja_id = pnz and b2.nome = 'Centro') and r.taxa_entrega = ps.taxa_entrega,
    'taxa de entrega do bairro';
  assert r.total = r.subtotal - r.desconto_promocao - r.desconto_pix + r.taxa_entrega and r.total = ps.total, 'total fecha com os componentes';
  assert r.codigo = ps.codigo and r.mensagem_whatsapp like '%' || r.codigo || '%', 'código e mensagem';
  raise notice 'ok pedido novo: criado_em %, % itens, subtotal %, Pix -%, taxa %, total % (preço do cadastro, não o do cliente)',
    r.criado_em, n_itens, r.subtotal, r.desconto_pix, r.taxa_entrega, r.total;

  -- repetição pelo mesmo uuid_local: o mesmo pedido, com os mesmos campos, sem reservar de novo
  reservado_a := interno.reservado(pnz, a.id);
  perform set_config('app.agora', '2026-11-30 10:05:00-03', true);   -- passa o tempo: criado_em não pode mudar
  select * into r2 from public.loja_criar_pedido('PNZ', pedido);
  assert r2.pedido_id = r.pedido_id and r2.codigo = r.codigo and r2.total = r.total, 'mesmo pedido';
  assert r2.criado_em = r.criado_em and r2.subtotal = r.subtotal and r2.desconto_promocao = r.desconto_promocao and r2.desconto_pix = r.desconto_pix
    and r2.taxa_entrega = r.taxa_entrega, 'mesmos valores gravados';
  assert r2.itens = r.itens, 'mesmos itens';
  assert r2.mensagem_whatsapp = r.mensagem_whatsapp and r2.whatsapp_loja is not distinct from r.whatsapp_loja, 'mesma mensagem';
  assert interno.reservado(pnz, a.id) = reservado_a, 'repetição não reservou de novo';
  assert (select count(*) from public.pedidos_site where uuid_local = uid) = 1, 'um pedido só';
  raise notice 'ok repetição por uuid_local devolve o mesmo pedido, criado_em e itens, sem reservar de novo';

  -- retirada sem taxa; pedido sem uuid
  select * into r2 from public.loja_criar_pedido('PNZ', jsonb_build_object(
    'itens', jsonb_build_array(jsonb_build_object('produto_id', a.id, 'quantidade', 1)),
    'cliente', jsonb_build_object('nome', 'Teste Retirada Pedido', 'whatsapp', '87999990003', 'nascimento', '1990-01-01'),
    'entrega', jsonb_build_object('tipo', 'retirada'), 'pagamento', jsonb_build_object('forma', 'dinheiro')));
  assert r2.taxa_entrega = 0 and r2.desconto_pix = 0 and r2.total = a.preco_venda and r2.criado_em = '2026-11-30 10:05:00-03'::timestamptz
    and jsonb_array_length(r2.itens) = 1, format('retirada em dinheiro: total %s', r2.total);
  raise notice 'ok retirada em dinheiro: sem taxa nem desconto, total = preço do produto';

  -- loja_pedido_por_uuid: o pedido já criado, com os mesmos campos (a E12 consulta antes de criar de novo)
  select * into r3 from public.loja_pedido_por_uuid(uid);
  assert r3.pedido_id = r.pedido_id and r3.codigo = r.codigo and r3.total = r.total and r3.criado_em = r.criado_em and r3.itens = r.itens
    and r3.subtotal = r.subtotal and r3.desconto_pix = r.desconto_pix and r3.taxa_entrega = r.taxa_entrega and r3.mensagem_whatsapp = r.mensagem_whatsapp,
    'loja_pedido_por_uuid devolve o pedido criado';
  assert not exists (select 1 from public.loja_pedido_por_uuid('cccccccc-0000-4000-8000-0000000000ff')), 'uuid que não existe: nenhuma linha';
  assert not exists (select 1 from public.loja_pedido_por_uuid(null)), 'uuid nulo: nenhuma linha';
  -- o cliente mudou o carrinho depois de perder a resposta: o mesmo uuid com outros itens é recusado (0872), não gera outro pedido
  begin
    perform public.loja_criar_pedido('PNZ', jsonb_set(pedido, '{itens}', jsonb_build_array(jsonb_build_object('produto_id', b.id, 'quantidade', 3))));
    raise exception 'devia recusar o uuid com outros itens';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'uuid_local_em_uso', coalesce(h, sqlerrm);
  end;
  assert (select count(*) from public.pedidos_site where uuid_local = uid) = 1, 'segue um pedido só';
  raise notice 'ok loja_pedido_por_uuid: devolve o pedido criado (código %), vazio para uuid desconhecido ou nulo', r.codigo;

  -- troco: menor que o total é recusado e não deixa pedido nem reserva; igual ou maior passa e fica gravado
  select count(*) into n_antes from public.pedidos_site; reservado_b := interno.reservado(pnz, b.id);
  begin
    perform public.loja_criar_pedido('PNZ', jsonb_build_object(
      'itens', jsonb_build_array(jsonb_build_object('produto_id', b.id, 'quantidade', 1)),
      'cliente', jsonb_build_object('nome', 'Teste Troco Curto', 'whatsapp', '87999990004', 'nascimento', '1990-01-01'),
      'entrega', jsonb_build_object('tipo', 'retirada'), 'pagamento', jsonb_build_object('forma', 'dinheiro', 'troco_para', b.preco_venda - 0.01), 'uuid_local', uid2));
    raise exception 'troco menor que o total devia ser recusado';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'troco_insuficiente', coalesce(h, sqlerrm);
    assert sqlerrm like 'O troco precisa ser para um valor igual ou maior que o total do pedido%', sqlerrm;
  end;
  assert (select count(*) from public.pedidos_site) = n_antes and interno.reservado(pnz, b.id) = reservado_b, 'recusa não deixou pedido nem reserva';
  assert not exists (select 1 from public.loja_pedido_por_uuid(uid2)), 'uuid da recusa não ficou preso';
  -- texto que não é número, zero e negativo: troco_invalido
  foreach h in array array['abc', '0', '-5'] loop
    begin
      perform public.loja_criar_pedido('PNZ', jsonb_build_object(
        'itens', jsonb_build_array(jsonb_build_object('produto_id', b.id, 'quantidade', 1)),
        'cliente', jsonb_build_object('nome', 'Teste Troco Invalido', 'whatsapp', '87999990005', 'nascimento', '1990-01-01'),
        'entrega', jsonb_build_object('tipo', 'retirada'), 'pagamento', jsonb_build_object('forma', 'dinheiro', 'troco_para', h)));
      raise exception 'troco % devia ser recusado', h;
    exception when others then
      assert sqlerrm = 'Digite só o valor do troco, ex.: 100.', h || ': ' || sqlerrm;
    end;
  end loop;
  -- exatamente o total passa; com vírgula e acima do total também; o valor fica gravado
  select * into r2 from public.loja_criar_pedido('PNZ', jsonb_build_object(
    'itens', jsonb_build_array(jsonb_build_object('produto_id', b.id, 'quantidade', 1)),
    'cliente', jsonb_build_object('nome', 'Teste Troco Exato', 'whatsapp', '87999990006', 'nascimento', '1990-01-01'),
    'entrega', jsonb_build_object('tipo', 'retirada'), 'pagamento', jsonb_build_object('forma', 'dinheiro', 'troco_para', b.preco_venda), 'uuid_local', uid2));
  assert (select troco_para from public.pedidos_site where id = r2.pedido_id) = b.preco_venda and r2.total = b.preco_venda, 'troco igual ao total passa';
  select * into r2 from public.loja_criar_pedido('PNZ', jsonb_build_object(
    'itens', jsonb_build_array(jsonb_build_object('produto_id', b.id, 'quantidade', 1)),
    'cliente', jsonb_build_object('nome', 'Teste Troco Virgula', 'whatsapp', '87999990007', 'nascimento', '1990-01-01'),
    'entrega', jsonb_build_object('tipo', 'retirada'), 'pagamento', jsonb_build_object('forma', 'dinheiro', 'troco_para', '200,50'), 'uuid_local', uid3));
  assert (select troco_para from public.pedidos_site where id = r2.pedido_id) = 200.50, 'troco com vírgula';
  -- troco numa forma que não é dinheiro é ignorado (nada a validar)
  select * into r2 from public.loja_criar_pedido('PNZ', jsonb_build_object(
    'itens', jsonb_build_array(jsonb_build_object('produto_id', b.id, 'quantidade', 1)),
    'cliente', jsonb_build_object('nome', 'Teste Troco Pix', 'whatsapp', '87999990008', 'nascimento', '1990-01-01'),
    'entrega', jsonb_build_object('tipo', 'retirada'), 'pagamento', jsonb_build_object('forma', 'pix', 'troco_para', 1)));
  assert (select troco_para from public.pedidos_site where id = r2.pedido_id) is null, 'troco só vale em dinheiro';
  raise notice 'ok troco: menor que o total recusado (troco_insuficiente) sem deixar pedido ou reserva; inválido recusado (troco_invalido); igual, maior e com vírgula passam';

  -- acesso: o site (anon) continua podendo criar o pedido
  assert has_function_privilege('anon', 'public.loja_pedido_por_uuid(uuid)', 'execute'), 'anon executa loja_pedido_por_uuid';
  assert not has_function_privilege('anon', 'interno.pedido_criado(uuid)', 'execute'), 'o auxiliar interno não é do anon';
  assert has_function_privilege('anon', 'public.loja_criar_pedido(text, jsonb)', 'execute'), 'anon executa loja_criar_pedido';
  assert not has_function_privilege('anon', 'interno.itens_pedido(uuid)', 'execute'), 'o auxiliar interno não é do anon';
end $$;
rollback;
