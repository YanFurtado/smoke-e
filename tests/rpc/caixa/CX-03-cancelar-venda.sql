-- CX-03 · cancelar venda finalizada: previa_cancelamento e cancelar_venda_finalizada contra o banco real
-- requer: public.previa_cancelamento(uuid), public.cancelar_venda_finalizada(uuid, text, text, uuid), public.cancelamentos, public.importar_dav_nfce(uuid, uuid)
--
-- Dados: BD-08 (PNZ, Terminal 01, usuários arthur/bruno/admin.teste). Tudo o que o teste cria some no rollback.
-- Relógio: app.agora fixo; o caixa do Terminal 01 é aberto aqui, às 10:00.
select plan(58);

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

-- Preparação: senhas conhecidas, caixa novo, produtos com preço fixo e cliente com crédito
do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  t1 uuid := (select id from public.terminais where loja_id = pnz and numero = 1);
  pa uuid := (select id from public.produtos where descricao = 'Isqueiro Clipper Grande');
  pb uuid := (select id from public.produtos where descricao = 'Carvão de coco 1 kg');
  cx uuid; cli uuid;
begin
  assert pa is not null and pb is not null and t1 is not null, 'dados de teste (BD-08) ausentes: rode scripts/db/semear.sh';
  -- sem conta no Auth a senha conferida é a local (senha_hash): fixa 111111 só nesta transação
  update public.usuarios set auth_id = gen_random_uuid(), senha_hash = extensions.crypt('111111', extensions.gen_salt('bf'))
   where login in ('arthur', 'bruno', 'admin.teste', 'beatriz');
  update public.produtos set preco_venda = 18.00, preco_atacado = null where id = pa;
  update public.produtos set preco_venda = 22.00, preco_atacado = null where id = pb;
  update public.caixas set fechado_em = greatest(public.agora(), aberto_em) where terminal_id = t1 and fechado_em is null;
  perform pg_temp.como('arthur');
  cx := public.abrir_caixa(t1, '111111', 100);
  perform pg_temp.como('admin.teste');
  perform public.estoque_entrada(pnz, pa, 'frente', 200, 'ajuste_inventario');
  perform public.estoque_entrada(pnz, pb, 'frente', 200, 'ajuste_inventario');
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente QA CX-03', '87999990003', 1000) returning id into cli;
  perform public.ajustar_credito_cliente(cli, 'adicionar', 40, 'QA CX-03');
  insert into ctx values ('pnz', pnz), ('t1', t1), ('pa', pa), ('pb', pb), ('cx', cx), ('cli', cli),
    ('frente_pa', interno.saldo(pnz, pa, 'frente')::text), ('frente_pb', interno.saldo(pnz, pb, 'frente')::text),
    ('fundo_pa', interno.saldo(pnz, pa, 'fundo')::text);
end $$;

-- Venda A: DAV só em dinheiro, 2 × R$ 18,00 + 1 × R$ 22,00 = R$ 58,00, pago com R$ 100,00 (troco R$ 42,00)
-- Venda B: DAV com cliente, R$ 15,00 de crédito + R$ 25,00 de PIX = R$ 40,00
do $$
declare
  t1 uuid := pg_temp.c('t1')::uuid;
  pa uuid := pg_temp.c('pa')::uuid; pb uuid := pg_temp.c('pb')::uuid; cli uuid := pg_temp.c('cli')::uuid;
  va uuid; vb uuid;
begin
  va := pg_temp.vender('arthur', t1,
    jsonb_build_array(jsonb_build_object('produto_id', pa, 'quantidade', 2), jsonb_build_object('produto_id', pb, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'dinheiro'), 'valor', 100)));
  vb := pg_temp.vender('arthur', t1,
    jsonb_build_array(jsonb_build_object('produto_id', pa, 'quantidade', 1), jsonb_build_object('produto_id', pb, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'credito_cliente'), 'valor', 15),
                      jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 25)), cli);
  insert into ctx values ('va', va), ('vb', vb),
    ('frente_pa_vendido', interno.saldo((select id from public.lojas where codigo = 'PNZ'), pa, 'frente')::text);
end $$;

