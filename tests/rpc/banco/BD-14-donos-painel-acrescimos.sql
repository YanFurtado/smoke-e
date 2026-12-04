-- BD-14 · painel dos donos: provisório limpo ao gravar, a_pagar até 500 com a_pagar_total, e os campos novos de donos_equipe (migração 1090)
-- requer: public.salvar_ajustes_loja(text, jsonb), public.salvar_bairro_entrega(uuid, text, text, numeric, boolean), public.donos_financeiro(text, text),
--         public.donos_equipe(text), public.loja_config.provisorio, public.bairros_entrega.provisorio
--
-- Dados: BD-08 (PNZ e LEM, colaboradores carla e joao da PNZ e bia da LEM com pedidos concluídos em novembro, comissões a receber, bairros provisórios da PNZ,
-- contas a pagar). Relógio fixo em 03/12/2026. Acréscimos não mudam nome nem valor do que já existia.
select plan(52);

set local app.agora = '2026-12-03 10:00:00-03';

-- ───────── preâmbulo comum (cada arquivo é autossuficiente) ─────────
create temp table ctx (k text primary key, v text);
create function pg_temp.c(chave text) returns text language sql stable as $$ select v from ctx where k = chave $$;
create function pg_temp.como(p_login text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = p_login), 'role', 'authenticated')::text, true)
$$;
create function pg_temp.uid(p_login text) returns uuid language sql stable as $$ select id from public.usuarios where login = p_login $$;
create function pg_temp.tenta(p_sql text) returns text language plpgsql as $$
declare m text; h text;
begin
  execute p_sql;
  return 'ok';
exception when others then
  get stacked diagnostics m = message_text, h = pg_exception_hint;
  return m || coalesce(' [' || nullif(h, '') || ']', '');
end $$;
-- a linha do colaborador em donos_equipe(periodo)
create function pg_temp.eq(p_slug text, p_periodo text) returns jsonb language sql stable as $$
  select x from jsonb_array_elements(public.donos_equipe(p_periodo)) x where x ->> 'slug' = p_slug
$$;
-- ───────── fim do preâmbulo ─────────

do $$
declare pnz uuid := (select id from public.lojas where codigo = 'PNZ'); lem uuid := (select id from public.lojas where codigo = 'LEM');
begin
  assert pnz is not null, 'dados de teste (BD-08) ausentes: rode scripts/db/semear.sh';
  update public.usuarios set auth_id = gen_random_uuid() where login in ('admin.teste');
  insert into ctx values ('pnz', pnz), ('lem', lem),
    ('carla', (select id from public.colaboradores where slug = 'carla' and loja_id = pnz)),
    ('joao', (select id from public.colaboradores where slug = 'joao' and loja_id = pnz)),
    ('bia', (select id from public.colaboradores where slug = 'bia' and loja_id = lem));
end $$;
select pg_temp.como('admin.teste');

-- ───────── provisório ─────────
update public.loja_config set provisorio = true;
update public.bairros_entrega set provisorio = true where loja_id = pg_temp.c('pnz')::uuid;
select is((select provisorio from public.loja_config where loja_id = pg_temp.c('pnz')::uuid), true, 'BD-14 · preparo: ajustes da PNZ provisórios');
select is(pg_temp.tenta($$select public.salvar_ajustes_loja('PNZ', '{"desconto_pix_pct": 6}')$$), 'ok', 'BD-14 · salvar_ajustes_loja: o dono grava');
select is((select provisorio from public.loja_config where loja_id = pg_temp.c('pnz')::uuid), false, 'BD-14 · salvar_ajustes_loja: a loja deixa de ser provisória');
select is((select desconto_pix_pct from public.loja_config where loja_id = pg_temp.c('pnz')::uuid), 6.00::numeric, 'BD-14 · salvar_ajustes_loja: e o valor gravado vale');
select is((select provisorio from public.loja_config where loja_id = pg_temp.c('lem')::uuid), true, 'BD-14 · salvar_ajustes_loja: a LEM, que ninguém gravou, segue provisória');
select is(pg_temp.tenta($$select public.salvar_ajustes_loja('LEM', '{}')$$), 'ok', 'BD-14 · salvar_ajustes_loja: gravar sem mudar nada também confirma os valores');
select is((select provisorio from public.loja_config where loja_id = pg_temp.c('lem')::uuid), false, 'BD-14 · salvar_ajustes_loja: e limpa o provisório da LEM');
do $$
declare b uuid := (select id from public.bairros_entrega where loja_id = pg_temp.c('pnz')::uuid and nome = 'Centro');
begin
  assert b is not null, 'o bairro Centro da PNZ vem da 0910';
  insert into ctx values ('centro', b::text);
