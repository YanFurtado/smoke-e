-- BD-12 · painel dos donos e financeiro: uma loja não mexe nem lê a outra (migração 1070)
-- requer: public.pagar_conta(uuid, uuid, numeric, uuid), public.salvar_colaborador(uuid, jsonb), public.salvar_tarefa(uuid, uuid, text, boolean),
--         public.salvar_evento_agenda(uuid, jsonb), public.excluir_evento_agenda(uuid), public.salvar_bairro_entrega(uuid, text, text, numeric, boolean),
--         public.salvar_ajustes_loja(text, jsonb), public.salvar_forma_pagamento(uuid, uuid, jsonb, uuid), public.donos_financeiro(text, text),
--         public.donos_agenda(date, date, text), public.donos_visao_geral(text, text), public.donos_equipe(text), interno.pode_ver_todas_lojas(uuid)
--
-- Dados: BD-08 (PNZ e LEM; colaboradores carla da PNZ e bia da LEM; bruno é supervisor só da PNZ, sofia só da LEM, admin.teste vê as duas).
-- Aqui bruno e sofia recebem, só dentro da transação, as permissões do painel (loja.painel, loja.equipe, financeiro.pagar): o caso real é um
-- usuário de uma loja só com o painel liberado por ajuste individual. Quem vê as duas lojas (admin.teste) segue passando em tudo.
select plan(101);

set local app.agora = '2026-12-03 10:00:00-03';

-- ───────── preâmbulo comum (cada arquivo é autossuficiente) ─────────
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
-- conta_auth(login, select count(*)...): roda a consulta como `authenticated` (papel da API, com RLS) e devolve o número
create function pg_temp.conta_auth(p_login text, p_sql text) returns bigint language plpgsql as $$
declare n bigint; claims text := json_build_object('sub', (select auth_id from public.usuarios where login = p_login), 'role', 'authenticated')::text;
begin
  perform set_config('request.jwt.claims', claims, true);
  set local role authenticated;
  begin execute p_sql into n; exception when others then reset role; raise; end;
  reset role;
  return n;
end $$;
-- ───────── fim do preâmbulo ─────────

do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  lem uuid := (select id from public.lojas where codigo = 'LEM');
  carla uuid := (select id from public.colaboradores where slug = 'carla' and loja_id = pnz);
  bia uuid := (select id from public.colaboradores where slug = 'bia' and loja_id = lem);
begin
  assert carla is not null and bia is not null, 'dados de teste (BD-08) ausentes: rode scripts/db/semear.sh';
  update public.usuarios set auth_id = gen_random_uuid() where login in ('bruno', 'sofia', 'admin.teste', 'arthur', 'beatriz');
  insert into public.usuario_permissoes (usuario_id, chave, permitido)
  select u.id, k, true from public.usuarios u cross join unnest(array['loja.painel', 'loja.equipe', 'financeiro.pagar']) k where u.login in ('bruno', 'sofia')
  on conflict (usuario_id, chave) do update set permitido = true;
  insert into ctx values ('pnz', pnz), ('lem', lem), ('carla', carla), ('bia', bia);
  insert into ctx select 'conta_pnz_' || tipo, id from public.contas where loja_id = pnz;
  insert into ctx select 'conta_lem_' || tipo, id from public.contas where loja_id = lem;

  perform pg_temp.como('admin.teste');
  insert into ctx values
    ('cp_pnz', public.salvar_conta_pagar(null, pnz, '{"descricao": "BD-12 PNZ", "valor": 100, "vencimento": "2026-12-20"}')),
    ('cp_lem', public.salvar_conta_pagar(null, lem, '{"descricao": "BD-12 LEM", "valor": 300, "vencimento": "2026-12-22"}')),
    ('tar_pnz', public.salvar_tarefa(null, carla, 'BD-12 tarefa da Carla')),
    ('tar_lem', public.salvar_tarefa(null, bia, 'BD-12 tarefa da Bia')),
    ('ev_pnz', public.salvar_evento_agenda(null, '{"titulo": "BD-12 PNZ", "data": "2026-12-10", "tipo": "reuniao", "loja": "PNZ"}')),
    ('ev_lem', public.salvar_evento_agenda(null, '{"titulo": "BD-12 LEM", "data": "2026-12-11", "tipo": "reuniao", "loja": "LEM"}')),
    ('ev_all', public.salvar_evento_agenda(null, '{"titulo": "BD-12 das duas", "data": "2026-12-12", "tipo": "campanha", "loja": "ALL"}')),
    ('bairro_pnz', public.salvar_bairro_entrega(null, 'PNZ', 'BD-12 Bairro PNZ', 6)),
    ('bairro_lem', public.salvar_bairro_entrega(null, 'LEM', 'BD-12 Bairro LEM', 7));
