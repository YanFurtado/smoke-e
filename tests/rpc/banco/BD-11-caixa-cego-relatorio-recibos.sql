-- BD-11 · resumo_caixa no fechamento cego (esperado, diferença e totais), relatorio('vendas_periodo') com total_caixa e total_site,
--         recibos_cliente com loja_id, substitui_recibo_id e desfeito_em
-- requer: public.resumo_caixa(uuid), public.fechar_caixa(uuid, jsonb), public.lancar_divergencia(uuid, uuid, numeric, text, text),
--         public.relatorio(text, uuid, date, date, uuid, uuid), public.recibos_cliente(uuid)   (migrações 1020, 1030 e 1040)
--
-- Dados: BD-08 (PNZ, Terminal 01 de arthur, admin.teste). Caixa novo aberto às 10:00 com fundo de R$ 100,00:
--   DAV A R$ 58,00 em dinheiro (pago com R$ 100,00, troco R$ 42,00) · DAV B R$ 18,00 em PIX · DAV C R$ 22,00 a prazo (1x) ·
--   suprimento de R$ 10,00 · sangria de R$ 20,00  →  gaveta esperada = 100 + 58 + 10 − 20 = R$ 148,00.
select plan(37);

set local app.agora = '2026-12-03 10:00:00-03';

-- ───────── preâmbulo comum dos testes de dinheiro (cada arquivo é autossuficiente) ─────────
create temp table ctx (k text primary key, v text);
create function pg_temp.c(chave text) returns text language sql stable as $$ select v from ctx where k = chave $$;
create function pg_temp.como(p_login text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = p_login), 'role', 'authenticated')::text, true)
$$;
create function pg_temp.uid(p_login text) returns uuid language sql stable as $$ select id from public.usuarios where login = p_login $$;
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

-- Linha de uma forma no resumo do caixa
create function pg_temp.f(p_tipo text, p_campo text) returns numeric language sql stable as $$
  select round((e ->> p_campo)::numeric, 2) from jsonb_array_elements(public.resumo_caixa(pg_temp.c('cx')::uuid) -> 'por_forma') e where e ->> 'tipo' = p_tipo
$$;
create function pg_temp.r(p_campo text) returns numeric language sql stable as $$ select round((public.resumo_caixa(pg_temp.c('cx')::uuid) ->> p_campo)::numeric, 2) $$;
create function pg_temp.n_formas() returns integer language sql stable as $$ select jsonb_array_length(public.resumo_caixa(pg_temp.c('cx')::uuid) -> 'por_forma') $$;
-- totais.* do relatório de vendas do dia, na loja PNZ, como admin
create function pg_temp.rel(p_campo text) returns numeric language sql stable as $$
  select (public.relatorio('vendas_periodo', pg_temp.c('pnz')::uuid, public.hoje(), public.hoje()) -> 'totais' ->> p_campo)::numeric
$$;

do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  t1 uuid := (select id from public.terminais where loja_id = pnz and numero = 1);
  pa uuid := (select id from public.produtos where descricao = 'Isqueiro Clipper Grande');
  pb uuid := (select id from public.produtos where descricao = 'Carvão de coco 1 kg');
  cx uuid; cli uuid; va uuid; vb uuid; vc uuid;
