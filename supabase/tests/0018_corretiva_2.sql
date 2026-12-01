-- 0944 (corretiva 2): interno.reais sem depender de lc_numeric, texto do WhatsApp com R$ 1.340,00, tirar o cliente da venda (F1),
-- dar_baixa com forma de valor zero, estoque_saida na Frente respeitando o reservado, supervisor autoriza estoque.transferir.
-- Precisa dos dados de teste. Roda e desfaz.
-- DB_NAME=pdv_teste scripts/db/sql.sh supabase/tests/0018_corretiva_2.sql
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

-- 1) interno.reais: ponto no milhar, vírgula nos centavos, mesmo com o servidor em en_US
do $$
declare lc text := current_setting('lc_numeric');
begin
  assert interno.reais(1340) = 'R$ 1.340,00' and interno.reais(19) = 'R$ 19,00' and interno.reais(0) = 'R$ 0,00', 'valores simples';
  assert interno.reais(1234567.891) = 'R$ 1.234.567,89' and interno.reais(1000000000) = 'R$ 1.000.000.000,00', 'milhões';
  assert interno.reais(999.995) = 'R$ 1.000,00' and interno.reais(0.005) = 'R$ 0,01' and interno.reais(0.004) = 'R$ 0,00', 'arredonda como dinheiro';
  assert interno.reais(-5.5) = '-R$ 5,50' and interno.reais(12.3) = 'R$ 12,30' and interno.reais(null) is null, 'negativo, um dígito e nulo';
  -- não muda com a localidade da sessão (to_char com G/D mudaria)
  perform set_config('lc_numeric', 'C', true);
  assert interno.reais(1340) = 'R$ 1.340,00', 'com lc_numeric = C';
  perform set_config('lc_numeric', lc, true);
  assert to_char(1340::numeric, 'FM999G990D00') <> 'R$ 1.340,00', 'o formato antigo dependia da localidade (' || to_char(1340::numeric, 'FM999G990D00') || ')';
  raise notice 'ok interno.reais: R$ 1.340,00 sem depender de lc_numeric (servidor em %)', lc;
end $$;

do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  t1 uuid := (select id from public.terminais where loja_id = (select id from public.lojas where codigo = 'PNZ') and numero = 1);
  prod uuid; caro uuid; ped record; msg text; v uuid; cli uuid; h text; frente integer; d1 uuid; d2 uuid; sup uuid; lista text[]; pag jsonb;