end $$;

-- ───────── pagar_conta: de onde sai o dinheiro ─────────
select pg_temp.como('admin.teste');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 10)$$, pg_temp.c('cp_pnz'), pg_temp.c('conta_lem_banco'))),
  'Escolha uma conta ativa desta loja para o pagamento [conta_invalida]', 'BD-12 · pagar_conta: conta de outra loja é recusada (conta_invalida)');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, null, 10)$$, pg_temp.c('cp_pnz'))),
  'Escolha uma conta ativa desta loja para o pagamento [conta_invalida]', 'BD-12 · pagar_conta: conta nula é recusada');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 10)$$, pg_temp.c('cp_pnz'), gen_random_uuid())),
  'Escolha uma conta ativa desta loja para o pagamento [conta_invalida]', 'BD-12 · pagar_conta: conta que não existe é recusada');
update public.contas set ativa = false where id = pg_temp.c('conta_pnz_pix')::uuid;
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 10)$$, pg_temp.c('cp_pnz'), pg_temp.c('conta_pnz_pix'))),
  'Escolha uma conta ativa desta loja para o pagamento [conta_invalida]', 'BD-12 · pagar_conta: conta inativa é recusada');
update public.contas set ativa = true where id = pg_temp.c('conta_pnz_pix')::uuid;
select is((select pago_valor from public.contas_pagar where id = pg_temp.c('cp_pnz')::uuid), 0.00::numeric, 'BD-12 · pagar_conta: nenhuma recusa pagou nada');
select is((select count(*) from public.lancamentos where origem_tabela = 'contas_pagar' and origem_id = pg_temp.c('cp_pnz')::uuid), 0::bigint,
  'BD-12 · pagar_conta: nem lançou saída no Caixa geral');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 40)$$, pg_temp.c('cp_pnz'), pg_temp.c('conta_pnz_banco'))), 'ok',
  'BD-12 · pagar_conta: conta ativa da mesma loja paga');
select is((select loja_id::text || ' ' || conta_id::text || ' ' || valor from public.lancamentos where origem_tabela = 'contas_pagar' and origem_id = pg_temp.c('cp_pnz')::uuid),
  pg_temp.c('pnz') || ' ' || pg_temp.c('conta_pnz_banco') || ' 40.00', 'BD-12 · pagar_conta: a saída fica na loja e na conta certas');
select pg_temp.como('bruno');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 10)$$, pg_temp.c('cp_lem'), pg_temp.c('conta_lem_banco'))),
  'Sem acesso a esta loja [sem_acesso_loja]', 'BD-12 · pagar_conta: usuário só da PNZ não paga conta a pagar da LEM');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 10)$$, gen_random_uuid(), pg_temp.c('conta_pnz_banco'))),
  'Conta não encontrada ou já paga [conta_invalida]', 'BD-12 · pagar_conta: conta a pagar que não existe');
select pg_temp.como('admin.teste');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 60)$$, pg_temp.c('cp_pnz'), pg_temp.c('conta_pnz_banco'))), 'ok', 'BD-12 · pagar_conta: o resto da conta');
select is(pg_temp.tenta(format($$select public.pagar_conta(%L, %L, 1)$$, pg_temp.c('cp_pnz'), pg_temp.c('conta_pnz_banco'))),
  'Conta não encontrada ou já paga [conta_invalida]', 'BD-12 · pagar_conta: conta já paga continua recusada');

-- ───────── salvar_conta_pagar ─────────
select is(pg_temp.tenta(format($$select public.salvar_conta_pagar(null, %L, %L)$$, pg_temp.c('pnz'),
  json_build_object('descricao', 'BD-12 forn', 'valor', 10, 'vencimento', '2026-12-30', 'fornecedor_id', gen_random_uuid())::text)),
  'Fornecedor não encontrado [fornecedor_invalido]', 'BD-12 · salvar_conta_pagar: fornecedor que não existe');
do $$
declare f uuid;
begin
  select id into f from public.fornecedores where excluido_em is null order by razao_social limit 1;
  insert into ctx values ('forn', f::text);
end $$;
select is(pg_temp.tenta(format($$select public.salvar_conta_pagar(null, %L, %L)$$, pg_temp.c('pnz'),
  json_build_object('descricao', 'BD-12 forn ok', 'valor', 10, 'vencimento', '2026-12-30', 'fornecedor_id', pg_temp.c('forn'))::text)),
  'ok', 'BD-12 · salvar_conta_pagar: fornecedor existente grava');
select is(pg_temp.tenta(format($$select public.salvar_conta_pagar(%L, %L, %L)$$, pg_temp.c('cp_lem'), pg_temp.c('pnz'),
  '{"descricao": "BD-12 LEM", "valor": 300, "vencimento": "2026-12-22"}')),
  'Conta não encontrada ou já paga [conta_invalida]', 'BD-12 · salvar_conta_pagar: editar conta de uma loja pelo id de outra loja é recusado');
