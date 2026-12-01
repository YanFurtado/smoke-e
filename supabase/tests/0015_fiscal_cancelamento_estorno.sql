-- 0850 a 0853: cancelamento da NFC-e cancela a venda (estoque, crédito, prazo, sem caixa aberto), D17 bloqueia nota autorizada,
-- DAV importado, NFC-e denegada, abandono 204/539, inutilização com venda aguardando, transmissão concorrente, nota autorizada nunca rebaixada,
-- prazo de cancelamento legível e parametrizável, segredos com autorização atômica. Precisa dos dados de teste. Roda e desfaz.
-- DB_NAME=pdv_teste scripts/db/sql.sh supabase/tests/0015_fiscal_cancelamento_estorno.sql
begin;
set local client_min_messages = notice;

create function pg_temp.como(p_login text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = p_login), 'role', 'authenticated')::text, true)
$$;
-- sem sessão: como o serviço fiscal (service_role)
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

-- caixa aberto no terminal 1 e produto para vender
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
  select s.produto_id into prod from public.estoque_saldos s join public.produtos p on p.id = s.produto_id
  where s.loja_id = pnz and s.local = 'frente' and s.quantidade - interno.reservado(pnz, s.produto_id) >= 20 and p.preco_venda < 50 order by s.produto_id limit 1;
  insert into ctx values ('pnz', pnz::text), ('t1', t1::text), ('prod', prod::text),
    ('din', (select id::text from public.formas_pagamento where loja_id = pnz and tipo = 'dinheiro')),
    ('prazo', (select id::text from public.formas_pagamento where loja_id = pnz and tipo = 'prazo')),
    ('cred', (select id::text from public.formas_pagamento where loja_id = pnz and tipo = 'credito_cliente'));
end $$;

-- cria uma venda NFC-e finalizada (aguardando) e devolve venda, nfce e número; opcionalmente com cliente
create function pg_temp.nfce_venda(p_qtd integer, p_cliente uuid default null, p_pagamentos jsonb default null, p_prazo jsonb default null) returns record language plpgsql as $$
declare
  t1 uuid := (select v::uuid from ctx where k = 't1'); prod uuid := (select v::uuid from ctx where k = 'prod'); din uuid := (select v::uuid from ctx where k = 'din');
  vid uuid; r record; out record;
begin
  perform pg_temp.como('bruno');
  vid := public.abrir_venda(t1, 'nfce');
  perform public.lancar_item(vid, prod, p_qtd);
  if p_cliente is not null then perform public.definir_cliente_venda(vid, p_cliente); end if;
  select * into r from public.finalizar_venda(vid, coalesce(p_pagamentos, jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 1000))), 0, 0, p_prazo);
  select vid, r.nfce_id, r.numero into out;
  return out;
end $$;

create function pg_temp.autorizar_nota(p_nfce uuid, p_dh_emi timestamptz default null, p_dh_recbto timestamptz default null) returns void language plpgsql as $$
begin
  perform public.nfce_atualizar(p_nfce_id => p_nfce, p_situacao => 'autorizada', p_chave => lpad(replace(p_nfce::text, '-', ''), 44, '5'),
    p_protocolo => '135' || substr(replace(p_nfce::text, '-', ''), 1, 12), p_cstat => '100', p_xmotivo => 'Autorizado o uso da NF-e',
    p_dh_emi => p_dh_emi, p_dh_recbto => p_dh_recbto);
end $$;

-- 1) Cancelamento da NFC-e cancela a venda (venda comum, sem caixa aberto)
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); t1 uuid := (select v::uuid from ctx where k = 't1'); prod uuid := (select v::uuid from ctx where k = 'prod');
  r record; frente_antes integer; evento jsonb; ev uuid; c record; h text; n_canc integer; prev jsonb;
