-- ES-04 · transferir e desfazer entre Fundo e Frente: saldo nunca negativo, reservado na Frente respeitado
-- requer: public.estoque_transferir(uuid, text, text, jsonb, text, uuid, uuid), public.estoque_desfazer_transferencia(uuid, uuid[], text, uuid), public.transferencias_resumo(uuid, date, date), public.disponivel_frente(uuid, uuid)
--
-- Dados: BD-08 (PNZ, Terminal 01, gerente/admin.teste/arthur/bruno). Os saldos do teste são ajustados na transação (Frente 10, Fundo 20).
-- Relógio: app.agora fixo em 03/12/2026 10:00; o período do resumo é testado às 21:30 e 23:59 (Recife) e à meia-noite.
select plan(51);

set local app.agora = '2026-12-03 10:00:00-03';

-- ───────── preâmbulo comum dos testes de dinheiro (cada arquivo é autossuficiente) ─────────
create temp table ctx (k text primary key, v text);
create function pg_temp.c(chave text) returns text language sql stable as $$ select v from ctx where k = chave $$;
create function pg_temp.como(p_login text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = p_login), 'role', 'authenticated')::text, true)
$$;
create function pg_temp.uid(p_login text) returns uuid language sql stable as $$ select id from public.usuarios where login = p_login $$;
-- tenta(sql): 'ok' ou 'mensagem [código estável]' (o código vem no HINT de interno.erro)
create function pg_temp.tenta(p_sql text) returns text language plpgsql as $$
declare m text; h text;
begin
  execute p_sql;
  return 'ok';
exception when others then
  get stacked diagnostics m = message_text, h = pg_exception_hint;
  return m || coalesce(' [' || nullif(h, '') || ']', '');
end $$;
create function pg_temp.forma(p_loja text, p_tipo text) returns uuid language sql stable as $$
  select f.id from public.formas_pagamento f join public.lojas l on l.id = f.loja_id where l.codigo = p_loja and f.tipo = p_tipo order by f.ordem limit 1
$$;
-- vender(login, terminal, itens, pagamentos, cliente, prazo, tipo): abre, lança, identifica e finaliza pelas RPCs reais
create function pg_temp.vender(p_login text, p_terminal uuid, p_itens jsonb, p_pagamentos jsonb, p_cliente uuid default null,
                               p_prazo jsonb default null, p_tipo text default 'dav') returns uuid language plpgsql as $$
declare vid uuid; it jsonb;
begin
  perform pg_temp.como(p_login);
  vid := public.abrir_venda(p_terminal, p_tipo);
  for it in select * from jsonb_array_elements(p_itens) loop
    perform public.lancar_item(vid, (it ->> 'produto_id')::uuid, (it ->> 'quantidade')::int);
  end loop;
  if p_cliente is not null then perform public.definir_cliente_venda(vid, p_cliente); end if;
  perform public.finalizar_venda(vid, p_pagamentos, 0, 0, p_prazo);
  return vid;
end $$;
-- ───────── fim do preâmbulo ─────────

-- Preparação: senhas conhecidas, caixa novo, produtos de R$ 40,00 com Frente 10 e Fundo 20, sem reservas
create function pg_temp.saldo(p_produto text, p_local text) returns integer language sql stable as $$
  select interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c(p_produto)::uuid, p_local)
$$;
create function pg_temp.reset() returns void language sql as $$
  delete from public.reservas where loja_id = pg_temp.c('pnz')::uuid and produto_id in (pg_temp.c('pa')::uuid, pg_temp.c('pb')::uuid);
  update public.estoque_saldos set quantidade = 10 where loja_id = pg_temp.c('pnz')::uuid and produto_id in (pg_temp.c('pa')::uuid, pg_temp.c('pb')::uuid) and local = 'frente';
  update public.estoque_saldos set quantidade = 20 where loja_id = pg_temp.c('pnz')::uuid and produto_id in (pg_temp.c('pa')::uuid, pg_temp.c('pb')::uuid) and local = 'fundo';
$$;
create function pg_temp.itens(p_produto text, p_qtd numeric) returns jsonb language sql stable as $$
  select jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c(p_produto)::uuid, 'quantidade', p_qtd))
