-- 0242: produtos.tamanho e produtos.tipo_papel (sedas): cadastro grava, produto_detalhe e loja_catalogo devolvem. Roda e desfaz: begin … rollback.
-- DB_NAME=pdv_teste scripts/db/sql.sh supabase/tests/0014_produtos_tamanho_papel.sql
begin;
set local client_min_messages = notice;
set local app.agora = '2026-11-30 10:00:00-03';

do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  prod uuid; r record; d jsonb; h text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = 'admin.teste'), 'role', 'authenticated')::text, true);
  prod := public.salvar_produto(null, jsonb_build_object('descricao', 'Teste Seda King Size Brown', 'custo', 2, 'preco_venda', 6, 'codigo_barras', public.gerar_codigo_barras(),
          'ncm', '48131000', 'csosn', '102', 'cfop', '5102', 'tamanho', ' King Size ', 'tipo_papel', 'Brown', 'estoque_inicial', 5, 'local_inicial', 'frente'), pnz);
  select tamanho, tipo_papel into r from public.produtos where id = prod;
  assert r.tamanho = 'King Size' and r.tipo_papel = 'Brown', 'gravou aparado: ' || coalesce(r.tamanho, 'nulo');

  d := public.produto_detalhe(prod, pnz);
  assert d ->> 'tamanho' = 'King Size' and d ->> 'tipo_papel' = 'Brown', 'produto_detalhe traz os dois';

  select * into r from public.loja_catalogo('PNZ', null, 'seda king size brown');
  assert r.id = prod and r.tamanho = 'King Size' and r.tipo_papel = 'Brown', 'loja_catalogo devolve tamanho e tipo_papel';

  -- editar sem mandar os campos não apaga
  perform public.salvar_produto(prod, jsonb_build_object('descricao', 'Teste Seda King Size Brown', 'preco_venda', 7), pnz);
  select tamanho, tipo_papel into r from public.produtos where id = prod;
  assert r.tamanho = 'King Size' and r.tipo_papel = 'Brown', 'edição sem os campos mantém';
  -- vazio ou nulo limpa
  perform public.salvar_produto(prod, jsonb_build_object('tamanho', '   ', 'tipo_papel', null), pnz);
  select tamanho, tipo_papel into r from public.produtos where id = prod;
  assert r.tamanho is null and r.tipo_papel is null, 'vazio e nulo limpam';
  select * into r from public.loja_catalogo('PNZ', null, 'seda king size brown');
  assert r.id = prod and r.tamanho is null and r.tipo_papel is null, 'catálogo sem os campos';
  -- limite de 60 caracteres
  begin
    perform public.salvar_produto(prod, jsonb_build_object('tamanho', repeat('x', 61)), pnz);
    raise exception 'devia recusar 61 caracteres';
  exception when others then
    get stacked diagnostics h = pg_exception_hint; assert h = 'texto_longo', coalesce(h, sqlerrm);
  end;
  -- o catálogo (anon) continua público
  assert has_function_privilege('anon', 'public.loja_catalogo(text, uuid, text, uuid[], integer)', 'execute'), 'anon executa loja_catalogo';
  raise notice 'ok tamanho e tipo_papel: cadastro grava (aparado), produto_detalhe e loja_catalogo devolvem, edição mantém, vazio limpa, 60 caracteres';
end $$;
rollback;