select pg_temp.como('bruno');
select is(pg_temp.tenta(format($$select public.salvar_conta_pagar(null, %L, %L)$$, pg_temp.c('lem'), '{"descricao": "BD-12 x", "valor": 10, "vencimento": "2026-12-30"}')),
  'Sem acesso a esta loja [sem_acesso_loja]', 'BD-12 · salvar_conta_pagar: usuário só da PNZ não lança conta na LEM');
select pg_temp.como('admin.teste');
do $$ begin perform public.pagar_conta(pg_temp.c('cp_lem')::uuid, pg_temp.c('conta_lem_banco')::uuid, 120); end $$;
select is(pg_temp.tenta(format($$select public.salvar_conta_pagar(%L, %L, %L)$$, pg_temp.c('cp_lem'), pg_temp.c('lem'),
  '{"descricao": "BD-12 LEM", "valor": 100, "vencimento": "2026-12-22"}')),
  'O valor não pode ficar abaixo do que já foi pago (R$ 120,00) [valor_invalido]', 'BD-12 · salvar_conta_pagar: valor abaixo do já pago é recusado');
select is(pg_temp.tenta(format($$select public.salvar_conta_pagar(%L, %L, %L)$$, pg_temp.c('cp_lem'), pg_temp.c('lem'),
  '{"descricao": "BD-12 LEM", "valor": 120, "vencimento": "2026-12-22"}')), 'ok', 'BD-12 · salvar_conta_pagar: valor igual ao já pago é aceito');
select is((select situacao from public.contas_pagar where id = pg_temp.c('cp_lem')::uuid), 'paga', 'BD-12 · salvar_conta_pagar: e fecha a conta (paga)');

-- ───────── salvar_colaborador ─────────
select pg_temp.como('sofia');
select is(pg_temp.tenta(format($$select public.salvar_colaborador(%L, '{"nome": "Carla", "loja": "LEM"}')$$, pg_temp.c('carla'))),
  'Sem acesso a esta loja [sem_acesso_loja]', 'BD-12 · salvar_colaborador: usuário só da LEM não leva colaborador da PNZ para a LEM (loja atual conferida)');
select is(pg_temp.tenta(format($$select public.salvar_colaborador(%L, '{"nome": "Carla Nova"}')$$, pg_temp.c('carla'))),
  'Sem acesso a esta loja [sem_acesso_loja]', 'BD-12 · salvar_colaborador: nem edita colaborador da PNZ sem mexer na loja');
select is((select nome || ' ' || loja_id::text from public.colaboradores where id = pg_temp.c('carla')::uuid), 'Carla ' || pg_temp.c('pnz'),
  'BD-12 · salvar_colaborador: a Carla continua na PNZ com o mesmo nome');
select pg_temp.como('bruno');
select is(pg_temp.tenta(format($$select public.salvar_colaborador(%L, '{"nome": "Bia", "loja": "PNZ"}')$$, pg_temp.c('bia'))),
  'Sem acesso a esta loja [sem_acesso_loja]', 'BD-12 · salvar_colaborador: usuário só da PNZ não puxa colaborador da LEM para a PNZ');
select is(pg_temp.tenta($$select public.salvar_colaborador(null, '{"nome": "Novo LEM", "loja": "LEM", "pin": "1234"}')$$),
  'Sem acesso a esta loja [sem_acesso_loja]', 'BD-12 · salvar_colaborador: nem cria colaborador na LEM');
select is(pg_temp.tenta(format($$select public.salvar_colaborador(%L, json_build_object('nome', 'Carla', 'usuario_id', %L)::text::jsonb)$$, pg_temp.c('carla'), pg_temp.uid('beatriz'))),
  'Esse usuário do PDV é de outra loja [usuario_invalido]', 'BD-12 · salvar_colaborador: usuário do PDV de outra loja é recusado');
select is(pg_temp.tenta(format($$select public.salvar_colaborador(%L, json_build_object('nome', 'Carla', 'usuario_id', gen_random_uuid())::text::jsonb)$$, pg_temp.c('carla'))),
  'Usuário do PDV não encontrado [usuario_invalido]', 'BD-12 · salvar_colaborador: usuário do PDV que não existe é recusado');
select is(pg_temp.tenta(format($$select public.salvar_colaborador(%L, '{"nome": "Carla", "loja": "XXX"}')$$, pg_temp.c('carla'))),
  'Loja não encontrada [loja_inexistente]', 'BD-12 · salvar_colaborador: sigla de loja desconhecida não cai em silêncio na loja atual');