$$;
do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  t1 uuid := (select id from public.terminais where loja_id = pnz and numero = 1);
  pa uuid := (select id from public.produtos where descricao = 'Isqueiro Clipper Grande');
  pb uuid := (select id from public.produtos where descricao = 'Carvão de coco 1 kg');
  cx uuid;
begin
  assert pa is not null and pb is not null and t1 is not null, 'dados de teste (BD-08) ausentes: rode scripts/db/semear.sh';
  update public.usuarios set auth_id = gen_random_uuid(), senha_hash = extensions.crypt('111111', extensions.gen_salt('bf'))
   where login in ('arthur', 'bruno', 'gerente', 'admin.teste', 'beatriz');
  update public.produtos set preco_venda = 40.00, preco_atacado = null where id in (pa, pb);
  update public.caixas set fechado_em = greatest(public.agora(), aberto_em) where terminal_id = t1 and fechado_em is null;
  perform pg_temp.como('arthur');
  cx := public.abrir_caixa(t1, '111111', 100);
  insert into ctx values ('pnz', pnz), ('t1', t1), ('pa', pa), ('pb', pb), ('cx', cx);
  perform pg_temp.reset();
end $$;

-- ───────── Fundo → Frente: muda na hora nos dois locais, sem aprovação ─────────
do $$
declare tid uuid;
begin
  insert into ctx values ('transf_antes', (select coalesce(ultimo, 0)::text from public.numeracoes where loja_id = pg_temp.c('pnz')::uuid and tipo = 'transferencia'));
  perform pg_temp.como('gerente');
  tid := public.estoque_transferir(pg_temp.c('pnz')::uuid, 'fundo', 'frente', pg_temp.itens('pa', 6), 'Reposição da tarde');
  insert into ctx values ('t1id', tid);
end $$;
select is(pg_temp.saldo('pa', 'fundo'), 14, 'ES-04 · Fundo → Frente de 6: o Fundo cai de 20 para 14');
select is(pg_temp.saldo('pa', 'frente'), 16, 'ES-04 · Fundo → Frente de 6: a Frente sobe de 10 para 16, na hora');
select is((select string_agg(local || ':' || quantidade || ':' || saldo_antes || '>' || saldo_depois, ' ' order by local)
           from public.estoque_movimentos where origem_id = pg_temp.c('t1id')::uuid and tipo = 'transferencia'),
  'frente:6:10>16 fundo:-6:20>14', 'ES-04 · dois movimentos "transferencia" com o saldo antes e depois de cada local');
select is((select numero from public.transferencias where id = pg_temp.c('t1id')::uuid), pg_temp.c('transf_antes')::bigint + 1,
  'ES-04 · a transferência recebe o próximo número da loja');
select is((select documento from public.estoque_movimentos where origem_id = pg_temp.c('t1id')::uuid and local = 'frente'),
  'Transferência ' || (select numero from public.transferencias where id = pg_temp.c('t1id')::uuid), 'ES-04 · o rastreio mostra "Transferência N"');
select is((select origem || '>' || destino || ' ' || (select sum(quantidade) from public.transferencia_itens where transferencia_id = t.id) from public.transferencias t where t.id = pg_temp.c('t1id')::uuid),
  'fundo>frente 6', 'ES-04 · a transferência guarda rota e quantidade');
select is((select usuario_id from public.transferencias where id = pg_temp.c('t1id')::uuid), pg_temp.uid('gerente'), 'ES-04 · a transferência guarda quem fez');

-- Frente → Fundo
select pg_temp.como('gerente');
select is(pg_temp.tenta(format($$select public.estoque_transferir(%L, 'frente', 'fundo', %L::jsonb)$$, pg_temp.c('pnz'), pg_temp.itens('pa', 4))), 'ok', 'ES-04 · Frente → Fundo de 4 é aceita');
select is(pg_temp.saldo('pa', 'frente') || ' ' || pg_temp.saldo('pa', 'fundo'), '12 18', 'ES-04 · Frente → Fundo: 12 na Frente e 18 no Fundo');

-- ───────── quem não tem a permissão precisa do token do supervisor ─────────
select pg_temp.como('arthur');
select is(pg_temp.tenta(format($$select public.estoque_transferir(%L, 'fundo', 'frente', %L::jsonb)$$, pg_temp.c('pnz'), pg_temp.itens('pa', 1))),
  'Esta função pede a senha do supervisor [senha_supervisor]', 'ES-04 · operador sem token não transfere');