begin
  frente_antes := interno.saldo(pnz, prod, 'frente');
  select * into r from pg_temp.nfce_venda(3) as (venda uuid, nfce uuid, numero bigint);
  assert interno.saldo(pnz, prod, 'frente') = frente_antes - 3, 'frente baixou 3';
  perform pg_temp.autorizar_nota(r.nfce, now() - interval '5 minutes', now() - interval '4 minutes');
  assert (select situacao from public.vendas where id = r.venda) = 'finalizada', 'autorizada finaliza';
  assert (select dh_emi from public.nfce where id = r.nfce) < now() - interval '4 minutes' and (select dh_recbto from public.nfce where id = r.nfce) is not null, 'dh_emi e dh_recbto vêm do XML';

  -- D17 não cancela venda com nota autorizada
  perform pg_temp.como('bruno');
  prev := public.previa_cancelamento(r.venda);
  assert not (prev ->> 'pode_cancelar')::boolean and prev ->> 'bloqueio' = 'Cancele a NFC-e primeiro', 'prévia bloqueia: ' || prev::text;
  assert pg_temp.hint(format('select public.cancelar_venda_finalizada(%L, ''cliente_desistiu'')', r.venda)) = 'cancelamento_bloqueado', 'D17 recusa';
  assert (select situacao from public.vendas where id = r.venda) = 'finalizada', 'a venda segue finalizada';

  -- prepara o evento (supervisor tem fiscal.cancelar_nfce) e lê o prazo
  evento := public.fiscal_preparar_evento(r.nfce, 'cancelamento', 'Cliente desistiu da compra na hora');
  ev := (evento ->> 'evento_id')::uuid;
  assert (evento ->> 'cancelamento_prazo_min')::int = 30 and evento ->> 'cancelamento_prazo_base' = 'emissao' and (evento ->> 'cancelavel_ate') is not null, 'prazo legível: ' || evento::text;

  -- o caixa fecha antes de a SEFAZ responder: o cancelamento tem de funcionar sem caixa aberto
  update public.caixas set fechado_em = aberto_em + interval '1 second' where terminal_id = t1 and fechado_em is null;
  assert not exists (select 1 from public.caixas where terminal_id = t1 and fechado_em is null), 'sem caixa aberto';

  perform pg_temp.servico();
  perform public.fiscal_registrar_evento(ev, jsonb_build_object('ok', true, 'cstat', '135', 'xmotivo', 'Evento registrado e vinculado a NFC-e', 'protocolo', '891000000001'));
  assert (select situacao from public.nfce where id = r.nfce) = 'cancelada', 'nota cancelada';
  assert (select situacao from public.vendas where id = r.venda) = 'cancelada', 'venda cancelada junto';
  assert interno.saldo(pnz, prod, 'frente') = frente_antes, 'estoque voltou à Frente';
  select * into c from public.cancelamentos where venda_id = r.venda;
  assert c.usuario_id = (select id from public.usuarios where login = 'bruno') and c.autorizador_id = (select id from public.usuarios where login = 'bruno'), 'autor e autorizador do evento';
  assert c.caixa_id is null and c.motivo = 'outro' and c.observacao like 'Cancelamento da NFC-e%891000000001%Cliente desistiu%', 'registro em cancelamentos: ' || c.observacao;
  assert exists (select 1 from public.estoque_movimentos m where m.origem_id = r.venda and m.tipo = 'venda_cancelada' and m.usuario_id = c.usuario_id and m.caixa_id is null), 'movimento de volta com o usuário do evento';

  -- o serviço repete a resposta: nada é feito de novo
  perform public.fiscal_registrar_evento(ev, jsonb_build_object('ok', true, 'cstat', '135', 'protocolo', '891000000001'));
  assert interno.saldo(pnz, prod, 'frente') = frente_antes and (select count(*) from public.cancelamentos where venda_id = r.venda) = 1, 'repetição não duplica';
  raise notice 'ok cancelamento da NFC-e (evento 135) cancela a venda sem caixa aberto: estoque volta, cancelamentos com autor e autorizador, repetição não duplica; D17 bloqueia "Cancele a NFC-e primeiro"';
end $$;

-- reabre o caixa do terminal 1 (o cenário anterior o fechou)
create function pg_temp.abrir_caixa() returns void language plpgsql as $$
declare t1 uuid := (select v::uuid from ctx where k = 't1'); pnz uuid := (select v::uuid from ctx where k = 'pnz');
begin
  if not exists (select 1 from public.caixas where terminal_id = t1 and fechado_em is null) then
    insert into public.caixas (loja_id, terminal_id, usuario_id, aberto_por, fundo_troco, aberto_em)
    select pnz, t1, usuario_fixo_id, usuario_fixo_id, 100, now() from public.terminais where id = t1;
  end if;