end $$;
select is(pg_temp.tenta(format($$select public.salvar_bairro_entrega(%L, 'PNZ', 'Centro', 5.5)$$, pg_temp.c('centro'))), 'ok', 'BD-14 · salvar_bairro_entrega: o dono grava o Centro');
select is((select provisorio from public.bairros_entrega where id = pg_temp.c('centro')::uuid), false, 'BD-14 · salvar_bairro_entrega: o Centro deixa de ser provisório');
select is((select taxa from public.bairros_entrega where id = pg_temp.c('centro')::uuid), 5.50::numeric, 'BD-14 · salvar_bairro_entrega: com a taxa gravada');
select is((select count(*) from public.bairros_entrega where loja_id = pg_temp.c('pnz')::uuid and provisorio), (select count(*) - 1 from public.bairros_entrega where loja_id = pg_temp.c('pnz')::uuid),
  'BD-14 · salvar_bairro_entrega: os outros bairros seguem provisórios');
do $$ begin insert into ctx values ('novo_bairro', public.salvar_bairro_entrega(null, 'PNZ', 'BD-14 Bairro novo', 4)::text); end $$;
select is((select provisorio from public.bairros_entrega where id = pg_temp.c('novo_bairro')::uuid), false, 'BD-14 · salvar_bairro_entrega: bairro novo nasce sem a marca de provisório');
select is((select count(*) from public.loja_lojas() where codigo = 'LEM'), 1::bigint, 'BD-14 · loja_lojas segue respondendo');
select is((select provisorio from public.loja_lojas() where codigo = 'LEM'),
  (select exists (select 1 from public.bairros_entrega b where b.loja_id = l.id and b.provisorio) or l.provisorio from public.lojas l where l.codigo = 'LEM'),
  'BD-14 · loja_lojas: a LEM, com ajustes gravados, só é provisória pelos dados fiscais ou bairros que ainda sobraram');

-- ───────── donos_financeiro: a_pagar até 500 e a_pagar_total ─────────
do $$
begin
  insert into ctx values ('abertas_antes', (select count(*) from public.contas_pagar where situacao = 'aberta')::text),
    ('abertas_pnz_antes', (select count(*) from public.contas_pagar where situacao = 'aberta' and loja_id = pg_temp.c('pnz')::uuid)::text);
  insert into public.contas_pagar (loja_id, descricao, categoria, valor, vencimento)
  select pg_temp.c('pnz')::uuid, 'BD-14 conta ' || g, 'Outros', 10 + g, date '2027-01-01' + g from generate_series(1, 510) g;
end $$;
select is(jsonb_array_length(public.donos_financeiro('ALL', 'mes') -> 'a_pagar'), 500, 'BD-14 · donos_financeiro: a lista a_pagar vai até 500 (era 50)');
select is((public.donos_financeiro('ALL', 'mes') ->> 'a_pagar_total')::bigint, pg_temp.c('abertas_antes')::bigint + 510, 'BD-14 · donos_financeiro: a_pagar_total conta todas as contas abertas, sem o limite');
select is((public.donos_financeiro('PNZ', 'mes') ->> 'a_pagar_total')::bigint, pg_temp.c('abertas_pnz_antes')::bigint + 510, 'BD-14 · donos_financeiro: a_pagar_total respeita a loja pedida (PNZ)');
select is((public.donos_financeiro('LEM', 'mes') ->> 'a_pagar_total')::bigint, pg_temp.c('abertas_antes')::bigint - pg_temp.c('abertas_pnz_antes')::bigint, 'BD-14 · donos_financeiro: e a LEM');
select is(jsonb_array_length(public.donos_financeiro('LEM', 'mes') -> 'a_pagar')::bigint, pg_temp.c('abertas_antes')::bigint - pg_temp.c('abertas_pnz_antes')::bigint,
  'BD-14 · donos_financeiro: abaixo do limite a lista traz todas (a LEM)');
select is(public.donos_financeiro('ALL', 'mes') -> 'a_pagar' -> 0 ->> 'vencimento', (select min(vencimento)::text from public.contas_pagar where situacao = 'aberta'),
  'BD-14 · donos_financeiro: a lista segue ordenada pelo vencimento mais próximo');
select ok(public.donos_financeiro('ALL', 'mes') ?& array['de', 'ate', 'receita_bruta', 'descontos', 'receita', 'custo_produtos', 'despesas', 'despesas_por_categoria', 'a_pagar', 'comissoes_a_pagar'],
  'BD-14 · donos_financeiro: as chaves que já existiam continuam');