do $$
declare tok uuid; tid uuid;
begin
  perform pg_temp.como('arthur');
  tok := public.autorizar('estoque.transferir', pg_temp.uid('gerente'), '111111', 'Reposição');
  tid := public.estoque_transferir(pg_temp.c('pnz')::uuid, 'fundo', 'frente', pg_temp.itens('pa', 1), null, tok);
  insert into ctx values ('t_tok', tid);
end $$;
select is((select a.autorizador_id from public.autorizacoes a where a.acao = 'estoque.transferir' and a.usuario_id = pg_temp.uid('arthur') order by a.criado_em desc limit 1),
  pg_temp.uid('gerente'), 'ES-04 · com a senha do gerente a transferência passa e fica registrado quem autorizou (supervisor de caixa não tem a permissão)');
select pg_temp.reset();

-- ───────── saldo nunca negativo ─────────
select pg_temp.como('gerente');
do $$ begin insert into ctx values ('n_transf', (select count(*)::text from public.transferencias where loja_id = pg_temp.c('pnz')::uuid)); end $$;
select is(pg_temp.tenta(format($$select public.estoque_transferir(%L, 'fundo', 'frente', %L::jsonb)$$, pg_temp.c('pnz'), pg_temp.itens('pa', 21))),
  'Estoque insuficiente em Fundo de loja para Isqueiro Clipper Grande [estoque_insuficiente]', 'ES-04 · transferir 21 com 20 no Fundo é recusado');
select is(pg_temp.saldo('pa', 'fundo') || ' ' || pg_temp.saldo('pa', 'frente'), '20 10', 'ES-04 · a recusa não mexe em nenhum saldo');
select is(pg_temp.tenta(format($$select public.estoque_transferir(%L, 'fundo', 'frente', %L::jsonb)$$, pg_temp.c('pnz'),
  jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 1), jsonb_build_object('produto_id', pg_temp.c('pb')::uuid, 'quantidade', 999)))),
  'Estoque insuficiente em Fundo de loja para Carvão de coco 1 kg [estoque_insuficiente]', 'ES-04 · lista com um item sem estoque é recusada inteira');
select is(pg_temp.saldo('pa', 'fundo'), 20, 'ES-04 · o item bom da lista recusada não saiu do Fundo (tudo numa transação)');
select is((select count(*)::int from public.transferencias where loja_id = pg_temp.c('pnz')::uuid), pg_temp.c('n_transf')::int,
  'ES-04 · as listas recusadas não deixaram transferência gravada');
select is(pg_temp.tenta($$update public.estoque_saldos set quantidade = -1 where local = 'fundo' and loja_id = (select id from public.lojas where codigo = 'PNZ')$$),
  'new row for relation "estoque_saldos" violates check constraint "estoque_saldos_quantidade_check"', 'ES-04 · o próprio banco recusa saldo negativo (check de estoque_saldos)');
select pg_temp.como('admin.teste');
select is(pg_temp.tenta(format($$select public.estoque_saida(%L, %L, 'frente', 11, 'perda_avaria')$$, pg_temp.c('pnz'), pg_temp.c('pa'))),
  'A saída não pode ser maior que o estoque de Frente de loja [saida_maior_que_estoque]', 'ES-04 · saída manual maior que o saldo da Frente é recusada');

-- ───────── quantidade, rota e lista inválidas ─────────
select pg_temp.como('gerente');
select is(pg_temp.tenta(format($$select public.estoque_transferir(%L, 'fundo', 'fundo', %L::jsonb)$$, pg_temp.c('pnz'), pg_temp.itens('pa', 1))),
  'A transferência é só entre Fundo de loja e Frente de loja [rota_invalida]', 'ES-04 · Fundo → Fundo não é transferência');
select is(pg_temp.tenta(format($$select public.estoque_transferir(%L, 'fundo', 'frente', '[]'::jsonb)$$, pg_temp.c('pnz'))),
  'Adicione os produtos a transferir [lista_vazia]', 'ES-04 · lista vazia é recusada');