-- ───────── previa_cancelamento da venda A (dinheiro com troco) ─────────
select pg_temp.como('arthur');
select is((public.previa_cancelamento(pg_temp.c('va')::uuid) ->> 'pode_cancelar')::boolean, true,
  'CX-03 · previa: venda finalizada em dinheiro pode ser cancelada');
select is((public.previa_cancelamento(pg_temp.c('va')::uuid) ->> 'dinheiro_devolver')::numeric, 58.00::numeric,
  'CX-03 · previa: dinheiro a devolver = R$ 100,00 recebidos - R$ 42,00 de troco = R$ 58,00');
select is(jsonb_array_length(public.previa_cancelamento(pg_temp.c('va')::uuid) -> 'produtos'), 2,
  'CX-03 · previa: lista os 2 produtos que voltam à frente');
select is((public.previa_cancelamento(pg_temp.c('va')::uuid) ->> 'sai_do_historico')::boolean, false,
  'CX-03 · previa: venda sem cliente não sai de histórico nenhum');

-- ───────── previa da venda B (crédito + PIX, com cliente) ─────────
select is((public.previa_cancelamento(pg_temp.c('vb')::uuid) ->> 'credito_volta')::numeric, 15.00::numeric,
  'CX-03 · previa: crédito que volta = R$ 15,00 pagos com crédito do cliente');
select is(public.previa_cancelamento(pg_temp.c('vb')::uuid) #>> '{estornos,0,forma}', 'PIX',
  'CX-03 · previa: estorno de PIX aparece na lista de estornos');
