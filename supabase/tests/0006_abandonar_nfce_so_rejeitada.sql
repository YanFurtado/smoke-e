-- 0830: abandonar_nfce_rejeitada só aceita nota rejeitada; pendente (a SEFAZ pode ter autorizado sem a resposta chegar) é recusada.
-- Precisa dos dados de teste (como o 0003). Roda e desfaz: begin … rollback.
-- DB_NAME=pdv_teste scripts/db/sql.sh supabase/tests/0006_abandonar_nfce_so_rejeitada.sql
begin;
set local client_min_messages = notice;

do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  t1 uuid := (select id from public.terminais where loja_id = (select id from public.lojas where codigo = 'PNZ') and numero = 1);
  prod uuid; v1 uuid; v2 uuid; v3 uuid; r record; r2 record; din uuid; frente int; h text; n_aut int;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = 'bruno'))::text, true);
  if not exists (select 1 from public.caixas where terminal_id = t1 and fechado_em is null) then
    insert into public.caixas (loja_id, terminal_id, usuario_id, aberto_por, fundo_troco)
    select pnz, t1, usuario_fixo_id, usuario_fixo_id, 100 from public.terminais where id = t1;
  end if;
  update public.vendas set situacao = 'cancelada' where terminal_id = t1 and situacao = 'aberta';
  select s.produto_id, s.quantidade into prod, frente from public.estoque_saldos s join public.produtos p on p.id = s.produto_id
  where s.loja_id = pnz and s.local = 'frente' and s.quantidade - interno.reservado(pnz, s.produto_id) >= 4 and p.preco_venda < 50 limit 1;
  select id into din from public.formas_pagamento where loja_id = pnz and tipo = 'dinheiro';

  -- NFC-e recém-emitida: situação pendente (a resposta da SEFAZ ainda não chegou)
  v1 := public.abrir_venda(t1, 'nfce');
  perform public.lancar_item(v1, prod, 1);
  select * into r from public.finalizar_venda(v1, jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 100)));
  assert (select situacao from public.nfce where id = r.nfce_id) = 'pendente', 'nota nasce pendente';
  assert (select situacao from public.vendas where id = v1) = 'aguardando_autorizacao', 'venda aguardando';
  frente := interno.saldo(pnz, prod, 'frente');
  select count(*) into n_aut from public.autorizacoes;

  begin
    perform public.abandonar_nfce_rejeitada(v1, 'Cliente desistiu de esperar');
    raise exception 'pendente devia ser recusada';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'nfce_pendente' and sqlerrm = 'Consulte a nota na SEFAZ antes de abandonar', format('%s / %s', h, sqlerrm);
  end;
  assert (select situacao from public.vendas where id = v1) = 'aguardando_autorizacao', 'venda continua aguardando';
  assert (select situacao from public.nfce where id = r.nfce_id) = 'pendente', 'nota continua pendente';
  assert interno.saldo(pnz, prod, 'frente') = frente, 'estoque não voltou';
  assert (select count(*) from public.autorizacoes) = n_aut, 'a recusa não gravou autorização';
  raise notice 'ok abandono recusado com a nota pendente (nfce_pendente, "Consulte a nota na SEFAZ antes de abandonar"); venda, nota e estoque intactos';

  -- a mesma nota depois de a SEFAZ rejeitar: aí o abandono vale
  perform public.nfce_atualizar(r.nfce_id, 'rejeitada', null, null, '778', 'NCM inválido');
  perform public.abandonar_nfce_rejeitada(v1, 'Cliente desistiu de esperar');
  assert (select situacao from public.vendas where id = v1) = 'cancelada', 'rejeitada abandonada cancela a venda';
  assert interno.saldo(pnz, prod, 'frente') = frente + 1, 'estoque voltou';
  assert (select situacao from public.nfce where id = r.nfce_id) = 'rejeitada', 'número fica para inutilizar';
  raise notice 'ok abandono da nota rejeitada: venda cancelada, estoque de volta (NFC-e % para inutilização)', r.numero;

  -- venda que já não aguarda (autorizada) segue recusada pelo critério antigo
  v2 := public.abrir_venda(t1, 'nfce');
  perform public.lancar_item(v2, prod, 1);
  select * into r2 from public.finalizar_venda(v2, jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 100)));
  perform public.nfce_atualizar(r2.nfce_id, 'autorizada', repeat('2', 44), '1260000000002', '100', 'Autorizado');
  begin
    perform public.abandonar_nfce_rejeitada(v2, 'Tentativa indevida');
    raise exception 'autorizada devia ser recusada';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'nao_se_aplica', coalesce(h, sqlerrm);
  end;
  assert (select situacao from public.vendas where id = v2) = 'finalizada', 'autorizada continua finalizada';

  -- a nota pode ficar pendente de novo em outra tentativa de emissão (reemissão): continua recusando
  v3 := public.abrir_venda(t1, 'nfce');
  perform public.lancar_item(v3, prod, 1);
  select * into r2 from public.finalizar_venda(v3, jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 100)));
  perform public.nfce_atualizar(r2.nfce_id, 'rejeitada', null, null, '778', 'NCM inválido');
  update public.nfce set situacao = 'pendente' where id = r2.nfce_id;   -- reenviada e sem resposta
  begin
    perform public.abandonar_nfce_rejeitada(v3, 'Tentativa com a nota reenviada');
    raise exception 'pendente reenviada devia ser recusada';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'nfce_pendente', coalesce(h, sqlerrm);
  end;
  raise notice 'ok nota autorizada segue recusada (nao_se_aplica) e nota reenviada/pendente também (nfce_pendente)';
end $$;
rollback;