select is(pg_temp.tenta(format($$select public.estoque_transferir(%L, 'fundo', 'frente', %L::jsonb)$$, pg_temp.c('pnz'), pg_temp.itens('pa', 1.5))),
  'Quantidades inteiras maiores que zero [quantidade_invalida]', 'ES-04 · quantidade fracionada é recusada');
select is(pg_temp.tenta(format($$select public.estoque_transferir(%L, 'fundo', 'frente', %L::jsonb)$$, pg_temp.c('pnz'), pg_temp.itens('pa', 0))),
  'Quantidades inteiras maiores que zero [quantidade_invalida]', 'ES-04 · quantidade zero é recusada');

-- ───────── o reservado na Frente por venda aberta não pode ser transferido ─────────
-- Frente 10; venda aberta no Terminal 01 com 7 isqueiros → disponível 3
do $$
declare v uuid;
begin
  perform pg_temp.como('arthur');
  v := public.abrir_venda(pg_temp.c('t1')::uuid, 'dav');
  perform public.lancar_item(v, pg_temp.c('pa')::uuid, 7);
  insert into ctx values ('v_res', v);
end $$;
select pg_temp.como('gerente');
select is(public.disponivel_frente(pg_temp.c('pa')::uuid, pg_temp.c('pnz')::uuid), 3, 'ES-04 · Frente 10 com 7 reservados em venda aberta: 3 disponíveis');
select is(pg_temp.tenta(format($$select public.estoque_transferir(%L, 'frente', 'fundo', %L::jsonb)$$, pg_temp.c('pnz'), pg_temp.itens('pa', 4))),
  'Estoque insuficiente em Frente de loja para Isqueiro Clipper Grande [estoque_insuficiente]', 'ES-04 · Frente → Fundo de 4 com só 3 livres (7 reservados) é recusado');
select is(pg_temp.tenta(format($$select public.estoque_transferir(%L, 'frente', 'fundo', %L::jsonb)$$, pg_temp.c('pnz'), pg_temp.itens('pa', 3))), 'ok',
  'ES-04 · Frente → Fundo de 3 (o que está livre) é aceito');
select is(pg_temp.saldo('pa', 'frente') || ' ' || public.disponivel_frente(pg_temp.c('pa')::uuid, pg_temp.c('pnz')::uuid), '7 0',
  'ES-04 · sobram 7 na Frente, todos reservados: disponível 0');
do $$
begin
  perform pg_temp.como('arthur');
  create temp table r_res as select * from public.finalizar_venda(pg_temp.c('v_res')::uuid,
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 280)));
end $$;
select is((select total from r_res) || ' ' || pg_temp.saldo('pa', 'frente'), '280.00 0',
  'ES-04 · a venda que tinha reservado os 7 ainda finaliza depois da transferência (R$ 280,00; Frente 0)');
select pg_temp.reset();

-- ───────── desfazer: administrador, motivo, e só se o produto ainda está no destino ─────────
do $$
declare tid uuid;
begin
  perform pg_temp.como('gerente');
  tid := public.estoque_transferir(pg_temp.c('pnz')::uuid, 'fundo', 'frente', pg_temp.itens('pa', 6));
  insert into ctx values ('t2', tid);
end $$;
select is(pg_temp.tenta(format($$select public.estoque_desfazer_transferencia(%L, null, 'Lançada errada')$$, pg_temp.c('t2'))),
  'Esta função pede a senha do administrador [senha_administrador]', 'ES-04 · desfazer sem ser administrador pede a senha do administrador');
select pg_temp.como('admin.teste');
select is(pg_temp.tenta(format($$select public.estoque_desfazer_transferencia(%L, null, '  ')$$, pg_temp.c('t2'))),
  'Informe o motivo [motivo_obrigatorio]', 'ES-04 · desfazer sem motivo é recusado');

-- uma venda aberta reserva 12 dos 16 que há na Frente: só 4 livres, e a transferência trouxe 6
do $$
declare v uuid;
begin
  perform pg_temp.como('arthur');
  v := public.abrir_venda(pg_temp.c('t1')::uuid, 'dav');
  perform public.lancar_item(v, pg_temp.c('pa')::uuid, 12);
  insert into ctx values ('v_res2', v);