select is(pg_temp.tenta(format($$select public.salvar_colaborador(%L, json_build_object('nome', 'Carla', 'usuario_id', %L)::text::jsonb)$$, pg_temp.c('carla'), pg_temp.uid('arthur'))),
  'ok', 'BD-12 · salvar_colaborador: usuário do PDV da mesma loja é aceito');
select is(pg_temp.tenta(format($$select public.salvar_colaborador(%L, json_build_object('nome', 'Carla', 'usuario_id', %L)::text::jsonb)$$, pg_temp.c('carla'), pg_temp.uid('admin.teste'))),
  'ok', 'BD-12 · salvar_colaborador: usuário que vê as duas lojas também é aceito');
select is(pg_temp.tenta(format($$select public.salvar_colaborador(%L, '{"nome": "Carla", "meta_mensal": 3000}')$$, pg_temp.c('carla'))),
  'ok', 'BD-12 · salvar_colaborador: edição sem mexer no usuário mantém o vínculo e não revalida');
select is((select usuario_id from public.colaboradores where id = pg_temp.c('carla')::uuid), pg_temp.uid('admin.teste'), 'BD-12 · salvar_colaborador: o vínculo continua o do admin.teste');
select is(pg_temp.tenta($$select public.salvar_colaborador(gen_random_uuid(), '{"nome": "Fantasma", "loja": "PNZ"}')$$),
  'Colaborador não encontrado [colaborador_inexistente]', 'BD-12 · salvar_colaborador: id que não existe');
select pg_temp.como('admin.teste');
select is(pg_temp.tenta(format($$select public.salvar_colaborador(%L, '{"nome": "Bia", "loja": "PNZ"}')$$, pg_temp.c('bia'))), 'ok',
  'BD-12 · salvar_colaborador: quem vê as duas lojas muda o colaborador de loja');
select is((select usuario_id from public.colaboradores where id = pg_temp.c('carla')::uuid), pg_temp.uid('admin.teste'), 'BD-12 · preparo: Carla ainda ligada ao admin.teste');
update public.colaboradores set loja_id = pg_temp.c('lem')::uuid where id = pg_temp.c('bia')::uuid;

-- ───────── salvar_tarefa ─────────
select pg_temp.como('bruno');
select is(pg_temp.tenta(format($$select public.salvar_tarefa(null, %L, 'BD-12 invasão')$$, pg_temp.c('bia'))),
  'Sem acesso a esta loja [sem_acesso_loja]', 'BD-12 · salvar_tarefa: não cria tarefa para colaborador de outra loja');
select is(pg_temp.tenta(format($$select public.salvar_tarefa(%L, %L, 'BD-12 editada')$$, pg_temp.c('tar_lem'), pg_temp.c('bia'))),
  'Sem acesso a esta loja [sem_acesso_loja]', 'BD-12 · salvar_tarefa: não edita tarefa de outra loja');
select is(pg_temp.tenta(format($$select public.salvar_tarefa(%L, %L, '', true)$$, pg_temp.c('tar_lem'), pg_temp.c('bia'))),
  'Sem acesso a esta loja [sem_acesso_loja]', 'BD-12 · salvar_tarefa: não exclui tarefa de outra loja');
select is((select texto from public.tarefas where id = pg_temp.c('tar_lem')::uuid), 'BD-12 tarefa da Bia', 'BD-12 · salvar_tarefa: a tarefa da Bia está intacta');
select is(pg_temp.tenta(format($$select public.salvar_tarefa(null, %L, 'BD-12 fantasma')$$, gen_random_uuid())),
  'Colaborador não encontrado [colaborador_inexistente]', 'BD-12 · salvar_tarefa: colaborador que não existe');
select is(pg_temp.tenta(format($$select public.salvar_tarefa(%L, %L, 'BD-12 fantasma')$$, gen_random_uuid(), pg_temp.c('carla'))),
  'Tarefa não encontrada [tarefa_inexistente]', 'BD-12 · salvar_tarefa: editar tarefa que não existe não devolve null em silêncio');
select is(pg_temp.tenta(format($$select public.salvar_tarefa(%L, %L, '', true)$$, gen_random_uuid(), pg_temp.c('carla'))),
  'Tarefa não encontrada [tarefa_inexistente]', 'BD-12 · salvar_tarefa: excluir tarefa que não existe');
select is(pg_temp.tenta(format($$select public.salvar_tarefa(%L, %L, 'BD-12 troca de dono')$$, pg_temp.c('tar_pnz'), pg_temp.c('bia'))),
  'Tarefa não encontrada [tarefa_inexistente]', 'BD-12 · salvar_tarefa: tarefa da Carla pedida como se fosse da Bia');
do $$
begin
  insert into ctx values ('tar_nova', public.salvar_tarefa(null, pg_temp.c('carla')::uuid, '  BD-12 nova  ')::text);
