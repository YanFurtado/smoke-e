-- 0330, 0420 e 0860: troca/devolução idempotentes, venda com troca não cancela, crédito de troca volta ao cliente, devolução com reembolso conferido
-- e forma da loja, DAV importado sem troca em dobro, resumo do caixa que não muda por fatos de outro caixa. Precisa dos dados de teste. Roda e desfaz.
-- DB_NAME=pdv_teste scripts/db/sql.sh supabase/tests/0016_caixa_trocas_devolucoes.sql
begin;
set local client_min_messages = notice;

create function pg_temp.como(p_login text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = p_login), 'role', 'authenticated')::text, true)
$$;
create function pg_temp.hint(p_comando text) returns text language plpgsql as $$
declare h text;
begin
  execute p_comando;
  return 'ok';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return coalesce(h, sqlerrm);
end $$;
create temp table ctx (k text primary key, v text) on commit drop;

do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  t1 uuid := (select id from public.terminais where loja_id = (select id from public.lojas where codigo = 'PNZ') and numero = 1);
  prod uuid;
begin
  perform pg_temp.como('bruno');
  if not exists (select 1 from public.caixas where terminal_id = t1 and fechado_em is null) then
    insert into public.caixas (loja_id, terminal_id, usuario_id, aberto_por, fundo_troco)
    select pnz, t1, usuario_fixo_id, usuario_fixo_id, 100 from public.terminais where id = t1;
  end if;
  update public.vendas set situacao = 'cancelada' where terminal_id = t1 and situacao = 'aberta';
  -- produto próprio, com estoque de sobra na Frente
  perform pg_temp.como('admin.teste');
  prod := public.salvar_produto(null, jsonb_build_object('descricao', 'Teste Caixa Trocas', 'custo', 5, 'preco_venda', 12, 'codigo_barras', public.gerar_codigo_barras(),
          'ncm', '48131000', 'csosn', '102', 'cfop', '5102', 'estoque_inicial', 300, 'local_inicial', 'frente'), pnz);
  perform pg_temp.como('bruno');
  insert into ctx values ('pnz', pnz::text), ('t1', t1::text), ('prod', prod::text),
    ('din', (select id::text from public.formas_pagamento where loja_id = pnz and tipo = 'dinheiro')),
    ('prazo', (select id::text from public.formas_pagamento where loja_id = pnz and tipo = 'prazo')),
    ('pix', (select id::text from public.formas_pagamento where loja_id = pnz and tipo = 'pix')),
    ('lem_forma', (select f.id::text from public.formas_pagamento f join public.lojas l on l.id = f.loja_id where l.codigo = 'LEM' and f.tipo = 'dinheiro'));
end $$;

-- venda DAV finalizada (retorna id); com cliente e/ou a prazo
create function pg_temp.dav(p_qtd integer, p_cliente uuid default null, p_prazo boolean default false) returns uuid language plpgsql as $$
declare
  t1 uuid := (select v::uuid from ctx where k = 't1'); prod uuid := (select v::uuid from ctx where k = 'prod');
  din uuid := (select v::uuid from ctx where k = 'din'); prz uuid := (select v::uuid from ctx where k = 'prazo'); vid uuid; tot numeric;
begin
  perform pg_temp.como('bruno');
  vid := public.abrir_venda(t1, 'dav');
  perform public.lancar_item(vid, prod, p_qtd);
  if p_cliente is not null then perform public.definir_cliente_venda(vid, p_cliente); end if;
  if p_prazo then
    select total into tot from public.vendas where id = vid;
    perform public.finalizar_venda(vid, jsonb_build_array(jsonb_build_object('forma_id', prz, 'valor', tot)), 0, 0,
      jsonb_build_object('parcelas', 2, 'primeiro_vencimento', (public.hoje() + 30)::text));
  else
    perform public.finalizar_venda(vid, jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 2000)));
  end if;
  return vid;
end $$;
create function pg_temp.item_de(p_venda uuid) returns uuid language sql as $$ select id from public.venda_itens where venda_id = p_venda and not cancelado order by criado_em limit 1 $$;

-- 1) Venda com troca não desfeita não cancela; desfeita, cancela
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); t1 uuid := (select v::uuid from ctx where k = 't1'); prod uuid := (select v::uuid from ctx where k = 'prod');
  o uuid; d uuid; tid uuid; prev jsonb; frente_antes integer;
