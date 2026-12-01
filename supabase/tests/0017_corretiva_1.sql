-- 0870 a 0872 (corretiva 1): cancelamento fiscal com devolução ou troca (família do DAV importado), consulta que traz a nota cancelada,
-- devolução/troca na cópia NFC-e de DAV a prazo, "forma original" com crédito do cliente ou prazo, uuid com outros dados,
-- loja_pedido_por_uuid só 24 h. Precisa dos dados de teste. Roda e desfaz.
-- DB_NAME=pdv_teste scripts/db/sql.sh supabase/tests/0017_corretiva_1.sql
begin;
set local client_min_messages = notice;

create function pg_temp.como(p_login text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = p_login), 'role', 'authenticated')::text, true)
$$;
create function pg_temp.servico() returns void language sql as $$ select set_config('request.jwt.claims', '', true) $$;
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
  perform pg_temp.como('admin.teste');
  prod := public.salvar_produto(null, jsonb_build_object('descricao', 'Teste Corretiva Um', 'custo', 5, 'preco_venda', 12, 'codigo_barras', public.gerar_codigo_barras(),
          'ncm', '48131000', 'csosn', '102', 'cfop', '5102', 'estoque_inicial', 300, 'local_inicial', 'frente', 'visivel_site', true), pnz);
  perform pg_temp.como('bruno');
  insert into ctx values ('pnz', pnz::text), ('t1', t1::text), ('prod', prod::text),
    ('din', (select id::text from public.formas_pagamento where loja_id = pnz and tipo = 'dinheiro')),
    ('prazo', (select id::text from public.formas_pagamento where loja_id = pnz and tipo = 'prazo')),
    ('cred', (select id::text from public.formas_pagamento where loja_id = pnz and tipo = 'credito_cliente')),
    ('pix', (select id::text from public.formas_pagamento where loja_id = pnz and tipo = 'pix'));
end $$;

-- venda finalizada (dav ou nfce); retorna (venda, nfce)
create function pg_temp.venda(p_tipo text, p_qtd integer, p_cliente uuid default null, p_pagamentos jsonb default null, p_prazo jsonb default null) returns record language plpgsql as $$
declare
  t1 uuid := (select v::uuid from ctx where k = 't1'); prod uuid := (select v::uuid from ctx where k = 'prod'); din uuid := (select v::uuid from ctx where k = 'din');
  vid uuid; r record; out record; nf uuid;
begin
  perform pg_temp.como('bruno');
  vid := public.abrir_venda(t1, p_tipo);
  perform public.lancar_item(vid, prod, p_qtd);
  if p_cliente is not null then perform public.definir_cliente_venda(vid, p_cliente); end if;
  select * into r from public.finalizar_venda(vid, coalesce(p_pagamentos, jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 2000))), 0, 0, p_prazo);
  nf := r.nfce_id;
  select vid, nf into out;
  return out;
end $$;
create function pg_temp.autorizar(p_nfce uuid) returns void language plpgsql as $$
begin
  perform public.nfce_atualizar(p_nfce_id => p_nfce, p_situacao => 'autorizada', p_chave => lpad(replace(p_nfce::text, '-', ''), 44, '6'),
    p_protocolo => '135' || substr(replace(p_nfce::text, '-', ''), 1, 12), p_cstat => '100', p_xmotivo => 'Autorizado', p_dh_emi => now() - interval '3 minutes', p_dh_recbto => now() - interval '2 minutes');
end $$;
create function pg_temp.item_de(p_venda uuid) returns uuid language sql as $$ select id from public.venda_itens where venda_id = p_venda and not cancelado order by criado_em limit 1 $$;
create function pg_temp.itens(p_venda uuid, p_qtd integer) returns jsonb language sql as $$ select jsonb_build_array(jsonb_build_object('venda_item_id', pg_temp.item_de(p_venda), 'quantidade', p_qtd)) $$;

-- 1) Nota com devolução: o evento de cancelamento é recusado; a consulta que traz a nota cancelada estorna só o líquido
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); prod uuid := (select v::uuid from ctx where k = 'prod');
  r record; frente_antes integer; dev jsonb; c public.cancelamentos; ev jsonb;