end $$;
select is((select texto from public.tarefas where id = pg_temp.c('tar_nova')::uuid), 'BD-12 nova', 'BD-12 · salvar_tarefa: da própria loja cria');
select is(pg_temp.tenta(format($$select public.salvar_tarefa(%L, %L, 'BD-12 nova v2')$$, pg_temp.c('tar_nova'), pg_temp.c('carla'))), 'ok', 'BD-12 · salvar_tarefa: da própria loja edita');
select is((select texto from public.tarefas where id = pg_temp.c('tar_nova')::uuid), 'BD-12 nova v2', 'BD-12 · salvar_tarefa: o texto mudou');
select is(public.salvar_tarefa(pg_temp.c('tar_nova')::uuid, pg_temp.c('carla')::uuid, '', true), pg_temp.c('tar_nova')::uuid, 'BD-12 · salvar_tarefa: da própria loja exclui e devolve o id');
select is((select count(*) from public.tarefas where id = pg_temp.c('tar_nova')::uuid), 0::bigint, 'BD-12 · salvar_tarefa: a tarefa saiu');

-- ───────── agenda ─────────
select is(pg_temp.tenta($$select public.salvar_evento_agenda(null, '{"titulo": "BD-12 invasão", "data": "2026-12-15", "loja": "LEM"}')$$),
  'Sem acesso a esta loja [sem_acesso_loja]', 'BD-12 · salvar_evento_agenda: usuário só da PNZ não cria compromisso da LEM');
select is(pg_temp.tenta($$select public.salvar_evento_agenda(null, '{"titulo": "BD-12 invasão", "data": "2026-12-15", "loja": "ALL"}')$$),
  'Compromisso das duas lojas: só quem vê as duas lojas pode mexer nele [sem_acesso_loja]', 'BD-12 · salvar_evento_agenda: nem compromisso das duas lojas');
select is(pg_temp.tenta($$select public.salvar_evento_agenda(null, '{"titulo": "BD-12 sem loja", "data": "2026-12-15"}')$$),
  'Compromisso das duas lojas: só quem vê as duas lojas pode mexer nele [sem_acesso_loja]', 'BD-12 · salvar_evento_agenda: sem loja é "as duas": mesma regra');
select is(pg_temp.tenta(format($$select public.salvar_evento_agenda(%L, '{"titulo": "BD-12 mexido", "data": "2026-12-15", "loja": "LEM"}')$$, pg_temp.c('ev_lem'))),
  'Sem acesso a esta loja [sem_acesso_loja]', 'BD-12 · salvar_evento_agenda: não edita compromisso da LEM');
select is(pg_temp.tenta(format($$select public.salvar_evento_agenda(%L, '{"titulo": "BD-12 mexido", "data": "2026-12-15", "loja": "PNZ"}')$$, pg_temp.c('ev_lem'))),
  'Sem acesso a esta loja [sem_acesso_loja]', 'BD-12 · salvar_evento_agenda: nem puxando o compromisso da LEM para a PNZ');
select is(pg_temp.tenta(format($$select public.salvar_evento_agenda(%L, '{"titulo": "BD-12 mexido", "data": "2026-12-15", "loja": "PNZ"}')$$, pg_temp.c('ev_all'))),
  'Compromisso das duas lojas: só quem vê as duas lojas pode mexer nele [sem_acesso_loja]', 'BD-12 · salvar_evento_agenda: nem toma o compromisso das duas lojas');
select is(pg_temp.tenta(format($$select public.salvar_evento_agenda(%L, '{"titulo": "BD-12 mexido", "data": "2026-12-15", "loja": "LEM"}')$$, pg_temp.c('ev_pnz'))),
  'Sem acesso a esta loja [sem_acesso_loja]', 'BD-12 · salvar_evento_agenda: nem manda o da PNZ para a LEM');
select is(pg_temp.tenta(format($$select public.excluir_evento_agenda(%L)$$, pg_temp.c('ev_lem'))), 'Sem acesso a esta loja [sem_acesso_loja]',
  'BD-12 · excluir_evento_agenda: não exclui compromisso da LEM');
select is(pg_temp.tenta(format($$select public.excluir_evento_agenda(%L)$$, pg_temp.c('ev_all'))),
  'Compromisso das duas lojas: só quem vê as duas lojas pode mexer nele [sem_acesso_loja]', 'BD-12 · excluir_evento_agenda: nem o das duas lojas');
select is((select count(*) from public.agenda_eventos where id in (pg_temp.c('ev_lem')::uuid, pg_temp.c('ev_all')::uuid)), 2::bigint, 'BD-12 · os dois compromissos continuam lá');
select is(pg_temp.tenta(format($$select public.salvar_evento_agenda(%L, '{"titulo": "x", "data": "2026-12-15", "loja": "PNZ"}')$$, gen_random_uuid())),
  'Compromisso não encontrado [evento_inexistente]', 'BD-12 · salvar_evento_agenda: editar compromisso que não existe');