select is((public.donos_financeiro('ALL', 'mes') ->> 'comissoes_a_pagar')::numeric, (select coalesce(sum(valor), 0) from public.comissoes where situacao = 'a_receber'),
  'BD-14 · donos_financeiro: comissoes_a_pagar com o mesmo valor de antes');
select is((public.donos_financeiro('ALL', 'ano') ->> 'despesas')::numeric,
  (select coalesce(sum(valor), 0) from public.contas_pagar where situacao <> 'cancelada' and vencimento between date '2026-01-01' and date '2026-12-03'),
  'BD-14 · donos_financeiro: despesas com o mesmo valor de antes');
select is(jsonb_typeof(public.donos_financeiro('ALL', 'mes') -> 'a_pagar_total'), 'number', 'BD-14 · donos_financeiro: a_pagar_total é número (contagem)');

-- ───────── donos_equipe ─────────
select ok(pg_temp.eq('carla', 'ano') ?& array['id', 'nome', 'slug', 'loja', 'ativo', 'cor', 'meta_mensal', 'comissao_pct', 'usuario_id', 'vendido', 'pedidos', 'comissao_a_pagar', 'tarefas'],
  'BD-14 · donos_equipe: as chaves que já existiam continuam');
select ok(pg_temp.eq('carla', 'ano') ?& array['comissao_propria', 'pedidos_concluidos', 'ticket_medio', 'comissao_paga_periodo'], 'BD-14 · donos_equipe: as quatro chaves novas');
select is((pg_temp.eq('carla', 'ano') ->> 'vendido')::numeric,
  (select coalesce(sum(total), 0) from public.pedidos_site where colaborador_id = pg_temp.c('carla')::uuid and situacao = 'concluido' and interno.data_local(concluido_em) between date '2026-01-01' and date '2026-12-03'),
  'BD-14 · donos_equipe: vendido com o mesmo valor de antes');
select is((pg_temp.eq('carla', 'ano') ->> 'pedidos')::bigint,
  (select count(*) from public.pedidos_site where colaborador_id = pg_temp.c('carla')::uuid and interno.data_local(criado_em) between date '2026-01-01' and date '2026-12-03'),
  'BD-14 · donos_equipe: pedidos com o mesmo valor de antes');
select is((pg_temp.eq('carla', 'ano') ->> 'comissao_a_pagar')::numeric, (select coalesce(sum(valor), 0) from public.comissoes where colaborador_id = pg_temp.c('carla')::uuid and situacao = 'a_receber'),
  'BD-14 · donos_equipe: comissao_a_pagar com o mesmo valor de antes');
select is((pg_temp.eq('carla', 'ano') ->> 'pedidos_concluidos')::bigint,
  (select count(*) from public.pedidos_site where colaborador_id = pg_temp.c('carla')::uuid and situacao = 'concluido' and interno.data_local(concluido_em) between date '2026-01-01' and date '2026-12-03'),
  'BD-14 · donos_equipe: pedidos_concluidos conta os concluídos no período');
select ok((pg_temp.eq('carla', 'ano') ->> 'pedidos_concluidos')::bigint > 0, 'BD-14 · preparo: a Carla tem pedidos concluídos no ano');
select is((pg_temp.eq('carla', 'ano') ->> 'ticket_medio')::numeric,
  (select round(avg(total), 2) from public.pedidos_site where colaborador_id = pg_temp.c('carla')::uuid and situacao = 'concluido' and interno.data_local(concluido_em) between date '2026-01-01' and date '2026-12-03'),
  'BD-14 · donos_equipe: ticket_medio = média dos concluídos');
select is((pg_temp.eq('carla', 'ano') ->> 'ticket_medio')::numeric, round((pg_temp.eq('carla', 'ano') ->> 'vendido')::numeric / (pg_temp.eq('carla', 'ano') ->> 'pedidos_concluidos')::numeric, 2),
  'BD-14 · donos_equipe: e é vendido / pedidos_concluidos');