begin
  frente_antes := interno.saldo(pnz, prod, 'frente');
  select * into r from pg_temp.venda('nfce', 5) as (venda uuid, nfce uuid);                 -- 5 × 12 = 60 em dinheiro
  perform pg_temp.autorizar(r.nfce);
  dev := public.registrar_devolucao(r.venda, pg_temp.itens(r.venda, 2), 'dinheiro');         -- devolução de 24 em dinheiro
  assert (dev ->> 'reembolsado')::numeric = 24, 'devolveu 24: ' || dev::text;
  -- o evento de cancelamento é recusado
  perform pg_temp.como('bruno');
  assert pg_temp.hint(format('select public.fiscal_preparar_evento(%L, ''cancelamento'', ''Cliente desistiu da compra toda'')', r.nfce)) = 'venda_com_devolucao_ou_troca', 'evento recusado com devolução';
  assert (select count(*) from public.eventos_fiscais where nfce_id = r.nfce and tipo = 'cancelamento') = 0, 'nenhum evento gravado';
  -- a SEFAZ já tem a nota cancelada (cancelada por fora): a consulta grava e a venda estorna só o líquido
  perform pg_temp.servico();
  perform public.nfce_atualizar(p_nfce_id => r.nfce, p_situacao => 'cancelada', p_cstat => '101', p_xmotivo => 'Cancelamento homologado', p_protocolo => '891000000777');
  assert (select situacao from public.vendas where id = r.venda) = 'cancelada', 'a venda foi estornada pela consulta';
  select * into c from public.cancelamentos where venda_id = r.venda;
  assert c.dinheiro_devolvido = 36, 'devolve 36 (60 - 24 já devolvidos), não 60 nem 84: ' || c.dinheiro_devolvido;
  assert c.observacao like '%pela consulta%conferir quem cancelou%' and c.observacao like '%tinha devolução%', 'anotado: ' || c.observacao;
  assert interno.saldo(pnz, prod, 'frente') = frente_antes, 'estoque: voltaram só as 3 unidades que não foram devolvidas (5 vendidas, 2 já voltaram)';
  raise notice 'ok nota com devolução: evento recusado (venda_com_devolucao_ou_troca); a consulta estorna só o líquido (36 de 60) e só 3 unidades';
end $$;

-- 2) A consulta que traz a nota cancelada fecha o evento pendente e estorna com o usuário e o autorizador do evento
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); prod uuid := (select v::uuid from ctx where k = 'prod');
  r record; ev uuid; c public.cancelamentos; frente_antes integer; e public.eventos_fiscais;
begin
  frente_antes := interno.saldo(pnz, prod, 'frente');
  select * into r from pg_temp.venda('nfce', 3) as (venda uuid, nfce uuid);
  perform pg_temp.autorizar(r.nfce);
  perform pg_temp.como('bruno');
  ev := (public.fiscal_preparar_evento(r.nfce, 'cancelamento', 'Cliente desistiu da compra na hora') ->> 'evento_id')::uuid;
  assert (select situacao from public.eventos_fiscais where id = ev) = 'pendente', 'evento pendente (a resposta do serviço não chegou)';
  perform pg_temp.servico();
  perform public.nfce_atualizar(p_nfce_id => r.nfce, p_situacao => 'cancelada', p_cstat => '101', p_xmotivo => 'Cancelamento homologado', p_protocolo => '891000000888');
  select * into e from public.eventos_fiscais where id = ev;
  assert e.situacao = 'registrado' and e.cstat = '101' and e.protocolo = '891000000888', 'o evento pendente foi fechado: ' || e.situacao;
  assert (select situacao from public.vendas where id = r.venda) = 'cancelada' and interno.saldo(pnz, prod, 'frente') = frente_antes, 'venda estornada e estoque de volta';
  select * into c from public.cancelamentos where venda_id = r.venda;
  assert c.usuario_id = e.usuario_id and c.autorizador_id = e.autorizador_id and c.usuario_id = (select id from public.usuarios where login = 'bruno'), 'usuário e autorizador do evento';
  assert c.dinheiro_devolvido = 36, 'sem devolução: o dinheiro todo (3 × 12)';
  -- repetir a consulta, ou a resposta do serviço depois, não estorna de novo
  perform public.nfce_atualizar(p_nfce_id => r.nfce, p_situacao => 'cancelada');
  perform public.fiscal_registrar_evento(ev, jsonb_build_object('ok', true, 'cstat', '135', 'protocolo', '891000000888'));
  assert (select count(*) from public.cancelamentos where venda_id = r.venda) = 1 and interno.saldo(pnz, prod, 'frente') = frente_antes, 'nada em dobro';
  raise notice 'ok consulta trazendo a nota cancelada: fecha o evento pendente e estorna com o usuário e o autorizador do evento, sem repetir';