select is(pg_temp.tenta(format($$select public.excluir_evento_agenda(%L)$$, gen_random_uuid())), 'Compromisso não encontrado [evento_inexistente]',
  'BD-12 · excluir_evento_agenda: excluir compromisso que não existe');
select is(pg_temp.tenta(format($$select public.salvar_evento_agenda(%L, '{"titulo": "BD-12 PNZ v2", "data": "2026-12-10", "loja": "PNZ"}')$$, pg_temp.c('ev_pnz'))), 'ok',
  'BD-12 · salvar_evento_agenda: o da própria loja edita');
select pg_temp.como('admin.teste');
select is(pg_temp.tenta(format($$select public.salvar_evento_agenda(%L, '{"titulo": "BD-12 PNZ v3", "data": "2026-12-10"}')$$, pg_temp.c('ev_pnz'))), 'ok',
  'BD-12 · salvar_evento_agenda: edição sem a chave loja');
select is((select loja_id from public.agenda_eventos where id = pg_temp.c('ev_pnz')::uuid), pg_temp.c('pnz')::uuid, 'BD-12 · e o compromisso mantém a loja (não vira "as duas")');
select is(pg_temp.tenta(format($$select public.salvar_evento_agenda(%L, '{"titulo": "BD-12 PNZ v3", "data": "2026-12-10", "loja": "ALL"}')$$, pg_temp.c('ev_pnz'))), 'ok',
  'BD-12 · salvar_evento_agenda: com a chave loja = ALL, quem vê as duas muda para as duas');
select is((select loja_id from public.agenda_eventos where id = pg_temp.c('ev_pnz')::uuid), null::uuid, 'BD-12 · e vira das duas lojas');
select is(pg_temp.tenta(format($$select public.excluir_evento_agenda(%L)$$, pg_temp.c('ev_lem'))), 'ok', 'BD-12 · excluir_evento_agenda: quem vê as duas exclui o da LEM');
select is(pg_temp.tenta(format($$select public.excluir_evento_agenda(%L)$$, pg_temp.c('ev_all'))), 'ok', 'BD-12 · e o das duas lojas');

-- ───────── bairros e ajustes ─────────
select is(pg_temp.tenta(format($$select public.salvar_bairro_entrega(%L, 'PNZ', 'BD-12 fantasma', 5)$$, gen_random_uuid())),
  'Bairro não encontrado nesta loja [bairro_inexistente]', 'BD-12 · salvar_bairro_entrega: editar bairro que não existe não devolve null');
select is(pg_temp.tenta(format($$select public.salvar_bairro_entrega(%L, 'PNZ', 'BD-12 sequestro', 5)$$, pg_temp.c('bairro_lem'))),
  'Bairro não encontrado nesta loja [bairro_inexistente]', 'BD-12 · salvar_bairro_entrega: bairro da LEM editado como se fosse da PNZ');
select is((select nome from public.bairros_entrega where id = pg_temp.c('bairro_lem')::uuid), 'BD-12 Bairro LEM', 'BD-12 · salvar_bairro_entrega: o bairro da LEM está intacto');
select is(pg_temp.tenta($$select public.salvar_bairro_entrega(null, 'PNZ', 'BD-12 Bairro PNZ', 9)$$),
  'Já existe esse bairro nesta loja [bairro_repetido]', 'BD-12 · salvar_bairro_entrega: nome repetido na loja');
select is(pg_temp.tenta(format($$select public.salvar_bairro_entrega(%L, 'PNZ', 'BD-12 Bairro PNZ', 6.5)$$, pg_temp.c('bairro_pnz'))), 'ok',
  'BD-12 · salvar_bairro_entrega: editar o próprio bairro com o mesmo nome continua valendo');
select pg_temp.como('bruno');
select is(pg_temp.tenta($$select public.salvar_bairro_entrega(null, 'LEM', 'BD-12 invasão', 5)$$), 'Sem acesso a esta loja [sem_acesso_loja]',
  'BD-12 · salvar_bairro_entrega: usuário só da PNZ não grava na LEM');
select is(pg_temp.tenta($$select public.salvar_ajustes_loja('LEM', '{"comissao_pct": 7}')$$), 'Sem acesso a esta loja [sem_acesso_loja]',
  'BD-12 · salvar_ajustes_loja: usuário só da PNZ não grava os ajustes da LEM');