begin
  frente_antes := interno.saldo(pnz, prod, 'frente');
  o := pg_temp.dav(3);
  d := public.abrir_venda(t1, 'dav');
  tid := public.registrar_troca(o, d, jsonb_build_array(jsonb_build_object('venda_item_id', pg_temp.item_de(o), 'quantidade', 1)));
  prev := public.previa_cancelamento(o);
  assert not (prev ->> 'pode_cancelar')::boolean and prev ->> 'bloqueio' like 'Venda que já teve troca não pode ser cancelada%', 'prévia bloqueia: ' || prev::text;
  assert pg_temp.hint(format('select public.cancelar_venda_finalizada(%L, ''cliente_desistiu'')', o)) = 'cancelamento_bloqueado', 'D17 recusa';
  assert (select situacao from public.vendas where id = o) = 'finalizada' and interno.saldo(pnz, prod, 'frente') = frente_antes - 3 + 1, 'nada mudou: troca devolveu 1, venda segue';
  -- desfeita a troca, cancela e o estoque volta inteiro (sem a unidade a mais)
  perform public.desfazer_troca(tid);
  assert (public.previa_cancelamento(o) ->> 'pode_cancelar')::boolean, 'com a troca desfeita pode cancelar';
  perform public.cancelar_venda_finalizada(o, 'cliente_desistiu');
  assert interno.saldo(pnz, prod, 'frente') = frente_antes, 'estoque voltou exatamente ao de antes (nenhuma unidade a mais)';
  raise notice 'ok venda com troca não desfeita não cancela (prévia e D17); desfeita a troca, cancela e o estoque volta sem unidade a mais';
end $$;

-- 2) Crédito de troca usado volta como crédito do cliente ao cancelar a venda; sem cliente, bloqueia
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); t1 uuid := (select v::uuid from ctx where k = 't1'); prod uuid := (select v::uuid from ctx where k = 'prod');
  din uuid := (select v::uuid from ctx where k = 'din');
  cli uuid; o uuid; d uuid; tid uuid; valor_troca numeric; prev jsonb; saldo_antes numeric; o2 uuid; d2 uuid;
begin
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente Troca Cancelada', '87999990501', 0) returning id into cli;
  o := pg_temp.dav(2, cli);
  d := public.abrir_venda(t1, 'dav');
  tid := public.registrar_troca(o, d, jsonb_build_array(jsonb_build_object('venda_item_id', pg_temp.item_de(o), 'quantidade', 1)));
  select valor_credito into valor_troca from public.trocas where id = tid;
  assert (select cliente_id from public.vendas where id = d) = cli, 'o destino herdou o cliente';
  perform public.lancar_item(d, prod, 2);
  perform public.finalizar_venda(d, jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 2000)));
  assert (select situacao from public.trocas where id = tid) = 'usada', 'troca usada';
  saldo_antes := (select credito_saldo from public.clientes where id = cli);
  prev := public.previa_cancelamento(d);
  assert (prev ->> 'pode_cancelar')::boolean and (prev ->> 'credito_troca_volta')::numeric = valor_troca and (prev ->> 'credito_volta')::numeric = valor_troca
     and prev ->> 'credito_troca_modo' = 'credito_do_cliente', 'prévia mostra o crédito de troca que volta: ' || prev::text;
  perform public.cancelar_venda_finalizada(d, 'cliente_desistiu');
  assert (select credito_saldo from public.clientes where id = cli) = saldo_antes + valor_troca, 'o crédito de troca voltou como crédito do cliente';
  assert (select credito_devolvido from public.cancelamentos where venda_id = d) = valor_troca, 'cancelamentos registra';
  -- sem cliente na venda que usou o crédito: não há onde devolver, bloqueia
  o2 := pg_temp.dav(2);
  d2 := public.abrir_venda(t1, 'dav');
  perform public.registrar_troca(o2, d2, jsonb_build_array(jsonb_build_object('venda_item_id', pg_temp.item_de(o2), 'quantidade', 1)));
  perform public.lancar_item(d2, prod, 2);
  perform public.finalizar_venda(d2, jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 2000)));
  prev := public.previa_cancelamento(d2);
  assert not (prev ->> 'pode_cancelar')::boolean and prev ->> 'bloqueio' like 'Esta venda usou crédito de troca e não tem cliente%', 'sem cliente bloqueia: ' || prev::text;
  raise notice 'ok crédito de troca usado volta como crédito do cliente (%), aparece na prévia; sem cliente a prévia bloqueia', valor_troca;