select is((public.previa_cancelamento(pg_temp.c('vb')::uuid) #>> '{estornos,0,valor}')::numeric, 25.00::numeric,
  'CX-03 · previa: estorno de PIX de R$ 25,00');
select is((public.previa_cancelamento(pg_temp.c('vb')::uuid) ->> 'sai_do_historico')::boolean, true,
  'CX-03 · previa: venda com cliente sai do histórico dele');

-- ───────── senha do supervisor: sem a permissão, token obrigatório ─────────
select pg_temp.como('arthur');
select is(pg_temp.tenta(format($$select public.cancelar_venda_finalizada(%L, 'cliente_desistiu')$$, pg_temp.c('va'))),
  'Esta função pede a senha do supervisor [senha_supervisor]',
  'CX-03 · operador sem token: "Esta função pede a senha do supervisor"');
select is(pg_temp.tenta(format($$select public.autorizar('venda.cancelar_finalizada', %L, '111111')$$, pg_temp.uid('arthur'))),
  'Só Administrador, Gerente ou Supervisor de caixa podem autorizar [sem_direito]',
  'CX-03 · operador não autoriza a si mesmo (perfil sem direito)');
-- senha errada não lança exceção (1000): devolve null e grava a tentativa; o wrapper de src/lib/rpc vira ErroRpc('senha_incorreta', 'Senha incorreta')
select is((select public.autorizar('venda.cancelar_finalizada', pg_temp.uid('bruno'), '000000') is null),
  true,
  'CX-03 · senha errada do supervisor: devolve null (o wrapper mostra "Senha incorreta")');
select is(pg_temp.tenta(format($$select public.cancelar_venda_finalizada(%L, 'cliente_desistiu', null, %L)$$, pg_temp.c('va'),
  public.autorizar('venda.devolucao_autorizar', pg_temp.uid('bruno'), '111111'))),
  'Autorização inválida. Peça a senha de novo [token_invalido]',
  'CX-03 · token de outra ação não vale para cancelar venda');
select is(pg_temp.tenta(format($$select public.cancelar_venda_finalizada(%L, 'inventado')$$, pg_temp.c('va'))),
  'Escolha o motivo [motivo_obrigatorio]',
  'CX-03 · motivo fora da lista é recusado');
select is(pg_temp.tenta(format($$select public.cancelar_venda_finalizada(%L, 'outro', '  ')$$, pg_temp.c('va'))),
  'Descreva o motivo [observacao_obrigatoria]',
  'CX-03 · motivo "outro" exige a descrição');
select is((select situacao from public.vendas where id = pg_temp.c('va')::uuid), 'finalizada',
  'CX-03 · as recusas não cancelaram nada: a venda A continua finalizada');

-- ───────── cancelar a venda A com a senha do supervisor ─────────
do $$
declare tok uuid; canc uuid;
begin
  perform pg_temp.como('arthur');
  tok := public.autorizar('venda.cancelar_finalizada', pg_temp.uid('bruno'), '111111', 'Cliente desistiu');
  canc := public.cancelar_venda_finalizada(pg_temp.c('va')::uuid, 'cliente_desistiu', null, tok);
  insert into ctx values ('canc_a', canc), ('tok_a', tok);
end $$;

select is((select situacao from public.vendas where id = pg_temp.c('va')::uuid), 'cancelada',
  'CX-03 · cancelada com token do supervisor: venda vira "cancelada"');
select is((select cancelada_por from public.vendas where id = pg_temp.c('va')::uuid), pg_temp.uid('arthur'),
  'CX-03 · cancelada_por é o operador que pediu, cancelada_em é a hora do servidor');
select is((select cancelada_em from public.vendas where id = pg_temp.c('va')::uuid), '2026-12-03 10:00:00-03'::timestamptz,
  'CX-03 · cancelada_em = hora do servidor (app.agora)');
select is(interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pa')::uuid, 'frente'), pg_temp.c('frente_pa_vendido')::int + 2,
  'CX-03 · estoque volta à Frente: os 2 isqueiros da venda A retornam');
select is(interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pb')::uuid, 'frente'), pg_temp.c('frente_pb')::int - 1,
  'CX-03 · estoque volta à Frente: o carvão da venda A volta (falta só o da venda B, ainda finalizada)');
select is(interno.saldo(pg_temp.c('pnz')::uuid, pg_temp.c('pa')::uuid, 'fundo'), pg_temp.c('fundo_pa')::int,
  'CX-03 · o Fundo de loja não é mexido pelo cancelamento');
select is((select count(*)::int from public.estoque_movimentos m where m.origem_id = pg_temp.c('va')::uuid and m.tipo = 'venda_cancelada'
           and m.local = 'frente' and m.quantidade > 0 and m.motivo = 'cliente_desistiu'), 2,
  'CX-03 · cada produto gera um movimento "venda_cancelada" positivo na Frente, com o motivo');
select is((select dinheiro_devolvido from public.cancelamentos where venda_id = pg_temp.c('va')::uuid), 58.00::numeric,
  'CX-03 · cancelamentos registra o dinheiro devolvido (R$ 58,00, já sem o troco)');
select is((select credito_devolvido from public.cancelamentos where venda_id = pg_temp.c('va')::uuid), 0.00::numeric,
  'CX-03 · cancelamentos: venda A não devolve crédito');
select is((select usuario_id from public.cancelamentos where venda_id = pg_temp.c('va')::uuid), pg_temp.uid('arthur'),
  'CX-03 · cancelamentos guarda quem cancelou (operador)');
select is((select autorizador_id from public.cancelamentos where venda_id = pg_temp.c('va')::uuid), pg_temp.uid('bruno'),
  'CX-03 · cancelamentos guarda quem autorizou (supervisor da senha)');
select is((select caixa_id from public.cancelamentos where venda_id = pg_temp.c('va')::uuid), pg_temp.c('cx')::uuid,
  'CX-03 · cancelamentos entra no caixa aberto do terminal');
select is((select count(*)::int from public.autorizacoes a where a.acao = 'venda.cancelar_finalizada' and a.registro_id = pg_temp.c('va')::uuid
           and a.usuario_id = pg_temp.uid('arthur') and a.autorizador_id = pg_temp.uid('bruno') and not a.direto
           and a.token_id = pg_temp.c('tok_a')::uuid), 1,
  'CX-03 · autorizacoes grava quem fez, quem autorizou, a ação e o token');
select is(pg_temp.tenta(format($$select public.cancelar_venda_finalizada(%L, 'cliente_desistiu', null, %L)$$, pg_temp.c('va'), pg_temp.c('tok_a'))),
  'Esta venda não está finalizada [cancelamento_bloqueado]',
  'CX-03 · cancelar de novo a mesma venda é recusado');

-- ───────── token de uso único: o mesmo token não cancela uma segunda venda ─────────
do $$
declare tok uuid;
begin
  perform pg_temp.como('arthur');
  tok := public.autorizar('venda.cancelar_finalizada', pg_temp.uid('bruno'), '111111');
  perform public.cancelar_venda_finalizada(pg_temp.c('vb')::uuid, 'erro_lancamento', null, tok);
  insert into ctx values ('tok_b', tok);
end $$;

-- ───────── venda B cancelada: crédito volta ao cliente, PIX vai para estorno ─────────
select is((select credito_saldo from public.clientes where id = pg_temp.c('cli')::uuid), 40.00::numeric,
  'CX-03 · crédito usado na venda volta ao cliente: saldo de R$ 25,00 de volta a R$ 40,00');
select is((select valor from public.credito_movimentos where venda_id = pg_temp.c('vb')::uuid and origem = 'estorno_cancelamento'), 15.00::numeric,
  'CX-03 · credito_movimentos registra o estorno de R$ 15,00');
select is((select credito_devolvido from public.cancelamentos where venda_id = pg_temp.c('vb')::uuid), 15.00::numeric,
  'CX-03 · cancelamentos: crédito devolvido R$ 15,00');
select is((select estornos #>> '{0,tipo}' from public.cancelamentos where venda_id = pg_temp.c('vb')::uuid), 'pix',
  'CX-03 · cancelamentos: PIX de R$ 25,00 listado para estorno');

-- uma terceira venda para provar que o token da B não vale de novo
do $$
declare vc uuid := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 18)));
begin
  insert into ctx values ('vc', vc);