select is(pg_temp.tenta($$select public.salvar_ajustes_loja('PNZ', '{"comissao_pct": 6}')$$), 'ok', 'BD-12 · salvar_ajustes_loja: a própria loja grava');
select pg_temp.como('admin.teste');
select is(pg_temp.tenta($$select public.salvar_ajustes_loja('PNZ', '{"comissao_pct": 60}')$$), 'Valor fora do limite (comissão até 50%, Pix até 30%) [valor_fora_do_limite]',
  'BD-12 · salvar_ajustes_loja: valor fora do limite segue recusado');
savepoint sem_config;
delete from public.loja_config where loja_id = pg_temp.c('lem')::uuid;
select is(pg_temp.tenta($$select public.salvar_ajustes_loja('LEM', '{"comissao_pct": 7}')$$), 'A loja não tem ajustes cadastrados [config_inexistente]',
  'BD-12 · salvar_ajustes_loja: loja sem linha em loja_config não "grava" em silêncio');
rollback to savepoint sem_config;

-- ───────── forma de pagamento: conta da mesma loja ─────────
select is(pg_temp.tenta(format($$select public.salvar_forma_pagamento(null, %L, %L)$$, pg_temp.c('pnz'),
  json_build_object('tipo', 'pix', 'nome', 'BD-12 Pix LEM', 'conta_id', pg_temp.c('conta_lem_pix'))::text::jsonb)),
  'Escolha uma conta ativa desta loja [conta_invalida]', 'BD-12 · salvar_forma_pagamento: forma da PNZ com conta da LEM é recusada');
select is(pg_temp.tenta(format($$select public.salvar_forma_pagamento(null, %L, %L)$$, pg_temp.c('pnz'),
  json_build_object('tipo', 'pix', 'nome', 'BD-12 Pix PNZ', 'conta_id', pg_temp.c('conta_pnz_pix'))::text::jsonb)), 'ok',
  'BD-12 · salvar_forma_pagamento: com a conta da própria loja grava');

-- ───────── leituras do painel: só as lojas que o usuário vê ─────────
do $$
begin
  -- uma conta a pagar aberta em cada loja, vencendo hoje (entra na "despesa" do ano). As comissões a receber das duas lojas vêm do BD-08.
  perform public.salvar_conta_pagar(null, pg_temp.c('lem')::uuid, '{"descricao": "BD-12 LEM aberta", "valor": 250, "vencimento": "2026-12-03"}');
  perform public.salvar_conta_pagar(null, pg_temp.c('pnz')::uuid, '{"descricao": "BD-12 PNZ aberta", "valor": 80, "vencimento": "2026-12-03"}');
end $$;
select ok((public.donos_financeiro('ALL', 'ano') ->> 'despesas')::numeric >= 330 and public.donos_financeiro('ALL', 'ano') -> 'a_pagar' @> '[{"loja": "LEM"}]',
  'BD-12 · preparo: quem vê as duas lojas enxerga as despesas e as contas a pagar da LEM');
select ok((select count(*) from public.comissoes cm join public.colaboradores co on co.id = cm.colaborador_id where cm.situacao = 'a_receber' and co.loja_id = pg_temp.c('lem')::uuid) > 0,
  'BD-12 · preparo: a LEM tem comissão a receber');
select pg_temp.como('bruno');
select is(public.donos_financeiro('ALL', 'ano') -> 'a_pagar' @> '[{"loja": "LEM"}]', false, 'BD-12 · donos_financeiro: usuário só da PNZ não vê contas a pagar da LEM, nem pedindo ALL');
select is((select count(*) from jsonb_array_elements(public.donos_financeiro('ALL', 'ano') -> 'a_pagar') x where x ->> 'loja' = 'PNZ'),
  (select count(*) from public.contas_pagar where loja_id = pg_temp.c('pnz')::uuid and situacao = 'aberta'), 'BD-12 · donos_financeiro: e vê as da PNZ');
select is((public.donos_financeiro('LEM', 'ano') ->> 'despesas')::numeric, 0::numeric, 'BD-12 · donos_financeiro: pedindo a LEM, as despesas vêm zeradas');
select is(public.donos_financeiro('LEM', 'ano') -> 'a_pagar', '[]'::jsonb, 'BD-12 · donos_financeiro: pedindo a LEM, a lista a pagar vem vazia');
select is((public.donos_financeiro('ALL', 'ano') ->> 'comissoes_a_pagar')::numeric,
  (select coalesce(sum(cm.valor), 0) from public.comissoes cm join public.colaboradores co on co.id = cm.colaborador_id where cm.situacao = 'a_receber' and co.loja_id = pg_temp.c('pnz')::uuid),
  'BD-12 · donos_financeiro: comissões a pagar só da PNZ');