end $$;

-- 3) Idempotência de registrar_troca e registrar_devolucao
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); t1 uuid := (select v::uuid from ctx where k = 't1'); prod uuid := (select v::uuid from ctx where k = 'prod');
  din uuid := (select v::uuid from ctx where k = 'din');
  ut uuid := 'ffffffff-0000-4000-8000-000000000001'; ud uuid := 'ffffffff-0000-4000-8000-000000000002';
  o uuid; d uuid; t_a uuid; t_b uuid; frente_antes integer; cred numeric; dev jsonb; dev2 jsonb; outra uuid; n_mov integer;
begin
  o := pg_temp.dav(4);
  d := public.abrir_venda(t1, 'dav');
  frente_antes := interno.saldo(pnz, prod, 'frente');
  t_a := public.registrar_troca(o, d, jsonb_build_array(jsonb_build_object('venda_item_id', pg_temp.item_de(o), 'quantidade', 1)), null, null, ut);
  cred := (select credito_troca from public.vendas where id = d);
  t_b := public.registrar_troca(o, d, jsonb_build_array(jsonb_build_object('venda_item_id', pg_temp.item_de(o), 'quantidade', 1)), null, null, ut);
  assert t_a = t_b, 'mesmo uuid devolve a mesma troca';
  assert interno.saldo(pnz, prod, 'frente') = frente_antes + 1 and (select credito_troca from public.vendas where id = d) = cred, 'repetição não devolveu estoque nem somou crédito';
  assert (select count(*) from public.trocas where uuid_local = ut) = 1, 'uma troca por uuid';
  -- a repetição vale mesmo com a venda de destino já finalizada (antes das conferências)
  perform public.lancar_item(d, prod, 1);
  perform public.finalizar_venda(d, jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 2000)));
  assert public.registrar_troca(o, d, jsonb_build_array(jsonb_build_object('venda_item_id', pg_temp.item_de(o), 'quantidade', 1)), null, null, ut) = t_a, 'repetição depois de o destino fechar devolve a troca';
  -- outro uuid com a mesma origem em outra troca; mesmo uuid com outra origem recusado
  outra := pg_temp.dav(2);
  assert pg_temp.hint(format('select public.registrar_troca(%L, %L, ''[]''::jsonb, null, null, %L)', outra, d, ut)) = 'uuid_local_em_uso', 'uuid em outra origem';

  -- devolução
  frente_antes := interno.saldo(pnz, prod, 'frente');
  dev := public.registrar_devolucao(o, jsonb_build_array(jsonb_build_object('venda_item_id', pg_temp.item_de(o), 'quantidade', 1)), 'dinheiro', null, null, null, null, null, ud);
  assert (dev ->> 'id') is not null and (dev ->> 'valor')::numeric > 0 and (dev ->> 'abatido')::numeric = 0 and (dev ->> 'reembolsado')::numeric = (dev ->> 'valor')::numeric, 'devolve {id, valor, abatido, reembolsado}: ' || dev::text;
  assert interno.saldo(pnz, prod, 'frente') = frente_antes + 1, 'estoque +1';
  select count(*) into n_mov from public.estoque_movimentos where origem_tabela = 'devolucoes' and origem_id = (dev ->> 'id')::uuid;
  dev2 := public.registrar_devolucao(o, jsonb_build_array(jsonb_build_object('venda_item_id', pg_temp.item_de(o), 'quantidade', 1)), 'dinheiro', null, null, null, null, null, ud);
  assert dev2 ->> 'id' = dev ->> 'id' and (dev2 ->> 'repetida')::boolean, 'mesmo uuid devolve a mesma devolução';
  assert interno.saldo(pnz, prod, 'frente') = frente_antes + 1 and (select count(*) from public.devolucoes where uuid_local = ud) = 1
     and (select count(*) from public.estoque_movimentos where origem_tabela = 'devolucoes' and origem_id = (dev ->> 'id')::uuid) = n_mov, 'a repetição não devolveu de novo';
  -- a repetição vale antes de conferir o caixa e a quantidade (mesmo sem caixa aberto)
  update public.caixas set fechado_em = aberto_em + interval '1 second' where terminal_id = t1 and fechado_em is null;
  assert public.registrar_devolucao(o, jsonb_build_array(jsonb_build_object('venda_item_id', pg_temp.item_de(o), 'quantidade', 1)), 'dinheiro', null, null, null, null, null, ud) ->> 'id' = dev ->> 'id', 'repetição sem caixa aberto';
  insert into public.caixas (loja_id, terminal_id, usuario_id, aberto_por, fundo_troco, aberto_em)
  select pnz, t1, usuario_fixo_id, usuario_fixo_id, 100, now() from public.terminais where id = t1;
  raise notice 'ok registrar_troca e registrar_devolucao idempotentes: o mesmo uuid devolve o já feito, antes das conferências (destino fechado, caixa fechado)';