end $$;
select pg_temp.como('arthur');
select is(pg_temp.tenta(format($$select public.cancelar_venda_finalizada(%L, 'cliente_desistiu', null, %L)$$, pg_temp.c('vc'), pg_temp.c('tok_b'))),
  'Esta autorização já foi usada. Peça a senha de novo [token_usado]',
  'CX-03 · token de uso único: o mesmo token não cancela outra venda');

-- supervisor tem a permissão: cancela sem token, e a autorização fica como "direta"
select pg_temp.como('bruno');
select is(pg_temp.tenta(format($$select public.cancelar_venda_finalizada(%L, 'produto_defeito')$$, pg_temp.c('vc'))), 'ok',
  'CX-03 · supervisor cancela sem pedir senha (tem a permissão)');
select is((select direto from public.autorizacoes a where a.registro_id = pg_temp.c('vc')::uuid and a.acao = 'venda.cancelar_finalizada'), true,
  'CX-03 · autorizacoes marca "direto" quando quem cancela já tem a permissão');

-- ───────── bloqueio: prazo com parcela paga só cancela depois de desfazer a baixa ─────────
do $$
declare vd uuid; cli uuid := pg_temp.c('cli')::uuid; tit uuid; bx uuid; rec uuid;
begin
  vd := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 5)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'prazo'), 'valor', 90)), cli,
    jsonb_build_object('parcelas', 3, 'primeiro_vencimento', '2027-01-02'));
  select id into tit from public.titulos where venda_id = vd and parcela = 1;
  insert into ctx values ('vd', vd), ('tit_d', tit);
end $$;
select pg_temp.como('arthur');
select is((public.previa_cancelamento(pg_temp.c('vd')::uuid) ->> 'prazo_cancelado')::numeric, 90.00::numeric,
  'CX-03 · previa de venda a prazo: R$ 90,00 em parcelas abertas serão canceladas');
select is((select count(*)::int from public.titulos where venda_id = pg_temp.c('vd')::uuid and situacao = 'aberto'), 3,
  'CX-03 · venda a prazo em 3x gerou 3 títulos em aberto');

do $$
begin
  perform pg_temp.como('admin.teste');
  perform public.dar_baixa(array[pg_temp.c('tit_d')::uuid], 30.00,
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 30)));
  insert into ctx values ('baixa_d', (select id::text from public.baixas where cliente_id = pg_temp.c('cli')::uuid and desfeita_em is null order by criado_em desc limit 1));
end $$;
select pg_temp.como('bruno');
select is(public.previa_cancelamento(pg_temp.c('vd')::uuid) ->> 'bloqueio',
  'Esta venda tem parcela paga: primeiro desfaça as baixas em Contas a receber',
  'CX-03 · venda a prazo com parcela paga: bloqueado até desfazer as baixas');