end $$;

-- 3) Família do DAV importado: depois de a cópia ser cancelada, o DAV com devolução na cópia não cancela na D17
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); t1 uuid := (select v::uuid from ctx where k = 't1'); prod uuid := (select v::uuid from ctx where k = 'prod');
  dav uuid; copia uuid; nf uuid; prev jsonb;
begin
  select venda into dav from pg_temp.venda('dav', 4) as (venda uuid, nfce uuid);
  perform pg_temp.como('bruno');
  copia := public.importar_dav_nfce(dav, t1);
  select id into nf from public.nfce where venda_id = copia;
  perform pg_temp.autorizar(nf);
  perform public.registrar_devolucao(copia, pg_temp.itens(copia, 1), 'dinheiro');        -- devolução feita na cópia NFC-e
  perform pg_temp.como('bruno');
  assert pg_temp.hint(format('select public.fiscal_preparar_evento(%L, ''cancelamento'', ''Cliente desistiu da compra toda'')', nf)) = 'venda_com_devolucao_ou_troca', 'a cópia tem devolução: evento recusado';
  -- a nota foi cancelada por fora: a cópia cancela e o DAV volta a finalizado
  perform pg_temp.servico();
  perform public.nfce_atualizar(p_nfce_id => nf, p_situacao => 'cancelada', p_cstat => '101', p_protocolo => '891000000999');
  assert (select situacao from public.vendas where id = copia) = 'cancelada' and (select situacao from public.vendas where id = dav) = 'finalizada', 'cópia cancelada, DAV finalizado';
  -- o DAV não tem devolução própria, mas a família tem: a D17 bloqueia
  perform pg_temp.como('bruno');
  prev := public.previa_cancelamento(dav);
  assert not (prev ->> 'pode_cancelar')::boolean and prev ->> 'bloqueio' = 'Venda que já teve devolução não pode ser cancelada', 'prévia olha a família: ' || prev::text;
  assert not exists (select 1 from public.devolucoes d where d.venda_id = dav) and (select devolvido_valor from public.vendas where id = dav) = 0, 'a devolução não é do próprio DAV';
  assert pg_temp.hint(format('select public.cancelar_venda_finalizada(%L, ''cliente_desistiu'')', dav)) = 'cancelamento_bloqueado', 'cancelar_venda_finalizada recusa';
  raise notice 'ok família do DAV importado: evento recusado com devolução na cópia; depois da consulta, a prévia do DAV bloqueia pela devolução da cópia';
end $$;

-- 4) Devolução e troca na cópia NFC-e de DAV a prazo usam as parcelas do DAV
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); t1 uuid := (select v::uuid from ctx where k = 't1'); prazo uuid := (select v::uuid from ctx where k = 'prazo');
  cli uuid; dav uuid; copia uuid; nf uuid; dev jsonb; antes numeric; tot numeric;