end $$;

-- 4) registrar_devolucao: reembolso esperado, forma da loja e configuração
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); prod uuid := (select v::uuid from ctx where k = 'prod'); din uuid := (select v::uuid from ctx where k = 'din');
  pix uuid := (select v::uuid from ctx where k = 'pix'); lem_forma uuid := (select v::uuid from ctx where k = 'lem_forma');
  cli uuid; o uuid; dev jsonb; n_dev integer; frente_antes integer; item uuid; itens jsonb;
begin
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente Devolução Prazo', '87999990502', 5000) returning id into cli;
  -- venda a prazo em 2 parcelas: a devolução abate o prazo (nada a reembolsar)
  o := pg_temp.dav(4, cli, true);
  item := pg_temp.item_de(o);
  itens := jsonb_build_array(jsonb_build_object('venda_item_id', item, 'quantidade', 1));
  select count(*) into n_dev from public.devolucoes where venda_id = o; frente_antes := interno.saldo(pnz, prod, 'frente');
  -- a tela mostrou reembolso 0 (tudo abatido do prazo); no meio do atendimento as parcelas foram pagas: o reembolso real passa a ser o valor do item
  update public.titulos set principal_aberto = 0, situacao = 'quitado', quitado_em = public.agora() where venda_id = o;
  assert pg_temp.hint(format('select public.registrar_devolucao(%L, %L::jsonb, ''dinheiro'', null, null, null, null, 0)', o, itens)) = 'reembolso_mudou', 'reembolso mudou: recusa';
  assert (select count(*) from public.devolucoes where venda_id = o) = n_dev and interno.saldo(pnz, prod, 'frente') = frente_antes, 'a recusa não gravou nada nem mexeu no estoque';
  -- com o valor certo passa
  dev := public.registrar_devolucao(o, itens, 'dinheiro', null, null, null, null, (select valor_unitario from interno.itens_devolviveis(o) limit 1));
  assert (dev ->> 'abatido')::numeric = 0 and (dev ->> 'reembolsado')::numeric = (dev ->> 'valor')::numeric, 'passou com o reembolso certo: ' || dev::text;

  -- p_forma_id de outra loja, ou forma sem escolher
  o := pg_temp.dav(3);
  itens := jsonb_build_array(jsonb_build_object('venda_item_id', pg_temp.item_de(o), 'quantidade', 1));
  assert pg_temp.hint(format('select public.registrar_devolucao(%L, %L::jsonb, ''forma'', %L)', o, itens, lem_forma)) = 'forma_invalida', 'forma de outra loja';
  assert pg_temp.hint(format('select public.registrar_devolucao(%L, %L::jsonb, ''forma'', null)', o, itens)) = 'forma_invalida', 'forma sem escolher';
  assert pg_temp.hint(format('select public.registrar_devolucao(%L, %L::jsonb, ''forma'', %L)', o, itens, gen_random_uuid())) = 'forma_invalida', 'forma que não existe';

  -- Configurações › devolução fixa como a loja devolve
  update public.configuracoes set devolucao_forma_reembolso = 'dinheiro' where loja_id = pnz;
  assert pg_temp.hint(format('select public.registrar_devolucao(%L, %L::jsonb, ''credito_cliente'')', o, itens)) = 'forma_reembolso_fixa', 'só dinheiro';
  assert pg_temp.hint(format('select public.registrar_devolucao(%L, %L::jsonb, ''forma'', %L)', o, itens, pix)) = 'forma_reembolso_fixa', 'só dinheiro (forma)';
  update public.configuracoes set devolucao_forma_reembolso = 'credito_cliente' where loja_id = pnz;
  assert pg_temp.hint(format('select public.registrar_devolucao(%L, %L::jsonb, ''dinheiro'')', o, itens)) = 'forma_reembolso_fixa', 'só crédito do cliente';
  update public.configuracoes set devolucao_forma_reembolso = 'forma_original' where loja_id = pnz;
  assert pg_temp.hint(format('select public.registrar_devolucao(%L, %L::jsonb, ''dinheiro'')', o, itens)) = 'forma_reembolso_fixa', 'forma original: precisa ser forma';
  assert pg_temp.hint(format('select public.registrar_devolucao(%L, %L::jsonb, ''forma'', %L)', o, itens, pix)) = 'forma_reembolso_fixa', 'forma original: pix não foi usado na venda';
  dev := public.registrar_devolucao(o, itens, 'forma', din);   -- a venda foi paga em dinheiro
  assert (dev ->> 'id') is not null and (select forma_id from public.devolucoes where id = (dev ->> 'id')::uuid) = din, 'forma original (dinheiro) passa';
  update public.configuracoes set devolucao_forma_reembolso = 'escolher' where loja_id = pnz;
  raise notice 'ok registrar_devolucao: {id, valor, abatido, reembolsado}; reembolso_mudou recusa sem gravar; forma de outra loja recusada; Configurações fixam a forma (forma_reembolso_fixa)';