select is(pg_temp.tenta(format($$select public.cancelar_venda_finalizada(%L, 'cliente_desistiu')$$, pg_temp.c('vd'))),
  'Esta venda tem parcela paga: primeiro desfaça as baixas em Contas a receber [cancelamento_bloqueado]',
  'CX-03 · cancelar_venda_finalizada recusa venda a prazo com parcela paga');

do $$
begin
  perform pg_temp.como('admin.teste');
  perform public.desfazer_baixa(pg_temp.c('baixa_d')::uuid, 'Baixa lançada na parcela errada');
  perform pg_temp.como('bruno');
  perform public.cancelar_venda_finalizada(pg_temp.c('vd')::uuid, 'cliente_desistiu');
end $$;
select is((select count(*)::int from public.titulos where venda_id = pg_temp.c('vd')::uuid and situacao = 'cancelado' and cancelado_em is not null), 3,
  'CX-03 · desfeita a baixa, o cancelamento cancela as 3 parcelas do prazo');
select is((select coalesce(sum(principal_aberto), 0) from public.titulos where cliente_id = pg_temp.c('cli')::uuid and situacao = 'aberto'), 0.00::numeric,
  'CX-03 · o cliente fica sem nada em aberto depois do cancelamento a prazo');

-- ───────── bloqueio: venda que já teve devolução ─────────
do $$
declare ve uuid; item uuid;
begin
  ve := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 1), jsonb_build_object('produto_id', pg_temp.c('pb')::uuid, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'dinheiro'), 'valor', 40)));
  select id into item from public.venda_itens where venda_id = ve and produto_id = pg_temp.c('pa')::uuid;
  perform public.registrar_devolucao(ve, jsonb_build_array(jsonb_build_object('venda_item_id', item, 'quantidade', 1)), 'dinheiro');
  insert into ctx values ('ve', ve);
end $$;
select pg_temp.como('bruno');
select is(public.previa_cancelamento(pg_temp.c('ve')::uuid) ->> 'bloqueio', 'Venda que já teve devolução não pode ser cancelada',
  'CX-03 · venda com devolução não cancela (bloqueio na prévia)');
select is(pg_temp.tenta(format($$select public.cancelar_venda_finalizada(%L, 'cliente_desistiu')$$, pg_temp.c('ve'))),
  'Venda que já teve devolução não pode ser cancelada [cancelamento_bloqueado]',
  'CX-03 · cancelar_venda_finalizada recusa venda com devolução');

-- ───────── bloqueio: DAV importado no NFC-e, e NFC-e ainda aguardando a SEFAZ ─────────
do $$
declare vf uuid; nova uuid;
begin
  vf := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pb')::uuid, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 22)));
  perform pg_temp.como('admin.teste');
  nova := public.importar_dav_nfce(vf, pg_temp.c('t1')::uuid);
  insert into ctx values ('vf', vf), ('nfce_f', nova);
end $$;
select pg_temp.como('bruno');
select is(public.previa_cancelamento(pg_temp.c('vf')::uuid) ->> 'bloqueio', 'DAV importado: cancele a NFC-e',
  'CX-03 · DAV importado no NFC-e não cancela: "cancele a NFC-e"');
select is(public.previa_cancelamento(pg_temp.c('nfce_f')::uuid) ->> 'bloqueio', 'Esta venda não está finalizada',
  'CX-03 · NFC-e aguardando autorização da SEFAZ não cancela por aqui');

-- ───────── resumo do caixa: venda cancelada no mesmo caixa sai do fechamento ─────────
-- sobram no caixa: venda E (R$ 40,00 em dinheiro, com R$ 18,00 devolvidos em dinheiro) e o DAV F (PIX)
select pg_temp.como('arthur');
select is((public.resumo_caixa(pg_temp.c('cx')::uuid) ->> 'dinheiro_gaveta')::numeric, 122.00::numeric,
  'CX-03 · gaveta: fundo 100,00 + venda 40,00 - devolução 18,00; as 4 vendas canceladas no mesmo caixa não contam');
select is((public.resumo_caixa(pg_temp.c('cx')::uuid) ->> 'davs_cancelados')::int, 4,
  'CX-03 · fechamento mostra 4 DAVs cancelados (A, B, C e D)');