end $$;
select pg_temp.como('admin.teste');
select is(pg_temp.tenta(format($$select public.estoque_desfazer_transferencia(%L, null, 'Lançada errada')$$, pg_temp.c('t2'))),
  'Não dá para desfazer: Isqueiro Clipper Grande já saiu de Frente de loja [ja_saiu_do_destino]',
  'ES-04 · não desfaz se o produto já saiu do destino (aqui, reservado em venda aberta)');
select is(pg_temp.saldo('pa', 'frente') || ' ' || pg_temp.saldo('pa', 'fundo'), '16 14', 'ES-04 · a recusa não mexeu nos saldos (Frente 16, Fundo 14)');
do $$ begin perform pg_temp.como('arthur'); perform public.cancelar_venda_aberta(pg_temp.c('v_res2')::uuid); end $$;
select pg_temp.como('admin.teste');
select is(public.estoque_desfazer_transferencia(pg_temp.c('t2')::uuid, null, 'Lançada no produto errado'), 1,
  'ES-04 · liberada a reserva, o administrador desfaz a transferência (1 item)');
select is(pg_temp.saldo('pa', 'frente') || ' ' || pg_temp.saldo('pa', 'fundo'), '10 20', 'ES-04 · desfeita: volta Frente 10 e Fundo 20');
select is((select count(*)::int from public.estoque_movimentos where origem_id = pg_temp.c('t2')::uuid and tipo = 'transferencia_desfeita' and motivo = 'Lançada no produto errado'), 2,
  'ES-04 · dois movimentos "transferencia_desfeita" com o motivo');
select is((select desfeito_em || ' ' || (desfeito_por = pg_temp.uid('admin.teste')) from public.transferencia_itens where transferencia_id = pg_temp.c('t2')::uuid),
  '2026-12-03 10:00:00-03 true', 'ES-04 · o item fica com data e quem desfez');
select is(pg_temp.tenta(format($$select public.estoque_desfazer_transferencia(%L, null, 'De novo')$$, pg_temp.c('t2'))),
  'Não há itens para desfazer [nada_a_desfazer]', 'ES-04 · desfazer de novo não tem o que desfazer');

-- gerente com o token do administrador, e desfazer só um dos itens
do $$
declare tid uuid; tok uuid; item_a uuid; n int;
begin
  perform pg_temp.como('gerente');
  tid := public.estoque_transferir(pg_temp.c('pnz')::uuid, 'fundo', 'frente', jsonb_build_array(
    jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 2), jsonb_build_object('produto_id', pg_temp.c('pb')::uuid, 'quantidade', 3)));
  select id into item_a from public.transferencia_itens where transferencia_id = tid and produto_id = pg_temp.c('pa')::uuid;
  tok := public.autorizar('estoque.desfazer_transferencia', pg_temp.uid('admin.teste'), '111111', 'Item errado');
  n := public.estoque_desfazer_transferencia(tid, array[item_a], 'Item errado', tok);
  insert into ctx values ('t3', tid), ('n_desfeitos', n::text);
end $$;
select is(pg_temp.c('n_desfeitos')::int, 1, 'ES-04 · desfazer só um item da transferência desfaz 1 item');
select is(pg_temp.saldo('pa', 'frente') || ' ' || pg_temp.saldo('pb', 'frente'), '10 13', 'ES-04 · o isqueiro voltou (Frente 10); o carvão continua transferido (Frente 13)');
select is((select count(*)::int from public.transferencia_itens where transferencia_id = pg_temp.c('t3')::uuid and desfeito_em is null), 1,
  'ES-04 · sobra 1 item da transferência ainda sem desfazer');
select is((select a.autorizador_id from public.autorizacoes a where a.acao = 'estoque.desfazer_transferencia' and a.registro_id = pg_temp.c('t3')::uuid), pg_temp.uid('admin.teste'),
  'ES-04 · autorizacoes registra o administrador que liberou o desfazer');
select pg_temp.reset();

-- já saiu do destino por venda finalizada: transfere 6, vende 12 dos 16, não desfaz
do $$
declare tid uuid;
begin
  perform pg_temp.como('gerente');
  tid := public.estoque_transferir(pg_temp.c('pnz')::uuid, 'fundo', 'frente', pg_temp.itens('pa', 6));
  perform pg_temp.vender('arthur', pg_temp.c('t1')::uuid, jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 12)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 480)));
  insert into ctx values ('t4', tid);