select is((select count(*) from public.donos_agenda('2026-01-01', '2026-12-31', 'ALL') where loja = 'LEM'), 0::bigint, 'BD-12 · donos_agenda: sem compromissos da LEM');
select is((select count(*) from public.donos_agenda('2026-01-01', '2026-12-31') where loja = 'PNZ'), (select count(*) from public.agenda_eventos where loja_id = pg_temp.c('pnz')::uuid and data between '2026-01-01' and '2026-12-31'),
  'BD-12 · donos_agenda: com os da PNZ');
select is((public.donos_visao_geral('ALL', 'ano') ->> 'pedidos_abertos')::bigint,
  (select count(*) from public.pedidos_site p where p.loja_id = pg_temp.c('pnz')::uuid and p.situacao not in ('concluido', 'cancelado')),
  'BD-12 · donos_visao_geral: pedidos abertos só da PNZ');
select is((select count(*) from jsonb_array_elements(public.donos_visao_geral('ALL', 'ano') -> 'por_loja') x where x ->> 'codigo' = 'LEM'), 0::bigint,
  'BD-12 · donos_visao_geral: a LEM não aparece em "por loja"');
select is((select count(*) from jsonb_array_elements(public.donos_equipe('ano')) x where x ->> 'loja' = 'LEM'), 0::bigint, 'BD-12 · donos_equipe: sem colaboradores da LEM');

-- RLS: leitura direta das tabelas, como o papel da API (compromissos novos: os de antes foram excluídos acima)
do $$
begin
  perform pg_temp.como('admin.teste');
  insert into ctx values
    ('ev_lem2', public.salvar_evento_agenda(null, '{"titulo": "BD-12 LEM 2", "data": "2026-12-13", "tipo": "reuniao", "loja": "LEM"}')),
    ('ev_pnz2', public.salvar_evento_agenda(null, '{"titulo": "BD-12 PNZ 2", "data": "2026-12-14", "tipo": "reuniao", "loja": "PNZ"}')),
    ('ev_all2', public.salvar_evento_agenda(null, '{"titulo": "BD-12 das duas 2", "data": "2026-12-15", "tipo": "campanha", "loja": "ALL"}'));
end $$;
select ok((select count(*) from public.comissoes where colaborador_id = pg_temp.c('bia')::uuid) > 0, 'BD-12 · preparo: a Bia (LEM) tem comissões');
select is(pg_temp.conta_auth('bruno', format($$select count(*) from public.comissoes where colaborador_id = %L$$, pg_temp.c('bia'))), 0::bigint,
  'BD-12 · RLS: usuário só da PNZ não lê comissões de colaborador da LEM');
select is(pg_temp.conta_auth('bruno', format($$select count(*) from public.comissoes where colaborador_id = %L$$, pg_temp.c('carla'))),
  (select count(*) from public.comissoes where colaborador_id = pg_temp.c('carla')::uuid), 'BD-12 · RLS: mas lê as da PNZ');
select is(pg_temp.conta_auth('bruno', format($$select count(*) from public.tarefas where id = %L$$, pg_temp.c('tar_lem'))), 0::bigint,
  'BD-12 · RLS: usuário só da PNZ não lê tarefa da LEM');
select is(pg_temp.conta_auth('bruno', format($$select count(*) from public.tarefas where id = %L$$, pg_temp.c('tar_pnz'))), 1::bigint, 'BD-12 · RLS: e lê a da PNZ');
select is(pg_temp.conta_auth('bruno', format($$select count(*) from public.agenda_eventos where id = %L$$, pg_temp.c('ev_lem2'))), 0::bigint,
  'BD-12 · RLS: usuário só da PNZ não lê compromisso da LEM');
select is(pg_temp.conta_auth('bruno', format($$select count(*) from public.agenda_eventos where id in (%L, %L)$$, pg_temp.c('ev_pnz2'), pg_temp.c('ev_all2'))), 2::bigint,
  'BD-12 · RLS: mas lê o da PNZ e o das duas lojas');
select is(pg_temp.conta_auth('admin.teste', format($$select count(*) from public.agenda_eventos where id in (%L, %L, %L)$$, pg_temp.c('ev_lem2'), pg_temp.c('ev_pnz2'), pg_temp.c('ev_all2'))), 3::bigint,
  'BD-12 · RLS: quem vê as duas lojas lê os três');
select is(pg_temp.conta_auth('admin.teste', $$select count(*) from public.comissoes$$), (select count(*) from public.comissoes), 'BD-12 · RLS: o administrador lê todas as comissões');

select is(interno.pode_ver_todas_lojas(pg_temp.uid('bruno')), false, 'BD-12 · pode_ver_todas_lojas: supervisor de uma loja só: não');
select is(interno.pode_ver_todas_lojas(pg_temp.uid('admin.teste')), true, 'BD-12 · pode_ver_todas_lojas: quem vê as duas: sim');

select * from finish();