begin
  perform pg_temp.como('admin.teste');
  prod := public.salvar_produto(null, jsonb_build_object('descricao', 'Teste Corretiva Dois', 'custo', 5, 'preco_venda', 12, 'codigo_barras', public.gerar_codigo_barras(),
          'ncm', '48131000', 'csosn', '102', 'cfop', '5102', 'estoque_inicial', 50, 'local_inicial', 'frente', 'visivel_site', true), pnz);
  caro := public.salvar_produto(null, jsonb_build_object('descricao', 'Teste Corretiva Dois Caro', 'custo', 100, 'preco_venda', 670, 'codigo_barras', public.gerar_codigo_barras(),
          'ncm', '48131000', 'csosn', '102', 'cfop', '5102', 'estoque_inicial', 5, 'local_inicial', 'frente', 'visivel_site', true), pnz);

  -- 2) texto do WhatsApp do pedido
  select * into ped from public.loja_criar_pedido('PNZ', jsonb_build_object(
    'itens', jsonb_build_array(jsonb_build_object('produto_id', caro, 'quantidade', 2), jsonb_build_object('produto_id', prod, 'quantidade', 1)),
    'cliente', jsonb_build_object('nome', 'Teste Reais Pedido', 'whatsapp', '87999990801', 'nascimento', '1990-01-01'),
    'entrega', jsonb_build_object('tipo', 'retirada'), 'pagamento', jsonb_build_object('forma', 'dinheiro', 'troco_para', 2000)));
  msg := ped.mensagem_whatsapp;
  assert msg like '%2x Teste Corretiva Dois Caro — R$ 1.340,00%', 'item com milhar: ' || msg;
  assert msg like '%Subtotal: R$ 1.352,00%' and msg like '%*Total: R$ 1.352,00*%' and msg like '%troco para R$ 2.000,00%', 'subtotal, total e troco: ' || msg;
  assert msg !~ 'R\$ [0-9]+,[0-9]{3}\.' and msg !~ 'R\$ [0-9]+\.[0-9]{2}($|[^0-9])', 'nenhum valor no formato en_US: ' || msg;
  -- recusa de troco com a vírgula
  assert pg_temp.hint(format('select public.loja_criar_pedido(''PNZ'', %L::jsonb)', jsonb_build_object(
    'itens', jsonb_build_array(jsonb_build_object('produto_id', prod, 'quantidade', 1)),
    'cliente', jsonb_build_object('nome', 'Teste Troco Reais', 'whatsapp', '87999990802', 'nascimento', '1990-01-01'),
    'entrega', jsonb_build_object('tipo', 'retirada'), 'pagamento', jsonb_build_object('forma', 'dinheiro', 'troco_para', 5)))) = 'troco_insuficiente', 'troco recusado';
  raise notice 'ok mensagem do WhatsApp do pedido com R$ 1.340,00, R$ 1.352,00 e troco para R$ 2.000,00';

  -- 3) definir_cliente_venda(venda, null) tira o cliente
  perform pg_temp.como('bruno');
  if not exists (select 1 from public.caixas where terminal_id = t1 and fechado_em is null) then
    insert into public.caixas (loja_id, terminal_id, usuario_id, aberto_por, fundo_troco)
    select pnz, t1, usuario_fixo_id, usuario_fixo_id, 100 from public.terminais where id = t1;
  end if;
  update public.vendas set situacao = 'cancelada' where terminal_id = t1 and situacao = 'aberta';
  insert into public.clientes (nome, telefone, documento) values ('Cliente F1 Teste', '87999990803', '52998224725') returning id into cli;
  v := public.abrir_venda(t1, 'nfce');
  perform public.lancar_item(v, prod, 1);
  perform public.definir_cliente_venda(v, cli);
  assert (select cliente_id from public.vendas where id = v) = cli and (select cpf_na_nota from public.vendas where id = v) = '52998224725', 'cliente e CPF na nota';
  perform public.definir_cliente_venda(v, null);
  assert (select cliente_id from public.vendas where id = v) is null, 'tirou o cliente';
  assert (select cpf_na_nota from public.vendas where id = v) = '52998224725', 'o CPF na nota fica como estava (já foi informado)';
  perform public.definir_cliente_venda(v, cli);   -- e põe de novo
  assert (select cliente_id from public.vendas where id = v) = cli, 'pôs de novo';
  raise notice 'ok definir_cliente_venda(venda, null) tira o cliente (F1) e dá para pôr de novo';

  -- 4) estoque_saida na Frente respeita o reservado em venda aberta
  frente := interno.saldo(pnz, prod, 'frente');
  -- a venda aberta v reserva 1; mais uma venda aberta reserva 4
  d1 := public.abrir_venda(t1, 'dav');
  perform public.lancar_item(d1, prod, 4);
  assert interno.reservado(pnz, prod) >= 5, 'reservado';
  perform pg_temp.como('admin.teste');
  assert pg_temp.hint(format('select public.estoque_saida(%L, %L, ''frente'', %s, ''perda_avaria'')', pnz, prod, frente - interno.reservado(pnz, prod) + 1)) = 'saida_maior_que_disponivel', 'passa do disponível (frente − reservado)';
  assert interno.saldo(pnz, prod, 'frente') = frente, 'a recusa não tirou nada';
  perform public.estoque_saida(pnz, prod, 'frente', frente - interno.reservado(pnz, prod), 'perda_avaria');   -- exatamente o disponível passa
  assert interno.saldo(pnz, prod, 'frente') = interno.reservado(pnz, prod), 'sobrou só o reservado na Frente';
  assert pg_temp.hint(format('select public.estoque_saida(%L, %L, ''frente'', %s, ''perda_avaria'')', pnz, prod, interno.saldo(pnz, prod, 'frente') + 1)) = 'saida_maior_que_estoque', 'acima do saldo físico segue o erro de antes';
  -- o Fundo não tem reserva
  perform public.estoque_entrada(pnz, prod, 'fundo', 3, 'compra_sem_nota');
  perform public.estoque_saida(pnz, prod, 'fundo', 3, 'perda_avaria');
  raise notice 'ok estoque_saida na Frente: disponível = Frente − reservado (saida_maior_que_disponivel); Fundo e saldo físico como antes';

  -- 5) dar_baixa com forma de valor zero: mensagem amigável
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente Baixa Zero', '87999990804', 5000) returning id into cli;
  select id into v from public.vendas where loja_id = pnz and situacao = 'finalizada' limit 1;
  insert into public.titulos (loja_id, cliente_id, venda_id, parcela, total_parcelas, vencimento, valor, principal_aberto, juros_desde)
  values (pnz, cli, v, 96, 99, public.hoje() + 10, 100, 100, public.hoje() + 10) returning id into d2;
  perform pg_temp.como('admin.teste');
  pag := jsonb_build_array(jsonb_build_object('forma_id', (select id from public.formas_pagamento where loja_id = pnz and tipo = 'dinheiro'), 'valor', 100),
                           jsonb_build_object('forma_id', (select id from public.formas_pagamento where loja_id = pnz and tipo = 'pix'), 'valor', 0));
  begin
    perform public.dar_baixa(array[d2], 100, pag);
    raise exception 'forma de valor zero devia ser recusada';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'valor_invalido' and sqlerrm like 'Cada forma de pagamento precisa de um valor maior que zero%', coalesce(h, '') || ' | ' || sqlerrm;
  end;
  assert (select principal_aberto from public.titulos where id = d2) = 100, 'a recusa não baixou nada';
  perform public.dar_baixa(array[d2], 100, jsonb_build_array(pag -> 0));   -- sem a forma zerada, passa
  assert (select situacao from public.titulos where id = d2) = 'quitado', 'sem a forma zerada, baixa normal';
  raise notice 'ok dar_baixa com forma de valor zero: mensagem amigável (valor_invalido)';

  -- 6) o supervisor autoriza a transferência (e entrada e saída); importar XML segue de gerente
  insert into public.usuarios (auth_id, nome, login, perfil_id, loja_id, senha_hash)
  values (gen_random_uuid(), 'T Supervisor Estoque', 't.supe', (select id from public.perfis where codigo = 'supervisor_caixa'), pnz, extensions.crypt('333333', extensions.gen_salt('bf')))
  returning id into sup;
  perform pg_temp.como('arthur');
  select array_agg(a.id::text) into lista from public.autorizadores('estoque.transferir', pnz) a;
  assert sup::text = any (lista) and (select id::text from public.usuarios where login = 'bruno') = any (lista), 'supervisores na lista de quem autoriza a transferência';
  select array_agg(a.id::text) into lista from public.autorizadores('estoque.entrada', pnz) a;
  assert sup::text = any (lista), 'entrada';
  select array_agg(a.id::text) into lista from public.autorizadores('estoque.saida', pnz) a;
  assert sup::text = any (lista), 'saída';
  select array_agg(a.id::text) into lista from public.autorizadores('estoque.importar_xml', pnz) a;
  assert not (sup::text = any (lista)), 'importar XML segue sem o supervisor';
  -- o operador transfere com a senha do supervisor
  declare tok uuid; begin
    tok := public.autorizar('estoque.transferir', sup, '333333', 'Repor a frente');
    perform public.estoque_transferir(pnz, 'frente', 'fundo', jsonb_build_array(jsonb_build_object('produto_id', caro, 'quantidade', 1)), null, tok);
    assert interno.saldo(pnz, caro, 'fundo') = 1, 'a transferência com a senha do supervisor andou';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    raise exception 'transferência com a senha do supervisor: % | %', coalesce(h, ''), sqlerrm;
  end;
  raise notice 'ok o supervisor aparece em autorizadores de estoque.transferir, entrada e saida e autoriza a transferência do operador';
end $$;
rollback;