end $$;

-- 5) DAV importado e a NFC-e copiada dele: a mesma compra
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); t1 uuid := (select v::uuid from ctx where k = 't1'); prod uuid := (select v::uuid from ctx where k = 'prod');
  dav uuid; copia uuid; nf uuid; item_dav uuid; item_copia uuid; disp integer;
begin
  dav := pg_temp.dav(3);
  copia := public.importar_dav_nfce(dav, t1);
  select id into nf from public.nfce where venda_id = copia;
  perform public.nfce_atualizar(p_nfce_id => nf, p_situacao => 'autorizada', p_chave => repeat('9', 44), p_protocolo => '135000000111', p_cstat => '100');
  assert (select situacao from public.vendas where id = copia) = 'finalizada', 'cópia finalizada';
  item_dav := pg_temp.item_de(dav); item_copia := pg_temp.item_de(copia);
  assert (select vendida - ja_devolvida from interno.itens_devolviveis(copia) where venda_item_id = item_copia) = 3, 'nada devolvido ainda: 3 na cópia';
  -- devolve 2 no DAV: a cópia só tem mais 1
  perform public.registrar_devolucao(dav, jsonb_build_array(jsonb_build_object('venda_item_id', item_dav, 'quantidade', 2)), 'dinheiro');
  assert (select vendida - ja_devolvida from interno.itens_devolviveis(copia) where venda_item_id = item_copia) = 1, 'a cópia vê as 2 devolvidas no DAV';
  assert (select vendida - ja_devolvida from interno.itens_devolviveis(dav) where venda_item_id = item_dav) = 1, 'o DAV também só tem 1';
  assert (select disponivel from public.itens_para_troca(copia) where venda_item_id = item_copia) = 1, 'itens_para_troca da cópia: 1';
  assert pg_temp.hint(format('select public.registrar_devolucao(%L, ''[{"venda_item_id": "%s", "quantidade": 2}]''::jsonb, ''dinheiro'')', copia, item_copia)) = 'quantidade_invalida', 'devolver 2 de novo na cópia é recusado';
  assert pg_temp.hint(format('select public.registrar_troca(%L, %L, ''[{"venda_item_id": "%s", "quantidade": 2}]''::jsonb)', copia, public.abrir_venda(t1, 'dav'), item_copia)) = 'quantidade_invalida', 'trocar 2 na cópia é recusado';
  perform public.registrar_devolucao(copia, jsonb_build_array(jsonb_build_object('venda_item_id', item_copia, 'quantidade', 1)), 'dinheiro');
  assert (select vendida - ja_devolvida from interno.itens_devolviveis(dav) where venda_item_id = item_dav) = 0, 'a devolução na cópia zera o DAV';
  raise notice 'ok DAV importado e NFC-e copiada: o que foi devolvido em um conta no outro (3 vendidos = 2 no DAV + 1 na cópia)';