end $$;

-- 2) Crédito do cliente e parcelas a prazo voltam no cancelamento da nota
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); prod uuid := (select v::uuid from ctx where k = 'prod');
  cred uuid := (select v::uuid from ctx where k = 'cred'); prazo uuid := (select v::uuid from ctx where k = 'prazo');
  cli uuid; r record; ev uuid; saldo_antes numeric; frente_antes integer; preco numeric; total numeric;
begin
  perform pg_temp.abrir_caixa();
  perform pg_temp.como('bruno');
  insert into public.clientes (nome, telefone, limite_prazo, credito_saldo) values ('Cliente Cancelamento Fiscal', '87999990400', 5000, 20) returning id into cli;
  select preco_venda into preco from public.produtos where id = prod;
  total := preco * 4;
  frente_antes := interno.saldo(pnz, prod, 'frente');
  -- 20,00 de crédito do cliente + o resto a prazo em 2 parcelas
  select * into r from pg_temp.nfce_venda(4, cli,
      jsonb_build_array(jsonb_build_object('forma_id', cred, 'valor', 20), jsonb_build_object('forma_id', prazo, 'valor', total - 20)),
      jsonb_build_object('parcelas', 2, 'primeiro_vencimento', (public.hoje() + 30)::text)) as (venda uuid, nfce uuid, numero bigint);
  assert (select credito_saldo from public.clientes where id = cli) = 0, 'o crédito foi usado';
  assert (select count(*) from public.titulos where venda_id = r.venda and situacao = 'aberto') = 2, 'duas parcelas a prazo';
  perform pg_temp.autorizar_nota(r.nfce, now() - interval '3 minutes', now() - interval '2 minutes');
  ev := (public.fiscal_preparar_evento(r.nfce, 'cancelamento', 'Erro no lançamento da venda a prazo') ->> 'evento_id')::uuid;
  perform pg_temp.servico();
  perform public.fiscal_registrar_evento(ev, jsonb_build_object('ok', true, 'cstat', '135', 'protocolo', '891000000002'));
  assert (select situacao from public.vendas where id = r.venda) = 'cancelada', 'venda cancelada';
  assert (select credito_saldo from public.clientes where id = cli) = 20, 'o crédito voltou';
  assert (select count(*) from public.titulos where venda_id = r.venda and situacao = 'cancelado') = 2 and not exists (select 1 from public.titulos where venda_id = r.venda and situacao = 'aberto'), 'parcelas a prazo canceladas';
  assert interno.saldo(pnz, prod, 'frente') = frente_antes, 'estoque voltou';
  assert (select credito_devolvido from public.cancelamentos where venda_id = r.venda) = 20, 'cancelamentos registra o crédito';
  assert exists (select 1 from public.credito_movimentos m where m.venda_id = r.venda and m.valor = 20 and m.origem = 'estorno_cancelamento'), 'movimento de crédito de estorno';
  raise notice 'ok cancelamento da NFC-e devolve o crédito do cliente (20,00) e cancela as 2 parcelas a prazo';
end $$;

-- 3) NFC-e de DAV importado: cancela a cópia e o DAV volta a finalizado (e pode ser cancelado na D17)
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); t1 uuid := (select v::uuid from ctx where k = 't1'); prod uuid := (select v::uuid from ctx where k = 'prod');
  din uuid := (select v::uuid from ctx where k = 'din'); dav uuid; copia uuid; nf uuid; ev uuid; frente_antes integer; r record;
