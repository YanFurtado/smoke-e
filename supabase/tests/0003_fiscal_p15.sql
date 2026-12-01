-- Fiscal (0810) e P15 (0320): arredondamento meio-para-o-par, NFC-e aguardando autorização, rejeição, abandono,
-- segredos só cifrados e colaborador_id no pedido do site. Precisa dos dados de teste. Roda e desfaz.
begin;
set local client_min_messages = notice;

do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  t1 uuid := (select id from public.terminais where loja_id = (select id from public.lojas where codigo = 'PNZ') and numero = 1);
  prod uuid; v1 uuid; v2 uuid; r record; din uuid; nid uuid; frente int; col record; ped record;
begin
  assert interno.arred_par(0.225) = 0.22 and interno.arred_par(0.235) = 0.24 and interno.arred_par(25.00 * 0.009) = 0.22, 'arred_par';
  raise notice 'ok arred_par (0,225→0,22; 0,235→0,24; 25×0,9%%→0,22)';

  perform set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = 'bruno'))::text, true);
  if not exists (select 1 from public.caixas where terminal_id = t1 and fechado_em is null) then
    insert into public.caixas (loja_id, terminal_id, usuario_id, aberto_por, fundo_troco)
    select pnz, t1, usuario_fixo_id, usuario_fixo_id, 100 from public.terminais where id = t1;
  end if;
  update public.vendas set situacao = 'cancelada' where terminal_id = t1 and situacao = 'aberta';
  select s.produto_id, s.quantidade into prod, frente from public.estoque_saldos s join public.produtos p on p.id = s.produto_id
  where s.loja_id = pnz and s.local = 'frente' and s.quantidade - interno.reservado(pnz, s.produto_id) >= 4 and p.preco_venda < 50
    and p.ativo and p.visivel_site order by s.produto_id limit 1;   -- visível no site: o final do teste faz um pedido do site com ele
  select id into din from public.formas_pagamento where loja_id = pnz and tipo = 'dinheiro';

  v1 := public.abrir_venda(t1, 'nfce');
  perform public.lancar_item(v1, prod, 1);
  select * into r from public.finalizar_venda(v1, jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 100)));
  assert (select situacao from public.vendas where id = v1) = 'aguardando_autorizacao', 'aguardando';
  assert interno.saldo(pnz, prod, 'frente') = frente - 1, 'frente baixada';
  begin
    perform public.fechar_caixa((select id from public.caixas where terminal_id = t1 and fechado_em is null));
    raise exception 'devia recusar';
  exception when others then
    assert sqlerrm like 'Há NFC-e aguardando autorização%', sqlerrm;
  end;
  perform public.nfce_atualizar(r.nfce_id, 'rejeitada', null, null, '778', 'NCM inválido');
  assert (select situacao from public.vendas where id = v1) = 'aguardando_autorizacao', 'rejeitada continua aguardando';
  perform public.nfce_atualizar(r.nfce_id, 'autorizada', repeat('1', 44), '1260000000001', '100', 'Autorizado');
  assert (select situacao from public.vendas where id = v1) = 'finalizada', 'autorizada finaliza';
  raise notice 'ok P15: NFC-e % aguardando, caixa não fecha, rejeitada segue aguardando, autorizada finaliza', r.numero;

  v2 := public.abrir_venda(t1, 'nfce');
  perform public.lancar_item(v2, prod, 2);
  select * into r from public.finalizar_venda(v2, jsonb_build_array(jsonb_build_object('forma_id', din, 'valor', 100)));
  perform public.nfce_atualizar(r.nfce_id, 'rejeitada', null, null, '778', 'NCM inválido');
  perform public.abandonar_nfce_rejeitada(v2, 'Cliente desistiu de esperar');
  assert (select situacao from public.vendas where id = v2) = 'cancelada', 'abandonada cancela';
  assert interno.saldo(pnz, prod, 'frente') = frente - 1, 'estoque voltou';
  assert (select situacao from public.nfce where id = r.nfce_id) = 'rejeitada', 'número fica para inutilizar';
  raise notice 'ok abandono: venda cancelada, estoque de volta, NFC-e % rejeitada para inutilização', r.numero;

  perform set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = 'admin.teste'))::text, true);
  begin
    perform public.salvar_config_fiscal(pnz, '{"csc": "123456"}');
    raise exception 'devia recusar CSC';
  exception when others then
    assert sqlerrm like 'CSC e certificado vão pela tela de segredos%', sqlerrm;
  end;
  begin
    perform public.fiscal_gravar_segredos(pnz, '{"csc": "texto-claro"}');
    raise exception 'devia recusar texto claro';
  exception when others then
    assert sqlerrm like 'CSC e senha do certificado só cifrados%', sqlerrm;
  end;
  begin
    perform public.salvar_config_fiscal(pnz, '{"ambiente": 1}');
    raise exception 'devia recusar produção';
  exception when others then
    assert sqlerrm like 'Produção só depois%', sqlerrm;
  end;
  raise notice 'ok segredos só cifrados e produção só liberada pelo administrador';

  select c.id, c.nome into col from public.colaboradores c where c.loja_id = pnz limit 1;
  select * into ped from public.loja_criar_pedido('PNZ', jsonb_build_object(
    'itens', jsonb_build_array(jsonb_build_object('produto_id', prod, 'quantidade', 1)),
    'cliente', jsonb_build_object('nome', 'Teste Colaborador Id', 'whatsapp', '87999990001', 'nascimento', '1990-01-01'),
    'entrega', jsonb_build_object('tipo', 'retirada'), 'pagamento', jsonb_build_object('forma', 'pix'), 'colaborador_id', col.id));
  assert (select colaborador_id from public.pedidos_site where id = ped.pedido_id) = col.id, 'colaborador_id';
  raise notice 'ok pedido do site com colaborador_id (%)', col.nome;
end $$;
rollback;