begin
  assert pa is not null and pb is not null and t1 is not null, 'dados de teste (BD-08) ausentes: rode scripts/db/semear.sh';
  update public.usuarios set auth_id = gen_random_uuid(), senha_hash = extensions.crypt('111111', extensions.gen_salt('bf'))
   where login in ('arthur', 'admin.teste');
  update public.produtos set preco_venda = 18.00, preco_atacado = null where id = pa;
  update public.produtos set preco_venda = 22.00, preco_atacado = null where id = pb;
  update public.configuracoes set fechamento_cego = false where loja_id = pnz;
  update public.caixas set fechado_em = greatest(public.agora(), aberto_em) where terminal_id = t1 and fechado_em is null;
  update public.vendas set situacao = 'cancelada' where terminal_id = t1 and situacao = 'aberta';
  perform pg_temp.como('arthur');
  cx := public.abrir_caixa(t1, '111111', 100);
  perform pg_temp.como('admin.teste');
  perform public.estoque_entrada(pnz, pa, 'frente', 200, 'ajuste_inventario');
  perform public.estoque_entrada(pnz, pb, 'frente', 200, 'ajuste_inventario');
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente QA BD-11', '87999990011', 1000) returning id into cli;
  insert into ctx values ('pnz', pnz), ('t1', t1), ('cx', cx), ('cli', cli);
  -- base do relatório do dia (antes das vendas deste teste; o banco de teste pode ter vendas de outras rodadas hoje)
  insert into ctx values ('rel_total_0', pg_temp.rel('total')::text), ('rel_caixa_0', pg_temp.rel('total_caixa')::text), ('rel_site_0', pg_temp.rel('total_site')::text);
  va := pg_temp.vender('arthur', t1, jsonb_build_array(jsonb_build_object('produto_id', pa, 'quantidade', 2), jsonb_build_object('produto_id', pb, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'dinheiro'), 'valor', 100)));
  vb := pg_temp.vender('arthur', t1, jsonb_build_array(jsonb_build_object('produto_id', pa, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 18)));
  vc := pg_temp.vender('arthur', t1, jsonb_build_array(jsonb_build_object('produto_id', pb, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'prazo'), 'valor', 22)), cli,
    jsonb_build_object('parcelas', 1, 'primeiro_vencimento', '2027-01-02'));
  perform pg_temp.como('admin.teste');
  perform public.suprimento(cx, 10, 'Troco extra');
  perform public.sangria(cx, 20, 'Depósito');
  insert into ctx values ('va', va), ('vb', vb), ('vc', vc);
end $$;

-- ───────── resumo_caixa com o caixa aberto: sem informado, sem diferença; esperado já calculado ─────────
select pg_temp.como('arthur');
select is(pg_temp.r('dinheiro_gaveta'), 148.00::numeric, 'BD-11 · preparo: dinheiro na gaveta R$ 148,00 (100 + 58 + 10 − 20)');
select is(pg_temp.f('dinheiro', 'esperado'), 148.00::numeric, 'BD-11 · aberto: dinheiro esperado = a gaveta (R$ 148,00), não o total vendido (R$ 58,00)');
select is(pg_temp.f('pix', 'esperado'), 18.00::numeric, 'BD-11 · aberto: PIX esperado R$ 18,00');
select is(pg_temp.f('dinheiro', 'diferenca') is null and pg_temp.f('pix', 'diferenca') is null, true, 'BD-11 · aberto: diferenca é null em todas as formas (ninguém informou)');
select is(pg_temp.r('informado_total') is null and pg_temp.r('diferenca_total') is null and pg_temp.r('esperado_total') is null, true,
  'BD-11 · aberto: informado_total, esperado_total e diferenca_total são null');

-- ───────── fechamento cego: dinheiro 145 (gaveta 148), PIX 18, PRAZO 0 ─────────
do $$
begin
  update public.configuracoes set fechamento_cego = true where loja_id = pg_temp.c('pnz')::uuid;
  perform pg_temp.como('arthur');
  perform public.fechar_caixa(pg_temp.c('cx')::uuid, jsonb_build_object(
    pg_temp.forma('PNZ', 'dinheiro')::text, 145, pg_temp.forma('PNZ', 'pix')::text, 18, pg_temp.forma('PNZ', 'prazo')::text, 0));
end $$;
select is(pg_temp.f('dinheiro', 'informado'), 145.00::numeric, 'BD-11 · cego: o dinheiro informado foi R$ 145,00');
select is(pg_temp.f('dinheiro', 'diferenca'), -3.00::numeric, 'BD-11 · cego: dinheiro compara com a gaveta (R$ 148,00): diferença −R$ 3,00 (e não −R$ 87,00 contra o total vendido)');
select is(pg_temp.f('pix', 'diferenca'), 0.00::numeric, 'BD-11 · cego: PIX conferido, diferença zero');
select is(pg_temp.f('prazo', 'diferenca'), -22.00::numeric, 'BD-11 · cego: PRAZO informado 0 contra R$ 22,00 de líquido: diferença −R$ 22,00 na linha');
select is(pg_temp.r('informado_total'), 163.00::numeric, 'BD-11 · cego: informado_total = 145 + 18 (PRAZO e crédito do cliente não entram, como no total recebido)');
select is(pg_temp.r('esperado_total'), 166.00::numeric, 'BD-11 · cego: esperado_total = 148 (gaveta) + 18');
select is(pg_temp.r('diferenca_total'), -3.00::numeric, 'BD-11 · cego: diferenca_total = −R$ 3,00');
select is(pg_temp.r('dinheiro_gaveta'), 148.00::numeric, 'BD-11 · o que já existia não mudou: dinheiro_gaveta R$ 148,00');
select is(pg_temp.r('total_recebido'), 76.00::numeric, 'BD-11 · o que já existia não mudou: total_recebido R$ 76,00 (58 + 18; PRAZO fora)');
select is(pg_temp.f('dinheiro', 'total'), 58.00::numeric, 'BD-11 · o que já existia não mudou: total do dinheiro R$ 58,00');
select is((select (resumo ->> 'diferenca_total')::numeric from public.caixas where id = pg_temp.c('cx')::uuid), -3.00::numeric,
  'BD-11 · o retrato gravado no fechamento (caixas.resumo) já traz diferenca_total');
