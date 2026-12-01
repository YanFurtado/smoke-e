-- 0250: rastrear_produto paginado (p_limite, p_antes, total) e estoque_reservado (reservado somado por produto).
-- Precisa dos dados de teste. Roda e desfaz: begin … rollback.
-- DB_NAME=pdv_teste scripts/db/sql.sh supabase/tests/0013_rastrear_reservado.sql
begin;
set local client_min_messages = notice;
set local app.agora = '2026-11-30 10:00:00-03';

create function pg_temp.como(p_login text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = p_login), 'role', 'authenticated')::text, true)
$$;
create temp table ctx (k text primary key, v text) on commit drop;

-- 1) Rastreio paginado
do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  prod uuid; n integer; h text; ids uuid[] := '{}'; r record; ult_seq bigint; seqs bigint[] := '{}';
begin
  perform pg_temp.como('admin.teste');
  prod := public.salvar_produto(null, jsonb_build_object('descricao', 'Teste Rastreio Paginado', 'custo', 2, 'preco_venda', 5, 'codigo_barras', public.gerar_codigo_barras(),
          'ncm', '48131000', 'csosn', '102', 'cfop', '5102', 'estoque_inicial', 10, 'local_inicial', 'fundo'), pnz);
  insert into ctx values ('prod', prod::text);
  perform public.estoque_entrada(pnz, prod, 'fundo', 1, 'compra_sem_nota');
  perform public.estoque_entrada(pnz, prod, 'fundo', 2, 'compra_sem_nota');
  perform public.estoque_entrada(pnz, prod, 'fundo', 3, 'compra_sem_nota');
  perform public.estoque_saida(pnz, prod, 'fundo', 1, 'perda_avaria');
  -- 5 movimentos (estoque inicial + 3 entradas + 1 saída), todos na mesma hora fixada: o cursor desempata pelo id
  select count(*), max(total) into n, h from public.rastrear_produto(prod, pnz);
  assert n = 5 and h::int = 5, 'sem limite: 5 linhas, total 5';
  select count(*) into n from public.rastrear_produto(prod, pnz, null, null, 2);
  assert n = 2 and (select min(total) from public.rastrear_produto(prod, pnz, null, null, 2)) = 5, 'limite 2: duas linhas e total 5 (a tela sabe que veio cortado)';

  -- percorre as páginas de 2 em 2 pelo cursor: sem repetir e sem perder
  loop
    n := 0;
    for r in select * from public.rastrear_produto(prod, pnz, null, null, 2, ult_seq) loop
      assert not (r.id = any (ids)), 'movimento repetido entre páginas';
      ids := ids || r.id; seqs := seqs || r.seq; ult_seq := r.seq; n := n + 1;
    end loop;
    exit when n = 0;
  end loop;
  assert cardinality(ids) = 5, 'as páginas somam os 5 movimentos: ' || cardinality(ids);
  assert ids = (select array_agg(id order by seq desc) from public.estoque_movimentos where produto_id = prod and loja_id = pnz), 'na ordem de gravação (seq), do mais novo para o mais antigo';
  -- a ordem é a da corrente do saldo: cada linha parte do saldo em que a anterior (mais antiga) terminou
  assert not exists (select 1 from public.rastrear_produto(prod, pnz) a join public.rastrear_produto(prod, pnz) b on b.seq = (select max(x.seq) from public.rastrear_produto(prod, pnz) x where x.seq < a.seq and x.local = a.local)
                     where b.saldo_depois <> a.saldo_antes), 'saldo_antes de cada linha = saldo_depois da anterior no mesmo local';
  assert seqs = (select array_agg(s order by s desc) from unnest(seqs) s), 'seq decrescente';

  -- limite fora da faixa é ajustado (1 a 2000)
  assert (select count(*) from public.rastrear_produto(prod, pnz, null, null, 0)) = 1 and (select count(*) from public.rastrear_produto(prod, pnz, null, null, null)) = 5, 'limite 0 vira 1; nulo vira o padrão';
  -- filtro de datas continua valendo e o total acompanha
  assert (select count(*) from public.rastrear_produto(prod, pnz, '2026-12-01', '2026-12-31')) = 0, 'período sem movimento';
  assert (select max(total) from public.rastrear_produto(prod, pnz, '2026-11-30', '2026-11-30')) = 5, 'período com os 5';
  -- permissão e loja
  perform pg_temp.como('arthur');
  begin perform * from public.rastrear_produto(prod, pnz); raise exception 'devia recusar'; exception when others then
    get stacked diagnostics h = pg_exception_hint; assert h = 'sem_permissao', coalesce(h, sqlerrm); end;
  raise notice 'ok rastrear_produto paginado: limite, cursor sem repetir nem perder, total em cada linha, período e permissão';