begin
  perform pg_temp.abrir_caixa();
  perform pg_temp.como('bruno');
  frente_antes := interno.saldo(pnz, prod, 'frente');
  dav := public.abrir_venda(t1, 'dav');
  perform public.lancar_item(dav, prod, 2);
  perform public.finalizar_venda(dav, jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 1000)));
  copia := public.importar_dav_nfce(dav, t1);
  select id into nf from public.nfce where venda_id = copia;
  assert (select situacao from public.vendas where id = dav) = 'importada' and interno.saldo(pnz, prod, 'frente') = frente_antes - 2, 'DAV importado; estoque baixado uma vez';
  perform pg_temp.autorizar_nota(nf, now() - interval '3 minutes', now() - interval '2 minutes');
  ev := (public.fiscal_preparar_evento(nf, 'cancelamento', 'NFC-e emitida com o CPF errado do cliente') ->> 'evento_id')::uuid;
  perform pg_temp.servico();
  perform public.fiscal_registrar_evento(ev, jsonb_build_object('ok', true, 'cstat', '135', 'protocolo', '891000000003'));
  assert (select situacao from public.vendas where id = copia) = 'cancelada', 'a cópia NFC-e foi cancelada';
  assert (select situacao from public.vendas where id = dav) = 'finalizada' and (select nfce_importada_id from public.vendas where id = dav) is null, 'o DAV voltou a finalizado, sem nota ligada';
  assert interno.saldo(pnz, prod, 'frente') = frente_antes - 2, 'a cópia não mexeu no estoque: ele só volta quando o DAV for cancelado';
  -- o DAV agora pode ser cancelado na D17 (senha do supervisor: bruno tem a permissão)
  perform pg_temp.como('bruno');
  perform public.cancelar_venda_finalizada(dav, 'cliente_desistiu');
  assert (select situacao from public.vendas where id = dav) = 'cancelada' and interno.saldo(pnz, prod, 'frente') = frente_antes, 'D17 cancelou o DAV e o estoque voltou';
  raise notice 'ok NFC-e de DAV importado: cancelar a nota cancela a cópia e o DAV volta a finalizado (decisão registrada), depois a D17 cancela o DAV';
end $$;

-- 4) NFC-e denegada: saída provisória (administrador), número fica usado, não inutiliza
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); t1 uuid := (select v::uuid from ctx where k = 't1'); prod uuid := (select v::uuid from ctx where k = 'prod');
  r record; frente_antes integer; serie_n smallint; h text; cx uuid;
begin
  perform pg_temp.abrir_caixa();
  frente_antes := interno.saldo(pnz, prod, 'frente');
  select * into r from pg_temp.nfce_venda(2) as (venda uuid, nfce uuid, numero bigint);
  select t.serie_nfce into serie_n from public.terminais t where t.id = t1;
  perform pg_temp.servico();
  perform public.nfce_atualizar(p_nfce_id => r.nfce, p_situacao => 'denegada', p_cstat => '110', p_xmotivo => 'Uso Denegado', p_protocolo => '135000000009');
  assert (select situacao from public.vendas where id = r.venda) = 'aguardando_autorizacao', 'a venda segue aguardando';
  -- o caixa não fecha com ela
  perform pg_temp.como('bruno');
  select id into cx from public.caixas where terminal_id = t1 and fechado_em is null;
  assert pg_temp.hint(format('select public.fechar_caixa(%L)', cx)) <> 'ok', 'o caixa não fecha com NFC-e aguardando';
  -- o abandono não vale para denegada, a inutilização também não
  assert pg_temp.hint(format('select public.abandonar_nfce_rejeitada(%L, ''Tentativa'')', r.venda)) = 'nfce_denegada', 'abandonar recusa denegada';
  perform pg_temp.como('admin.teste');
  assert pg_temp.hint(format('select public.fiscal_preparar_inutilizacao(%L, %s::smallint, %s, %s, ''Tentativa de inutilizar numero denegado'')', pnz, serie_n, r.numero, r.numero)) = 'faixa_com_nota', 'inutilizar recusa denegada';
  -- o supervisor não trata (pede a senha do administrador); o administrador trata
  perform pg_temp.como('bruno');
  assert pg_temp.hint(format('select public.tratar_nfce_denegada(%L, ''Cliente levou e a nota foi denegada'')', r.venda)) = 'senha_administrador', 'supervisor não trata';
  perform pg_temp.como('admin.teste');
  perform public.tratar_nfce_denegada(r.venda, 'Cliente levou e a nota foi denegada');
  assert (select situacao from public.vendas where id = r.venda) = 'cancelada' and interno.saldo(pnz, prod, 'frente') = frente_antes, 'venda cancelada e estoque de volta';
  assert (select situacao from public.nfce where id = r.nfce) = 'denegada', 'a nota continua denegada (número usado pela SEFAZ)';
  assert exists (select 1 from public.eventos_fiscais e where e.nfce_id = r.nfce and e.tipo = 'denegacao' and e.situacao = 'registrado' and e.cstat = '110' and e.justificativa like 'PROVISÓRIO (aguarda contador)%'
                 and e.usuario_id = (select id from public.usuarios where login = 'admin.teste')), 'denegação registrada como provisória';
  assert (select observacao from public.cancelamentos where venda_id = r.venda) like '%DENEGADA (cStat 110)%PROVISÓRIO%aguarda o contador%não inutilizar%', 'cancelamentos explica';
  assert not exists (select 1 from public.inutilizacoes i where i.loja_id = pnz and i.serie = serie_n and r.numero between i.numero_inicial and i.numero_final), 'nada foi inutilizado';
  -- venda que não é denegada não entra
  assert pg_temp.hint(format('select public.tratar_nfce_denegada(%L, ''De novo, sem ser denegada'')', r.venda)) = 'nao_se_aplica', 'só denegada aguardando';
  raise notice 'ok NFC-e denegada: caixa não fecha, abandono e inutilização recusados, só o administrador trata (provisório, aguarda contador): venda cancelada, estoque volta, número não inutilizado';