select is((select (e ->> 'diferenca')::numeric from public.caixas c, jsonb_array_elements(c.resumo -> 'por_forma') e where c.id = pg_temp.c('cx')::uuid and e ->> 'tipo' = 'dinheiro'),
  -3.00::numeric, 'BD-11 · e a diferença do dinheiro por forma');

-- ───────── como a divergência: o "sistema" do dinheiro é a gaveta, o mesmo esperado ─────────
select pg_temp.como('admin.teste');
do $$ begin insert into ctx values ('div', public.lancar_divergencia(pg_temp.c('cx')::uuid, pg_temp.forma('PNZ', 'dinheiro'), 145, 'Erro de troco')::text); end $$;
select is((select valor_sistema from public.divergencias where id = pg_temp.c('div')::uuid), pg_temp.f('dinheiro', 'esperado'),
  'BD-11 · lancar_divergencia compara o dinheiro com o mesmo valor do esperado (gaveta)');

-- ───────── forma não informada, forma informada sem movimento, caixa sem valores informados ─────────
update public.caixas set valores_informados = jsonb_build_object(pg_temp.forma('PNZ', 'dinheiro')::text, 145) where id = pg_temp.c('cx')::uuid;
select is(pg_temp.f('pix', 'diferenca') is null and pg_temp.f('pix', 'informado') is null, true, 'BD-11 · forma que o operador não informou: diferenca null');
select is(pg_temp.r('informado_total') || '/' || pg_temp.r('esperado_total') || '/' || pg_temp.r('diferenca_total'), '145.00/148.00/-3.00',
  'BD-11 · os totais somam só o que foi informado (o PIX sem valor não entra em nenhum dos três)');
update public.caixas set valores_informados = jsonb_build_object(pg_temp.forma('PNZ', 'dinheiro')::text, 145, pg_temp.forma('PNZ', 'debito')::text, 5)
 where id = pg_temp.c('cx')::uuid;
select is(pg_temp.f('debito', 'diferenca'), 5.00::numeric, 'BD-11 · forma informada sem movimento (Débito R$ 5,00) aparece em por_forma, diferença +R$ 5,00');
select is(pg_temp.f('debito', 'total'), 0.00::numeric, 'BD-11 · e com total zero');
select is(pg_temp.r('informado_total') || '/' || pg_temp.r('esperado_total') || '/' || pg_temp.r('diferenca_total'), '150.00/148.00/2.00',
  'BD-11 · ela entra nos totais: informado 150, esperado 148, diferença +R$ 2,00');
update public.caixas set valores_informados = null where id = pg_temp.c('cx')::uuid;
select is(pg_temp.r('informado_total') is null and pg_temp.r('diferenca_total') is null and pg_temp.f('dinheiro', 'diferenca') is null, true,
  'BD-11 · caixa fechado sem valores informados (fechamento normal): diferenca e totais null');
select is(pg_temp.n_formas(), 3, 'BD-11 · e sem a forma informada sem movimento, por_forma volta a 3 linhas (dinheiro, PIX e PRAZO)');