end $$;
select pg_temp.como('admin.teste');
select is(pg_temp.saldo('pa', 'frente'), 4, 'ES-04 · vendidos 12 dos 16: restam 4 na Frente');
select is(pg_temp.tenta(format($$select public.estoque_desfazer_transferencia(%L, null, 'Tarde demais')$$, pg_temp.c('t4'))),
  'Não dá para desfazer: Isqueiro Clipper Grande já saiu de Frente de loja [ja_saiu_do_destino]',
  'ES-04 · não desfaz a transferência de 6 se só restam 4 no destino (venda finalizada)');
select is(pg_temp.saldo('pa', 'frente') >= 0 and pg_temp.saldo('pa', 'fundo') >= 0, true, 'ES-04 · nenhum saldo ficou negativo');

-- ───────── idempotência (p_uuid_local) e isolamento por loja ─────────
select pg_temp.reset();
select pg_temp.como('gerente');
do $$
declare u uuid := gen_random_uuid(); a uuid; b uuid;
begin
  a := public.estoque_transferir(pg_temp.c('pnz')::uuid, 'fundo', 'frente', pg_temp.itens('pa', 2), null, null, u);
  b := public.estoque_transferir(pg_temp.c('pnz')::uuid, 'fundo', 'frente', pg_temp.itens('pa', 2), null, null, u);
  insert into ctx values ('uuid_t', u), ('ida', a), ('idb', b);
end $$;
select is(pg_temp.c('ida'), pg_temp.c('idb'), 'ES-04 · repetir a transferência com o mesmo uuid_local devolve a mesma transferência');
select is(pg_temp.saldo('pa', 'fundo') || ' ' || pg_temp.saldo('pa', 'frente'), '18 12', 'ES-04 · repetida com o mesmo uuid_local, move só uma vez (Fundo 18, Frente 12)');
select is(pg_temp.tenta(format($$select public.estoque_transferir(%L, 'frente', 'fundo', %L::jsonb, null, null, %L)$$, pg_temp.c('pnz'), pg_temp.itens('pa', 2), pg_temp.c('uuid_t'))),
  'Esta transferência já foi registrada com outros dados [uuid_local_em_uso]', 'ES-04 · o mesmo uuid_local com outra rota é recusado');
select pg_temp.como('beatriz');
select is(pg_temp.tenta(format($$select public.estoque_transferir(%L, 'fundo', 'frente', %L::jsonb)$$, pg_temp.c('pnz'), pg_temp.itens('pa', 1))),
  'Sem acesso a esta loja [sem_acesso_loja]', 'ES-04 · operador de outra loja (LEM) não transfere na PNZ');

-- ───────── período das transferências: não aceita futuro (data da loja, não do servidor UTC) ─────────
select pg_temp.como('gerente');
set local app.agora = '2026-12-03 21:30:00-03';
select is(pg_temp.tenta(format($$select public.transferencias_resumo(%L, '2026-12-03', '2026-12-04')$$, pg_temp.c('pnz'))),
  'Período inválido (fim antes do início ou data futura) [periodo_invalido]', 'ES-04 · 21:30 de 03/12 em Recife (já 04/12 em UTC): fim em 04/12 é futuro e é recusado');
select is(pg_temp.tenta(format($$select public.transferencias_resumo(%L, '2026-12-03', '2026-12-03')$$, pg_temp.c('pnz'))), 'ok', 'ES-04 · período terminando hoje é aceito');
select is(pg_temp.tenta(format($$select public.transferencias_resumo(%L, '2026-12-04', '2026-12-03')$$, pg_temp.c('pnz'))),
  'Período inválido (fim antes do início ou data futura) [periodo_invalido]', 'ES-04 · fim antes do início é recusado');
set local app.agora = '2026-12-04 00:00:00-03';
select is(pg_temp.tenta(format($$select public.transferencias_resumo(%L, '2026-12-03', '2026-12-04')$$, pg_temp.c('pnz'))), 'ok',
  'ES-04 · à meia-noite o dia 04/12 passa a valer como hoje');

select * from finish();