end $$;

-- 2) Reservado somado por produto
do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  t1 uuid := (select id from public.terminais where loja_id = (select id from public.lojas where codigo = 'PNZ') and numero = 1);
  prod uuid := (select v::uuid from ctx where k = 'prod');
  outro uuid; v1 uuid; v2 uuid; ped record; r record; frente integer; h text;
begin
  perform pg_temp.como('admin.teste');
  -- o produto novo precisa de estoque na frente para reservar
  perform public.estoque_transferir(pnz, 'fundo', 'frente', jsonb_build_array(jsonb_build_object('produto_id', prod, 'quantidade', 8)));
  frente := interno.saldo(pnz, prod, 'frente');
  select s.produto_id into outro from public.estoque_saldos s where s.loja_id = pnz and s.local = 'frente' and s.produto_id <> prod
    and s.quantidade - interno.reservado(pnz, s.produto_id) >= 1 and interno.reservado(pnz, s.produto_id) = 0 limit 1;

  perform pg_temp.como('bruno');
  if not exists (select 1 from public.caixas where terminal_id = t1 and fechado_em is null) then
    insert into public.caixas (loja_id, terminal_id, usuario_id, aberto_por, fundo_troco)
    select pnz, t1, usuario_fixo_id, usuario_fixo_id, 100 from public.terminais where id = t1;
  end if;
  update public.vendas set situacao = 'cancelada' where terminal_id = t1 and situacao = 'aberta';
  v1 := public.abrir_venda(t1, 'dav');
  perform public.lancar_item(v1, prod, 2);
  v2 := public.abrir_venda(t1, 'dav');
  perform public.lancar_item(v2, prod, 1);
  -- e um pedido do site com 2 unidades do mesmo produto
  update public.produtos set visivel_site = true where id = prod;
  select * into ped from public.loja_criar_pedido('PNZ', jsonb_build_object(
    'itens', jsonb_build_array(jsonb_build_object('produto_id', prod, 'quantidade', 2)),
    'cliente', jsonb_build_object('nome', 'Teste Reservado Site', 'whatsapp', '87999990009', 'nascimento', '1990-01-01'),
    'entrega', jsonb_build_object('tipo', 'retirada'), 'pagamento', jsonb_build_object('forma', 'pix')));

  perform pg_temp.como('admin.teste');
  select * into r from public.estoque_reservado(pnz, array[prod]);
  assert r.produto_id = prod and r.reservado = 5 and r.frente = frente and r.disponivel = frente - 5, format('reservado %s frente %s disponível %s', r.reservado, r.frente, r.disponivel);
  assert r.reservado = interno.reservado(pnz, prod), 'igual à conta interna do disponível_frente';
  assert (select count(*) from public.estoque_reservado(pnz, array[prod])) = 1, 'uma linha por produto, não por reserva';
  assert not exists (select 1 from public.estoque_reservado(pnz, array[outro])), 'produto sem reserva não aparece';
  assert exists (select 1 from public.estoque_reservado(pnz, null) where produto_id = prod and reservado = 5), 'sem lista: todos da loja';
  assert (select sum(reservado) from public.estoque_reservado(pnz, null)) = (select sum(quantidade) from public.reservas where loja_id = pnz), 'o total bate com a tabela de reservas';
  -- outra loja não enxerga a reserva da PNZ
  assert not exists (select 1 from public.estoque_reservado((select id from public.lojas where codigo = 'LEM'), array[prod])), 'LEM não tem reserva do produto';
  -- cancelar a venda libera a reserva
  perform pg_temp.como('bruno');
  perform public.cancelar_venda_aberta(v2);
  perform pg_temp.como('admin.teste');
  assert (select reservado from public.estoque_reservado(pnz, array[prod])) = 4, 'cancelar a venda aberta libera 1 unidade';
  -- permissão e loja
  perform pg_temp.como('arthur');
  begin perform * from public.estoque_reservado(pnz); raise exception 'devia recusar'; exception when others then
    get stacked diagnostics h = pg_exception_hint; assert h = 'sem_permissao', coalesce(h, sqlerrm); end;
  perform pg_temp.como('beatriz');
  begin perform * from public.estoque_reservado(pnz); raise exception 'devia recusar a loja'; exception when others then
    get stacked diagnostics h = pg_exception_hint; assert h in ('sem_acesso_loja', 'sem_permissao'), coalesce(h, sqlerrm); end;
  raise notice 'ok estoque_reservado: 5 reservados (2 + 1 em vendas abertas, 2 do site) somados por produto, com frente e disponível; libera ao cancelar';
end $$;
rollback;