-- ───────── relatorio('vendas_periodo'): total_caixa e total_site ─────────
select pg_temp.como('admin.teste');
select is(pg_temp.rel('total'), pg_temp.c('rel_total_0')::numeric + 98.00, 'BD-11 · relatório: total do dia subiu R$ 98,00 (58 + 18 + 22), como antes');
select is(pg_temp.rel('total_caixa'), pg_temp.c('rel_caixa_0')::numeric + 98.00, 'BD-11 · relatório: total_caixa subiu os mesmos R$ 98,00');
select is(pg_temp.rel('total_site'), pg_temp.c('rel_site_0')::numeric, 'BD-11 · relatório: total_site não mudou (nenhuma venda do site neste teste)');
-- simula o pedido do site concluído (venda sem caixa e sem terminal): a venda B de R$ 18,00 vira do site
update public.vendas set origem = 'site', caixa_id = null, terminal_id = null where id = pg_temp.c('vb')::uuid;
select is(pg_temp.rel('total_site'), pg_temp.c('rel_site_0')::numeric + 18.00, 'BD-11 · relatório: a venda do site entra em total_site (+R$ 18,00)');
select is(pg_temp.rel('total_caixa'), pg_temp.c('rel_caixa_0')::numeric + 80.00, 'BD-11 · relatório: e sai de total_caixa (58 + 22 = R$ 80,00)');
select is(pg_temp.rel('total'), pg_temp.c('rel_total_0')::numeric + 98.00, 'BD-11 · relatório: total continua igual (caixa + site)');

-- ───────── recibos_cliente: loja_id, substitui_recibo_id e desfeito_em ─────────
do $$
declare
  cli uuid := pg_temp.c('cli')::uuid;
  titulo uuid := (select id from public.titulos where venda_id = pg_temp.c('vc')::uuid);
  pagamento jsonb := jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'dinheiro'), 'valor', 22));
  r1 uuid; r2 uuid; b1 uuid;
begin
  assert titulo is not null, 'título do DAV C não nasceu';
  perform pg_temp.como('admin.teste');
  r1 := public.dar_baixa(array[titulo], 22, pagamento);
  b1 := (select id from public.baixas where recibo_id = r1);
  insert into ctx values ('r1', r1::text), ('b1', b1::text);
end $$;
select is((select loja_id from public.recibos_cliente(pg_temp.c('cli')::uuid) where recibo_id = pg_temp.c('r1')::uuid), pg_temp.c('pnz')::uuid, 'BD-11 · recibos_cliente traz loja_id');
select is((select substitui_recibo_id is null and desfeito_em is null and not desfeito from public.recibos_cliente(pg_temp.c('cli')::uuid) where recibo_id = pg_temp.c('r1')::uuid),
  true, 'BD-11 · recibo novo: sem substitui_recibo_id e sem desfeito_em');
do $$ begin perform public.desfazer_baixa(pg_temp.c('b1')::uuid, 'Erro de digitação'); end $$;
select is((select desfeito_em from public.recibos_cliente(pg_temp.c('cli')::uuid) where recibo_id = pg_temp.c('r1')::uuid), '2026-12-03 10:00:00-03'::timestamptz,
  'BD-11 · baixa desfeita: desfeito_em é a hora do servidor (baixas.desfeita_em)');
do $$
declare
  titulo uuid := (select id from public.titulos where venda_id = pg_temp.c('vc')::uuid);
  pagamento jsonb := jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'dinheiro'), 'valor', 22));
begin
  insert into ctx values ('r2', public.dar_baixa(array[titulo], 22, pagamento, p_substitui_recibo_id => pg_temp.c('r1')::uuid)::text);
end $$;
select is((select substitui_recibo_id from public.recibos_cliente(pg_temp.c('cli')::uuid) where recibo_id = pg_temp.c('r2')::uuid), pg_temp.c('r1')::uuid,
  'BD-11 · o recibo que substitui traz o id do recibo substituído (substitui_recibo_id)');
select is((select substitui_numero from public.recibos_cliente(pg_temp.c('cli')::uuid) where recibo_id = pg_temp.c('r2')::uuid),
  (select numero from public.recibos where id = pg_temp.c('r1')::uuid), 'BD-11 · e continua trazendo substitui_numero');
select is((select desfeito_em is null from public.recibos_cliente(pg_temp.c('cli')::uuid) where recibo_id = pg_temp.c('r2')::uuid), true, 'BD-11 · o recibo novo não tem desfeito_em');

select * from finish();