select is((pg_temp.eq('carla', 'hoje') ->> 'pedidos_concluidos')::bigint, 0::bigint, 'BD-14 · donos_equipe: no período "hoje" não há concluídos (os do BD-08 são de novembro)');
select is((pg_temp.eq('carla', 'hoje') ->> 'ticket_medio')::numeric, 0::numeric, 'BD-14 · donos_equipe: ticket_medio sem pedidos concluídos é 0');
select is((pg_temp.eq('carla', 'ano') ->> 'comissao_propria')::boolean, false, 'BD-14 · donos_equipe: Carla usa a comissão da loja (comissao_propria false)');
select is((pg_temp.eq('carla', 'ano') ->> 'comissao_pct')::numeric, (select comissao_pct from public.loja_config where loja_id = pg_temp.c('pnz')::uuid), 'BD-14 · donos_equipe: comissao_pct segue sendo a da loja');
update public.colaboradores set comissao_pct = 8 where id = pg_temp.c('joao')::uuid;
select is((pg_temp.eq('joao', 'ano') ->> 'comissao_propria')::boolean, true, 'BD-14 · donos_equipe: João com % própria (comissao_propria true)');
select is((pg_temp.eq('joao', 'ano') ->> 'comissao_pct')::numeric, 8::numeric, 'BD-14 · donos_equipe: e comissao_pct é a dele');
update public.colaboradores set comissao_pct = 5 where id = pg_temp.c('joao')::uuid;
select is((pg_temp.eq('joao', 'ano') ->> 'comissao_propria')::boolean, true, 'BD-14 · donos_equipe: % própria igual à da loja continua própria (true)');
select is(jsonb_typeof(pg_temp.eq('carla', 'ano') -> 'comissao_propria'), 'boolean', 'BD-14 · donos_equipe: comissao_propria é boolean');

-- colaborador sem pedido nenhum
do $$ begin insert into ctx values ('novo', public.salvar_colaborador(null, '{"nome": "BD-14 Novo", "slug": "bd14-novo", "loja": "PNZ", "pin": "1234"}')::text); end $$;
select is((select (x ->> 'pedidos_concluidos') || ' ' || (x ->> 'ticket_medio') || ' ' || (x ->> 'comissao_paga_periodo') from jsonb_array_elements(public.donos_equipe('ano')) x where x ->> 'slug' = 'bd14-novo'),
  '0 0 0', 'BD-14 · donos_equipe: colaborador novo, sem pedido: zeros (ticket médio sem divisão por zero)');

-- comissão paga no período
select is((pg_temp.eq('carla', 'ano') ->> 'comissao_paga_periodo')::numeric, 0::numeric, 'BD-14 · donos_equipe: antes de pagar, comissao_paga_periodo é 0');
do $$ begin insert into ctx values ('total_carla', (select coalesce(sum(valor), 0) from public.comissoes where colaborador_id = pg_temp.c('carla')::uuid and situacao = 'a_receber')::text); end $$;
select is(public.pagar_comissoes(pg_temp.c('carla')::uuid, pg_temp.c('total_carla')::numeric), pg_temp.c('total_carla')::numeric, 'BD-14 · preparo: o dono paga as comissões da Carla com o total que viu');
select is((pg_temp.eq('carla', 'hoje') ->> 'comissao_paga_periodo')::numeric, pg_temp.c('total_carla')::numeric, 'BD-14 · donos_equipe: comissao_paga_periodo de hoje = o que foi pago hoje');
select is((pg_temp.eq('carla', 'mes') ->> 'comissao_paga_periodo')::numeric, pg_temp.c('total_carla')::numeric, 'BD-14 · donos_equipe: e no mês');
select is((pg_temp.eq('carla', 'ano') ->> 'comissao_a_pagar')::numeric, 0::numeric, 'BD-14 · donos_equipe: comissao_a_pagar zerou');
select is((pg_temp.eq('joao', 'hoje') ->> 'comissao_paga_periodo')::numeric, 0::numeric, 'BD-14 · donos_equipe: o João, que não recebeu, segue com 0');
set local app.agora = '2026-12-10 10:00:00-03';
select is((pg_temp.eq('carla', 'semana') ->> 'comissao_paga_periodo')::numeric, 0::numeric, 'BD-14 · donos_equipe: uma semana depois (7 dias, de 04/12 a 10/12) o pagamento de 03/12 já saiu da janela');
select is((pg_temp.eq('carla', 'mes') ->> 'comissao_paga_periodo')::numeric, pg_temp.c('total_carla')::numeric, 'BD-14 · donos_equipe: mas continua no mês');
select is((pg_temp.eq('carla', 'ano') ->> 'comissao_paga_periodo')::numeric, pg_temp.c('total_carla')::numeric, 'BD-14 · donos_equipe: e no ano');
select is((select count(*) from jsonb_array_elements(public.donos_equipe('ano')) x where x ->> 'slug' in ('carla', 'joao', 'bia', 'bd14-novo')), 4::bigint, 'BD-14 · donos_equipe: continua listando todos os colaboradores');

select * from finish();