end $$;

-- 6) resumo_caixa: o comprovante reimpresso não muda por fatos de outro caixa
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); t1 uuid := (select v::uuid from ctx where k = 't1'); prod uuid := (select v::uuid from ctx where k = 'prod');
  cli uuid; cx_a uuid; cx_b uuid; x uuid; y uuid; z uuid; r1 jsonb; r2 jsonb; rb jsonb; campos text[] := array['davs_cancelados', 'davs_cancelados_valor', 'nfce_canceladas', 'prazo_abatido', 'prazo_bruto', 'prazo_liquido', 'vendido_dav', 'qtd_vendas_dav'];
  c text; tx numeric;
begin
  -- caixa novo para o cenário
  update public.caixas set fechado_em = aberto_em + interval '1 second' where terminal_id = t1 and fechado_em is null;
  insert into public.caixas (loja_id, terminal_id, usuario_id, aberto_por, fundo_troco, aberto_em)
  select pnz, t1, usuario_fixo_id, usuario_fixo_id, 100, now() - interval '2 hours' from public.terminais where id = t1 returning id into cx_a;
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente Resumo Caixa', '87999990503', 9000) returning id into cli;
  x := pg_temp.dav(2); y := pg_temp.dav(3); z := pg_temp.dav(4, cli, true);   -- X e Y em dinheiro; Z a prazo, tudo no caixa A
  select total into tx from public.vendas where id = x;
  perform public.cancelar_venda_finalizada(x, 'cliente_desistiu');   -- X cancelada no caixa A
  perform public.registrar_devolucao(z, jsonb_build_array(jsonb_build_object('venda_item_id', pg_temp.item_de(z), 'quantidade', 1)), 'dinheiro');   -- devolução no caixa A abate o prazo
  r1 := interno.resumo_caixa(cx_a);
  assert (r1 ->> 'davs_cancelados')::int = 1 and (r1 ->> 'davs_cancelados_valor')::numeric = tx and (r1 ->> 'prazo_abatido')::numeric > 0, 'caixa A: 1 DAV cancelado e prazo abatido: ' || r1::text;

  -- o caixa A fecha; o B abre; no B: Y é cancelada e outra devolução abate mais prazo de Z
  update public.caixas set fechado_em = now() - interval '1 hour' where id = cx_a;
  insert into public.caixas (loja_id, terminal_id, usuario_id, aberto_por, fundo_troco, aberto_em)
  select pnz, t1, usuario_fixo_id, usuario_fixo_id, 100, now() - interval '30 minutes' from public.terminais where id = t1 returning id into cx_b;
  perform public.cancelar_venda_finalizada(y, 'cliente_desistiu');
  update public.titulos set principal_aberto = principal_aberto where venda_id = z;
  perform public.registrar_devolucao(z, jsonb_build_array(jsonb_build_object('venda_item_id', pg_temp.item_de(z), 'quantidade', 1)), 'dinheiro');
  assert (select caixa_id from public.cancelamentos where venda_id = y) = cx_b and (select count(*) from public.devolucoes where venda_id = z and caixa_id = cx_b) = 1, 'Y cancelada e devolução de Z no caixa B';

  r2 := interno.resumo_caixa(cx_a);
  foreach c in array campos loop
    assert r1 -> c = r2 -> c, format('o comprovante do caixa A mudou em %s: %s -> %s', c, r1 -> c, r2 -> c);
  end loop;
  assert (r2 ->> 'davs_cancelados')::int = 1, 'A continua com 1 DAV cancelado (a Y, cancelada no B, não entra)';
  rb := interno.resumo_caixa(cx_b);
  assert (rb ->> 'davs_cancelados')::int = 0 and (rb ->> 'prazo_abatido')::numeric = 12 and (r2 ->> 'prazo_abatido')::numeric = 12, 'B: nenhum DAV vendido nele cancelado e só o prazo abatido pela devolução dele (12), A segue com 12: ' || rb::text;
  assert (rb ->> 'cancelamentos_dinheiro')::numeric > 0, 'o estorno da Y sai no caixa B';
  raise notice 'ok resumo_caixa: davs_cancelados, valor, nfce_canceladas e prazo_abatido só do próprio caixa; o comprovante do A não mudou com o que o B fez';
end $$;
rollback;