end $$;

-- 5) Abandono recusado com cStat 204 e 539; inutilização recusada com venda aguardando
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); t1 uuid := (select v::uuid from ctx where k = 't1'); serie_n smallint; r record; r2 record; j jsonb;
begin
  perform pg_temp.abrir_caixa();
  select t.serie_nfce into serie_n from public.terminais t where t.id = t1;
  select * into r from pg_temp.nfce_venda(1) as (venda uuid, nfce uuid, numero bigint);
  perform pg_temp.servico();
  perform public.nfce_atualizar(p_nfce_id => r.nfce, p_situacao => 'rejeitada', p_cstat => '204', p_xmotivo => 'Rejeicao: Duplicidade de NF-e');
  perform pg_temp.como('bruno');
  assert pg_temp.hint(format('select public.abandonar_nfce_rejeitada(%L, ''Cliente desistiu'')', r.venda)) = 'nfce_duplicidade', 'cStat 204 recusa o abandono';
  perform pg_temp.servico();
  perform public.nfce_atualizar(p_nfce_id => r.nfce, p_situacao => 'rejeitada', p_cstat => '539', p_xmotivo => 'Rejeicao: Duplicidade de NF-e, com diferenca na Chave de Acesso');
  perform pg_temp.como('bruno');
  assert pg_temp.hint(format('select public.abandonar_nfce_rejeitada(%L, ''Cliente desistiu'')', r.venda)) = 'nfce_duplicidade', 'cStat 539 recusa o abandono';
  assert (select situacao from public.vendas where id = r.venda) = 'aguardando_autorizacao', 'a venda segue aguardando';
  -- inutilizar a faixa de uma venda ainda aguardando é recusado
  perform pg_temp.como('admin.teste');
  assert pg_temp.hint(format('select public.fiscal_preparar_inutilizacao(%L, %s::smallint, %s, %s, ''Numero de venda ainda aguardando autorizacao'')', pnz, serie_n, r.numero, r.numero)) = 'faixa_aguardando', 'faixa com venda aguardando';
  -- outra rejeição (778) abandona normalmente e só então a faixa pode ser inutilizada
  select * into r2 from pg_temp.nfce_venda(1) as (venda uuid, nfce uuid, numero bigint);
  perform pg_temp.servico();
  perform public.nfce_atualizar(p_nfce_id => r2.nfce, p_situacao => 'rejeitada', p_cstat => '778', p_xmotivo => 'NCM invalido');
  perform pg_temp.como('bruno');
  perform public.abandonar_nfce_rejeitada(r2.venda, 'Cliente desistiu');
  perform pg_temp.como('admin.teste');
  j := public.fiscal_preparar_inutilizacao(pnz, serie_n, r2.numero, r2.numero, 'Numero abandonado depois da rejeicao 778');
  assert (j ->> 'inutilizacao_id') is not null, 'depois de abandonada a faixa pode ser inutilizada';
  raise notice 'ok abandono recusado com cStat 204/539 (nfce_duplicidade); inutilização recusa número de venda aguardando (faixa_aguardando) e aceita depois do abandono';