begin
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente Cópia a Prazo', '87999990601', 5000) returning id into cli;
  select venda into dav from pg_temp.venda('dav', 4, cli, jsonb_build_array(jsonb_build_object('forma_id', prazo, 'valor', 48)),
    jsonb_build_object('parcelas', 2, 'primeiro_vencimento', (public.hoje() + 30)::text)) as (venda uuid, nfce uuid);
  perform pg_temp.como('bruno');
  copia := public.importar_dav_nfce(dav, t1);
  select id into nf from public.nfce where venda_id = copia;
  perform pg_temp.autorizar(nf);
  select coalesce(sum(principal_aberto), 0) into antes from public.titulos where venda_id = dav and situacao = 'aberto';
  assert antes = 48 and not exists (select 1 from public.titulos where venda_id = copia), 'as parcelas são do DAV (48), a cópia não tem';
  -- troca na cópia de venda a prazo: continua não implementada (a conferência agora acha as parcelas)
  assert pg_temp.hint(format('select public.registrar_troca(%L, %L, %L::jsonb)', copia, public.abrir_venda(t1, 'dav'), pg_temp.itens(copia, 1))) = 'nao_implementado', 'troca em venda a prazo recusada também na cópia';
  -- devolução na cópia abate as parcelas do DAV
  dev := public.registrar_devolucao(copia, pg_temp.itens(copia, 1), 'dinheiro');
  assert (dev ->> 'abatido')::numeric = 12 and (dev ->> 'reembolsado')::numeric = 0, 'abateu 12 do prazo, nada em dinheiro: ' || dev::text;
  assert (select coalesce(sum(principal_aberto), 0) from public.titulos where venda_id = dav and situacao = 'aberto') = 36, 'as parcelas do DAV caíram para 36';
  raise notice 'ok cópia NFC-e de DAV a prazo: a devolução abate as parcelas do DAV (12) e a troca é recusada como venda a prazo';
end $$;

-- 5) "Forma original": venda paga com crédito do cliente volta como crédito; venda só a prazo deixa escolher
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); cred uuid := (select v::uuid from ctx where k = 'cred'); prazo uuid := (select v::uuid from ctx where k = 'prazo');
  din uuid := (select v::uuid from ctx where k = 'din'); pix uuid := (select v::uuid from ctx where k = 'pix');
  cli uuid; v1 uuid; v2 uuid; v3 uuid; dev jsonb; saldo_antes numeric;
begin
  update public.configuracoes set devolucao_forma_reembolso = 'forma_original' where loja_id = pnz;
  insert into public.clientes (nome, telefone, limite_prazo, credito_saldo) values ('Cliente Forma Original', '87999990602', 5000, 100) returning id into cli;
  -- paga só com crédito do cliente
  select venda into v1 from pg_temp.venda('dav', 2, cli, jsonb_build_array(jsonb_build_object('forma_id', cred, 'valor', 24))) as (venda uuid, nfce uuid);
  saldo_antes := (select credito_saldo from public.clientes where id = cli);
  assert pg_temp.hint(format('select public.registrar_devolucao(%L, %L::jsonb, ''dinheiro'')', v1, pg_temp.itens(v1, 1))) = 'forma_reembolso_fixa', 'crédito do cliente: dinheiro recusado';
  assert pg_temp.hint(format('select public.registrar_devolucao(%L, %L::jsonb, ''forma'', %L)', v1, pg_temp.itens(v1, 1), pix)) = 'forma_reembolso_fixa', 'crédito do cliente: forma recusada';
  dev := public.registrar_devolucao(v1, pg_temp.itens(v1, 1), 'credito_cliente');
  assert (dev ->> 'reembolsado')::numeric = 12 and (select credito_saldo from public.clientes where id = cli) = saldo_antes + 12, 'voltou como crédito do cliente: ' || dev::text;
  -- só a prazo: não há forma original, o operador escolhe
  select venda into v2 from pg_temp.venda('dav', 2, cli, jsonb_build_array(jsonb_build_object('forma_id', prazo, 'valor', 24)),
    jsonb_build_object('parcelas', 1, 'primeiro_vencimento', (public.hoje() + 30)::text)) as (venda uuid, nfce uuid);
  dev := public.registrar_devolucao(v2, pg_temp.itens(v2, 1), 'dinheiro');
  assert (dev ->> 'id') is not null, 'só a prazo: pode escolher dinheiro';
  -- paga em dinheiro: continua devolvendo na forma original
  select venda into v3 from pg_temp.venda('dav', 2) as (venda uuid, nfce uuid);
  assert pg_temp.hint(format('select public.registrar_devolucao(%L, %L::jsonb, ''dinheiro'')', v3, pg_temp.itens(v3, 1))) = 'forma_reembolso_fixa', 'em dinheiro: precisa ser a forma (sem escolher)';
  assert (public.registrar_devolucao(v3, pg_temp.itens(v3, 1), 'forma', din) ->> 'id') is not null, 'em dinheiro: a forma original passa';
  update public.configuracoes set devolucao_forma_reembolso = 'escolher' where loja_id = pnz;
  raise notice 'ok forma original: crédito do cliente volta como crédito, só a prazo deixa escolher, dinheiro segue a forma original';