select is((public.resumo_caixa(pg_temp.c('cx')::uuid) ->> 'cancelamentos_dinheiro')::numeric, 0.00::numeric,
  'CX-03 · cancelamento no mesmo caixa não vira saída extra de dinheiro (a venda já saiu do resumo)');

-- ───────── bloqueio: caixa fechado ─────────
do $$
declare vg uuid;
begin
  -- venda em dinheiro (R$ 20,00 para R$ 18,00: troco R$ 2,00) feita no caixa que vai fechar
  vg := pg_temp.vender('arthur', pg_temp.c('t1')::uuid,
    jsonb_build_array(jsonb_build_object('produto_id', pg_temp.c('pa')::uuid, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'dinheiro'), 'valor', 20)));
  -- como se a SEFAZ já tivesse autorizado a NFC-e importada (o fechamento recusa NFC-e aguardando)
  update public.vendas set situacao = 'finalizada' where id = pg_temp.c('nfce_f')::uuid;
  perform pg_temp.como('arthur');
  perform public.fechar_caixa(pg_temp.c('cx')::uuid);
  insert into ctx values ('vg', vg);
end $$;
select pg_temp.como('bruno');
select is(public.previa_cancelamento(pg_temp.c('vg')::uuid) ->> 'bloqueio', 'Caixa fechado',
  'CX-03 · caixa da venda fechado e nenhum aberto no terminal: "Caixa fechado"');
select is(pg_temp.tenta(format($$select public.cancelar_venda_finalizada(%L, 'cliente_desistiu')$$, pg_temp.c('vg'))),
  'Caixa fechado [cancelamento_bloqueado]',
  'CX-03 · cancelar_venda_finalizada recusa com o caixa fechado');

-- com um caixa novo aberto no terminal, a venda do caixa antigo cancela e o registro entra no caixa de hoje
do $$
declare cx2 uuid;
begin
  perform pg_temp.como('arthur');
  cx2 := public.abrir_caixa(pg_temp.c('t1')::uuid, '111111', 100);
  insert into ctx values ('cx2', cx2);
end $$;
select pg_temp.como('bruno');
select is((public.previa_cancelamento(pg_temp.c('vg')::uuid) ->> 'pode_cancelar')::boolean, true,
  'CX-03 · com outro caixa aberto no terminal, a venda do caixa já fechado pode ser cancelada');
do $$
begin
  perform pg_temp.como('bruno');
  perform public.cancelar_venda_finalizada(pg_temp.c('vg')::uuid, 'cliente_desistiu');
end $$;
select is((select caixa_id from public.cancelamentos where venda_id = pg_temp.c('vg')::uuid), pg_temp.c('cx2')::uuid,
  'CX-03 · o cancelamento é lançado no caixa aberto, não no que já fechou');
select is((public.resumo_caixa(pg_temp.c('cx2')::uuid) ->> 'cancelamentos_dinheiro')::numeric, 18.00::numeric,
  'CX-03 · o caixa novo registra os R$ 18,00 devolvidos da venda do caixa fechado');
select is((public.resumo_caixa(pg_temp.c('cx2')::uuid) ->> 'dinheiro_gaveta')::numeric, 82.00::numeric,
  'CX-03 · gaveta do caixa novo: fundo 100,00 - R$ 18,00 devolvidos = R$ 82,00');
select is((public.resumo_caixa(pg_temp.c('cx')::uuid) ->> 'dinheiro_gaveta')::numeric, 140.00::numeric,
  'CX-03 · o caixa já fechado não muda: continua com a venda cancelada depois (100 + 40 + 18 - 18)');

-- ───────── isolamento por loja e permissões de execução ─────────
select pg_temp.como('beatriz');
select is(pg_temp.tenta(format($$select public.previa_cancelamento(%L)$$, pg_temp.c('va'))), 'Sem acesso a esta loja [sem_acesso_loja]',
  'CX-03 · operador da outra loja (LEM) não vê a prévia de venda da PNZ');
select is(has_function_privilege('authenticated', 'public.cancelar_venda_finalizada(uuid, text, text, uuid)', 'execute')
      and not has_function_privilege('anon', 'public.cancelar_venda_finalizada(uuid, text, text, uuid)', 'execute'), true,
  'CX-03 · só usuário logado executa cancelar_venda_finalizada (anon não)');

select * from finish();