end $$;

-- 6) Nota autorizada nunca rebaixada; cstat sem coalesce; horas do XML
do $$
declare
  r record; n public.nfce; h text; emi timestamptz := now() - interval '7 minutes'; rec timestamptz := now() - interval '6 minutes';
begin
  perform pg_temp.abrir_caixa();
  select * into r from pg_temp.nfce_venda(1) as (venda uuid, nfce uuid, numero bigint);
  perform pg_temp.servico();
  perform public.nfce_atualizar(p_nfce_id => r.nfce, p_situacao => 'rejeitada', p_cstat => '778', p_xmotivo => 'NCM invalido');
  select * into n from public.nfce where id = r.nfce;
  assert n.cstat = '778' and n.situacao = 'rejeitada', 'rejeitada com 778';
  -- autorizada sem cstat novo: o 778 antigo não fica (sem coalesce)
  perform public.nfce_atualizar(p_nfce_id => r.nfce, p_situacao => 'autorizada', p_chave => repeat('7', 44), p_protocolo => '135000000777', p_dh_emi => emi, p_dh_recbto => rec);
  select * into n from public.nfce where id = r.nfce;
  assert n.situacao = 'autorizada' and n.cstat is null and n.xmotivo is null, 'cstat e xmotivo velhos não sobram: ' || coalesce(n.cstat, 'nulo');
  assert n.dh_emi = emi and n.dh_recbto = rec, 'dh_emi e dh_recbto do XML';
  -- resposta atrasada de "pendente" ou "rejeitada" não rebaixa
  perform public.nfce_atualizar(p_nfce_id => r.nfce, p_situacao => 'rejeitada', p_cstat => '999', p_xmotivo => 'Atrasada');
  perform public.nfce_atualizar(p_nfce_id => r.nfce, p_situacao => 'pendente');
  select * into n from public.nfce where id = r.nfce;
  assert n.situacao = 'autorizada' and n.cstat is null and n.dh_emi = emi, 'autorizada não foi rebaixada: ' || n.situacao;
  assert (select situacao from public.vendas where id = r.venda) = 'finalizada', 'a venda segue finalizada';
  -- cancelada também não volta
  update public.nfce set situacao = 'cancelada' where id = r.nfce;
  perform public.nfce_atualizar(p_nfce_id => r.nfce, p_situacao => 'autorizada', p_cstat => '100');
  assert (select situacao from public.nfce where id = r.nfce) = 'cancelada', 'cancelada não volta a autorizada';
  raise notice 'ok nfce_atualizar: sem coalesce no cstat, horas do XML, autorizada e cancelada nunca rebaixadas por resposta atrasada';
end $$;