end $$;

-- 6) uuid com outros dados (estoque, baixa, troca, devolução, pedido) e loja_pedido_por_uuid só 24 h
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); t1 uuid := (select v::uuid from ctx where k = 't1'); prod uuid := (select v::uuid from ctx where k = 'prod');
  din uuid := (select v::uuid from ctx where k = 'din');
  u1 uuid := 'abababab-0000-4000-8000-000000000001'; u2 uuid := 'abababab-0000-4000-8000-000000000002'; u3 uuid := 'abababab-0000-4000-8000-000000000003';
  u4 uuid := 'abababab-0000-4000-8000-000000000004'; u5 uuid := 'abababab-0000-4000-8000-000000000005'; u6 uuid := 'abababab-0000-4000-8000-000000000006';
  v1 uuid; d uuid; cli uuid; ids uuid[]; pedido jsonb; r record; ped_id uuid;
begin
  perform pg_temp.como('admin.teste');
  -- estoque
  perform public.estoque_entrada(pnz, prod, 'fundo', 5, 'compra_sem_nota', null, 3.00, null, u1);
  assert pg_temp.hint(format('select public.estoque_entrada(%L, %L, ''fundo'', 6, ''compra_sem_nota'', null, 3.00, null, %L)', pnz, prod, u1)) = 'uuid_local_em_uso', 'entrada: outra quantidade';
  assert pg_temp.hint(format('select public.estoque_entrada(%L, %L, ''fundo'', 5, ''bonificacao'', null, 3.00, null, %L)', pnz, prod, u1)) = 'uuid_local_em_uso', 'entrada: outro motivo';
  assert pg_temp.hint(format('select public.estoque_entrada(%L, %L, ''fundo'', 5, ''compra_sem_nota'', null, 4.00, null, %L)', pnz, prod, u1)) = 'uuid_local_em_uso', 'entrada: outro custo';
  assert pg_temp.hint(format('select public.estoque_entrada(%L, %L, ''fundo'', 5, ''compra_sem_nota'', null, 3.00, null, %L)', pnz, prod, u1)) = 'ok', 'entrada: o mesmo passa';
  perform public.estoque_saida(pnz, prod, 'fundo', 2, 'perda_avaria', null, null, u2);
  assert pg_temp.hint(format('select public.estoque_saida(%L, %L, ''fundo'', 3, ''perda_avaria'', null, null, %L)', pnz, prod, u2)) = 'uuid_local_em_uso', 'saída: outra quantidade';
  assert pg_temp.hint(format('select public.estoque_saida(%L, %L, ''fundo'', 2, ''vencido'', null, null, %L)', pnz, prod, u2)) = 'uuid_local_em_uso', 'saída: outro motivo';

  -- baixa
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente Baixa Uuid', '87999990603', 5000) returning id into cli;
  select venda into v1 from pg_temp.venda('dav', 4, cli, jsonb_build_array(jsonb_build_object('forma_id', (select v::uuid from ctx where k = 'prazo'), 'valor', 48)),
    jsonb_build_object('parcelas', 1, 'primeiro_vencimento', (public.hoje() + 30)::text)) as (venda uuid, nfce uuid);
  select array_agg(id) into ids from public.titulos where venda_id = v1;
  perform pg_temp.como('admin.teste');
  perform public.dar_baixa(ids, 20, jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 20)), 0, false, p_uuid_local => u3);
  assert pg_temp.hint(format('select public.dar_baixa(%L::uuid[], 30, ''[{"forma_id": "%s", "valor": 30}]''::jsonb, 0, false, p_uuid_local => %L)', ids, din, u3)) = 'uuid_local_em_uso', 'baixa: outro valor';
  assert pg_temp.hint(format('select public.dar_baixa(%L::uuid[], 20, ''[{"forma_id": "%s", "valor": 20}]''::jsonb, 0, false, p_uuid_local => %L)', ids, din, u3)) = 'ok', 'baixa: a mesma passa';

  -- troca e devolução
  select venda into v1 from pg_temp.venda('dav', 5) as (venda uuid, nfce uuid);
  d := public.abrir_venda(t1, 'dav');
  perform public.registrar_troca(v1, d, pg_temp.itens(v1, 1), null, null, u4);
  assert pg_temp.hint(format('select public.registrar_troca(%L, %L, %L::jsonb, null, null, %L)', v1, d, pg_temp.itens(v1, 2), u4)) = 'uuid_local_em_uso', 'troca: outra quantidade';
  assert pg_temp.hint(format('select public.registrar_troca(%L, %L, %L::jsonb, null, null, %L)', v1, d, pg_temp.itens(v1, 1), u4)) = 'ok', 'troca: a mesma passa';
  perform public.registrar_devolucao(v1, pg_temp.itens(v1, 1), 'dinheiro', null, null, null, null, null, u5);
  assert pg_temp.hint(format('select public.registrar_devolucao(%L, %L::jsonb, ''dinheiro'', null, null, null, null, null, %L)', v1, pg_temp.itens(v1, 2), u5)) = 'uuid_local_em_uso', 'devolução: outra quantidade';
  assert pg_temp.hint(format('select public.registrar_devolucao(%L, %L::jsonb, ''credito_cliente'', null, null, null, null, null, %L)', v1, pg_temp.itens(v1, 1), u5)) = 'uuid_local_em_uso', 'devolução: outra forma';
  assert pg_temp.hint(format('select public.registrar_devolucao(%L, %L::jsonb, ''dinheiro'', null, null, null, null, null, %L)', v1, pg_temp.itens(v1, 1), u5)) = 'ok', 'devolução: a mesma passa';

  -- pedido do site: o mesmo uuid com outro carrinho ou outra forma é recusado; a consulta por uuid vale 24 horas
  pedido := jsonb_build_object('itens', jsonb_build_array(jsonb_build_object('produto_id', prod, 'quantidade', 2)),
    'cliente', jsonb_build_object('nome', 'Teste Corretiva Pedido', 'whatsapp', '87999990604', 'nascimento', '1990-01-01'),
    'entrega', jsonb_build_object('tipo', 'retirada'), 'pagamento', jsonb_build_object('forma', 'pix'), 'uuid_local', u6);
  select * into r from public.loja_criar_pedido('PNZ', pedido);
  ped_id := r.pedido_id;
  assert (select pedido_id from public.loja_criar_pedido('PNZ', pedido)) = ped_id, 'o mesmo pedido passa';
  assert pg_temp.hint(format('select public.loja_criar_pedido(''PNZ'', %L::jsonb)', jsonb_set(pedido, '{itens}', jsonb_build_array(jsonb_build_object('produto_id', prod, 'quantidade', 3))))) = 'uuid_local_em_uso', 'pedido: outra quantidade';
  assert pg_temp.hint(format('select public.loja_criar_pedido(''PNZ'', %L::jsonb)', jsonb_set(pedido, '{pagamento,forma}', '"dinheiro"'))) = 'uuid_local_em_uso', 'pedido: outra forma';
  assert pg_temp.hint(format('select public.loja_criar_pedido(''PNZ'', %L::jsonb)', jsonb_set(pedido, '{entrega,tipo}', '"entrega"'))) = 'uuid_local_em_uso', 'pedido: outra entrega';
  assert (select count(*) from public.pedidos_site where uuid_local = u6) = 1, 'um pedido só';
  assert (select pedido_id from public.loja_pedido_por_uuid(u6)) = ped_id, 'consulta por uuid: dentro das 24 h';
  perform set_config('app.agora', (now() + interval '23 hours')::text, true);
  assert exists (select 1 from public.loja_pedido_por_uuid(u6)), 'com 23 h ainda devolve';
  perform set_config('app.agora', (now() + interval '25 hours')::text, true);
  assert not exists (select 1 from public.loja_pedido_por_uuid(u6)), 'com 25 h não devolve mais';
  perform set_config('app.agora', '', true);
  raise notice 'ok uuid com outros dados recusado em estoque, baixa, troca, devolução e pedido; loja_pedido_por_uuid só até 24 h';
end $$;
rollback;