-- 7) Prazo de cancelamento legível pelo operador e parametrizável (emissão ou autorização)
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); r record; e jsonb; h text; emi timestamptz := now() - interval '40 minutes'; rec timestamptz := now() - interval '10 minutes';
begin
  perform pg_temp.abrir_caixa();
  select * into r from pg_temp.nfce_venda(1) as (venda uuid, nfce uuid, numero bigint);
  perform pg_temp.autorizar_nota(r.nfce, emi, rec);
  -- o operador (sem fiscal.configurar nem fiscal.cancelar_nfce) lê o prazo pela consulta
  perform pg_temp.como('arthur');
  e := public.fiscal_preparar_evento(r.nfce, 'consulta');
  assert (e ->> 'cancelamento_prazo_min')::int = 30 and e ->> 'cancelamento_prazo_base' = 'emissao' and (e ->> 'cancelavel_ate')::timestamptz = emi + interval '30 minutes', 'prazo na consulta: ' || e::text;
  assert (e ->> 'agora') is not null, 'hora do servidor junto';
  -- base emissão: passou de 30 minutos da emissão
  perform pg_temp.como('bruno');
  assert pg_temp.hint(format('select public.fiscal_preparar_evento(%L, ''cancelamento'', ''Cliente desistiu da compra agora'')', r.nfce)) = 'prazo_cancelamento', 'da emissão: prazo vencido';
  -- base autorização: a nota foi autorizada há 10 minutos, ainda dá
  perform pg_temp.como('admin.teste');
  perform public.salvar_config_fiscal(pnz, '{"cancelamento_prazo_base": "autorizacao"}');
  perform pg_temp.como('arthur');
  e := public.fiscal_preparar_evento(r.nfce, 'consulta');
  assert e ->> 'cancelamento_prazo_base' = 'autorizacao' and (e ->> 'cancelavel_ate')::timestamptz = rec + interval '30 minutes', 'prazo contado da autorização: ' || e::text;
  perform pg_temp.como('bruno');
  assert (public.fiscal_preparar_evento(r.nfce, 'cancelamento', 'Cliente desistiu da compra agora') ->> 'evento_id') is not null, 'da autorização: dentro do prazo';
  perform pg_temp.como('admin.teste');
  assert pg_temp.hint(format('select public.salvar_config_fiscal(%L, ''{"cancelamento_prazo_base": "outra"}'')', pnz)) = 'valor_invalido', 'base inválida';
  raise notice 'ok prazo de cancelamento: o operador lê na consulta (30 min, base, cancelavel_ate) e a base emissão/autorização é parametrizável';
end $$;

-- 8) Transmissão concorrente
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); r record; j jsonb; h text;
begin
  perform pg_temp.abrir_caixa();
  update public.lojas set cnpj = coalesce(cnpj, '11222333000181'), ie = coalesce(ie, '123456789'), razao_social = coalesce(razao_social, 'Smoke House Teste Ltda') where id = pnz;
  select * into r from pg_temp.nfce_venda(1) as (venda uuid, nfce uuid, numero bigint);
  perform pg_temp.como('bruno');
  j := public.fiscal_preparar_emissao(r.nfce);
  assert (select transmitindo_desde from public.nfce where id = r.nfce) is not null, 'marcou transmitindo_desde';
  assert pg_temp.hint(format('select public.fiscal_preparar_emissao(%L)', r.nfce)) = 'nfce_transmitindo', 'a segunda emissão concorrente é recusada';
  -- passou o tempo de expiração (120 s): pode emitir de novo
  perform set_config('app.agora', (now() + interval '121 seconds')::text, true);
  perform public.fiscal_preparar_emissao(r.nfce);
  assert (select tentativas from public.nfce where id = r.nfce) = 2, 'a segunda tentativa entrou depois de expirar';
  -- a resposta do serviço limpa a marca
  perform pg_temp.servico();
  perform public.nfce_atualizar(p_nfce_id => r.nfce, p_situacao => 'rejeitada', p_cstat => '778', p_xmotivo => 'NCM invalido');
  assert (select transmitindo_desde from public.nfce where id = r.nfce) is null, 'nfce_atualizar limpou transmitindo_desde';
  perform pg_temp.como('bruno');
  perform public.fiscal_preparar_emissao(r.nfce);   -- reemissão depois da resposta: livre
  perform set_config('app.agora', '', true);
  raise notice 'ok transmissão: a segunda emissão é recusada (nfce_transmitindo) até expirar; a resposta do serviço libera';
end $$;

-- 9) Segredos fiscais: conferir sem efeito e registrar junto com a gravação
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz'); adm uuid; sup uuid; tok uuid; j jsonb; n_aut integer; csc_antes text; h text;
begin
  insert into public.usuarios (auth_id, nome, login, perfil_id, loja_id, senha_hash)
  values (gen_random_uuid(), 'T Admin Fiscal', 't.admf', (select id from public.perfis where codigo = 'administrador'), null, extensions.crypt('111111', extensions.gen_salt('bf'))) returning id into adm;
  insert into public.usuarios (auth_id, nome, login, perfil_id, loja_id)
  values (gen_random_uuid(), 'T Supervisor Fiscal', 't.supf', (select id from public.perfis where codigo = 'supervisor_caixa'), pnz) returning id into sup;
  select csc into csc_antes from public.fiscal_segredos where loja_id = pnz;

  -- administrador: confere pela permissão, sem gravar nada
  perform pg_temp.como('t.admf');
  select count(*) into n_aut from public.autorizacoes where acao = 'fiscal.configurar';
  j := public.fiscal_conferir_segredos(pnz, 'csc');
  assert (j ->> 'ok')::boolean and j ->> 'via' = 'permissao' and (j ->> 'usuario_id')::uuid = adm, 'administrador confere: ' || j::text;
  assert (select count(*) from public.autorizacoes where acao = 'fiscal.configurar') = n_aut, 'conferir não grava autorização';
  assert pg_temp.hint(format('select public.fiscal_conferir_segredos(%L, ''senha'')', pnz)) = 'acao_invalida', 'ação inválida';

  -- supervisor: sem permissão nem token, recusa; com o token do administrador confere SEM gastar o token
  perform pg_temp.como('t.supf');
  assert pg_temp.hint(format('select public.fiscal_conferir_segredos(%L, ''csc'')', pnz)) = 'senha_administrador', 'supervisor sem token';
  tok := public.autorizar('fiscal.configurar', adm, '111111', 'Troca do CSC');
  j := public.fiscal_conferir_segredos(pnz, 'csc', tok);
  assert j ->> 'via' = 'token' and (select usado_em from public.autorizacao_tokens where id = tok) is null, 'conferir não gasta o token';
  assert (select count(*) from public.autorizacoes where acao = 'fiscal.configurar') = n_aut, 'e não grava autorização';

  -- gravação do serviço: autorização e segredo na mesma transação
  perform pg_temp.servico();
  perform public.fiscal_gravar_segredos(pnz, jsonb_build_object('csc', 'v1:cifrado-de-teste', 'csc_id', '000001'), sup, 'csc', tok);
  assert (select csc from public.fiscal_segredos where loja_id = pnz) = 'v1:cifrado-de-teste', 'segredo gravado';
  assert exists (select 1 from public.autorizacoes a where a.acao = 'fiscal.configurar' and a.usuario_id = sup and a.autorizador_id = adm and a.registro_tabela = 'fiscal_segredos' and not a.direto), 'autorização gravada junto: quem trocou e quem autorizou';
  assert (select usado_em from public.autorizacao_tokens where id = tok) is not null, 'token gasto na gravação';
  -- o mesmo token não grava de novo: nada muda
  assert pg_temp.hint(format('select public.fiscal_gravar_segredos(%L, ''{"csc": "v1:outro-cifrado"}'', %L, ''csc'', %L)', pnz, sup, tok)) = 'token_usado', 'token gasto recusa';
  assert (select csc from public.fiscal_segredos where loja_id = pnz) = 'v1:cifrado-de-teste', 'a recusa não gravou';
  -- sem permissão e sem token: não grava e não deixa autorização
  n_aut := (select count(*) from public.autorizacoes where acao = 'fiscal.configurar');
  assert pg_temp.hint(format('select public.fiscal_gravar_segredos(%L, ''{"csc": "v1:invasor"}'', %L, ''csc'', null)', pnz, sup)) = 'senha_administrador', 'sem permissão nem token';
  assert (select csc from public.fiscal_segredos where loja_id = pnz) = 'v1:cifrado-de-teste' and (select count(*) from public.autorizacoes where acao = 'fiscal.configurar') = n_aut, 'nada gravado';
  -- texto claro continua recusado
  assert pg_temp.hint(format('select public.fiscal_gravar_segredos(%L, ''{"csc": "texto-claro"}'', %L, ''csc'', null)', pnz, adm)) in ('segredo_nao_cifrado', 'senha_administrador'), 'texto claro';
  -- compatível: as duas primeiras entradas de sempre
  perform public.fiscal_gravar_segredos(pnz, '{"csc_id": "000002"}');
  raise notice 'ok segredos: conferir não gasta token nem grava; a gravação do serviço registra a autorização na mesma transação (sem permissão nem token, nada é gravado)';
end $$;
rollback;
