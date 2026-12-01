-- BD-06 · baixa de duas parcelas (exemplo da especificação): devido R$ 318,76, pago R$ 300,00, resta R$ 18,76
-- requer: public.simular_baixa(uuid[], numeric, numeric, boolean), public.dar_baixa(uuid[], numeric, jsonb, numeric, boolean, uuid, uuid, uuid, uuid, uuid), public.desfazer_baixa(uuid, text, uuid), public.recibo(uuid)
--
-- Hoje = 24/11/2026 (desenho H15). DAV A: parcela 3/3 de R$ 110,00 vencida em 18/10 (37 dias). DAV B: parcela 2/3 de R$ 200,00
-- vencida em 06/11 (18 dias). Multa 2% uma vez, juros 1% a.m. por dia: A = 110 + 2,20 + 1,36; B = 200 + 4,00 + 1,20 = 318,76.
-- As vendas nascem pelas RPCs reais em 20/07 e 21/07 (nada vencido ainda) e a baixa acontece em 24/11 pelo relógio do servidor.
select plan(56);

set local app.agora = '2026-07-20 09:00:00-03';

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

-- Preparação: senhas conhecidas, caixa (aberto em julho), produtos de R$ 330,00 e R$ 600,00 (3 parcelas de 110 e de 200), cliente com limite
do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  t1 uuid := (select id from public.terminais where loja_id = pnz and numero = 1);
  pa uuid := (select id from public.produtos where descricao = 'Isqueiro Clipper Grande');
  pb uuid := (select id from public.produtos where descricao = 'Carvão de coco 1 kg');
  cx uuid; cli uuid; va uuid; vb uuid;
begin
  assert pa is not null and pb is not null and t1 is not null, 'dados de teste (BD-08) ausentes: rode scripts/db/semear.sh';
  update public.usuarios set auth_id = gen_random_uuid(), senha_hash = extensions.crypt('111111', extensions.gen_salt('bf'))
   where login in ('arthur', 'bruno', 'admin.teste', 'faturista');
  update public.produtos set preco_venda = 330.00, preco_atacado = null where id = pa;
  update public.produtos set preco_venda = 600.00, preco_atacado = null where id = pb;
  update public.caixas set fechado_em = greatest(public.agora(), aberto_em) where terminal_id = t1 and fechado_em is null;
  perform pg_temp.como('arthur');
  cx := public.abrir_caixa(t1, '111111', 100);
  perform pg_temp.como('admin.teste');
  perform public.estoque_entrada(pnz, pa, 'frente', 50, 'ajuste_inventario');
  perform public.estoque_entrada(pnz, pb, 'frente', 50, 'ajuste_inventario');
  insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente QA BD-06', '87999990006', 5000) returning id into cli;
  -- DAV A em 20/07: R$ 330,00 em 3x (110,00) com 1º vencimento em 18/08 → 18/08, 18/09, 18/10
  va := pg_temp.vender('arthur', t1, jsonb_build_array(jsonb_build_object('produto_id', pa, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'prazo'), 'valor', 330)), cli,
    jsonb_build_object('parcelas', 3, 'primeiro_vencimento', '2026-08-18'));
  -- DAV B em 21/07: R$ 600,00 em 3x (200,00) com 1º vencimento em 06/10 → 06/10, 06/11, 06/12
  perform set_config('app.agora', '2026-07-21 09:00:00-03', true);
  vb := pg_temp.vender('arthur', t1, jsonb_build_array(jsonb_build_object('produto_id', pb, 'quantidade', 1)),
    jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'prazo'), 'valor', 600)), cli,
    jsonb_build_object('parcelas', 3, 'primeiro_vencimento', '2026-10-06'));
  insert into ctx values ('pnz', pnz), ('t1', t1), ('cli', cli), ('va', va), ('vb', vb),
    ('a3', (select id::text from public.titulos where venda_id = va and parcela = 3)),
    ('b2', (select id::text from public.titulos where venda_id = vb and parcela = 2)),
    ('a1', (select id::text from public.titulos where venda_id = va and parcela = 1));
end $$;

-- a partir daqui é 24/11/2026, 14:05
set local app.agora = '2026-11-24 14:05:00-03';
select pg_temp.como('admin.teste');

create function pg_temp.dois() returns uuid[] language sql stable as $$ select array[pg_temp.c('a3')::uuid, pg_temp.c('b2')::uuid] $$;
create function pg_temp.pix_e_dinheiro(p_pix numeric, p_dinheiro numeric) returns jsonb language sql stable as $$
  select jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', p_pix),
                           jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'dinheiro'), 'valor', p_dinheiro))
$$;

-- ───────── valores de hoje: multa 2% uma vez + juros 1% a.m. por dia ─────────
select is(public.simular_baixa(pg_temp.dois()) #>> '{parcelas,0,vencimento}' || ' ' || (public.simular_baixa(pg_temp.dois()) #>> '{parcelas,1,vencimento}'), '2026-10-18 2026-11-06',
  'BD-06 · as parcelas vêm da mais antiga para a mais nova: 18/10 (3/3 do DAV A) e 06/11 (2/3 do DAV B)');
select is((public.simular_baixa(pg_temp.dois()) #>> '{parcelas,0,dias_atraso}') || ' ' || (public.simular_baixa(pg_temp.dois()) #>> '{parcelas,1,dias_atraso}'), '37 18',
  'BD-06 · atraso de 37 dias (R$ 110,00) e de 18 dias (R$ 200,00) em 24/11/2026');
select is((public.simular_baixa(pg_temp.dois()) #>> '{parcelas,0,multa}')::numeric, 2.20::numeric, 'BD-06 · multa 2% de R$ 110,00 = R$ 2,20');
select is((public.simular_baixa(pg_temp.dois()) #>> '{parcelas,1,multa}')::numeric, 4.00::numeric, 'BD-06 · multa 2% de R$ 200,00 = R$ 4,00');
select is((public.simular_baixa(pg_temp.dois()) #>> '{parcelas,0,juros}')::numeric, 1.36::numeric, 'BD-06 · juros de 37 dias sobre R$ 110,00 = R$ 1,36');
select is((public.simular_baixa(pg_temp.dois()) #>> '{parcelas,1,juros}')::numeric, 1.20::numeric, 'BD-06 · juros de 18 dias sobre R$ 200,00 = R$ 1,20');
select is((public.simular_baixa(pg_temp.dois()) ->> 'valor_parcelas')::numeric, 310.00::numeric, 'BD-06 · soma das parcelas: R$ 310,00');
select is((public.simular_baixa(pg_temp.dois()) ->> 'total_devido')::numeric, 318.76::numeric, 'BD-06 · devido R$ 318,76');

-- ───────── pago R$ 300,00: como fica cada parcela ─────────
select is((public.simular_baixa(pg_temp.dois(), 300.00) ->> 'fica_em_aberto')::numeric, 18.76::numeric, 'BD-06 · pago R$ 300,00 → ficam R$ 18,76 em aberto');
select is((public.simular_baixa(pg_temp.dois(), 300.00) ->> 'sobra')::numeric, 0.00::numeric, 'BD-06 · pago R$ 300,00 → não sobra nada do pagamento');
select is((public.simular_baixa(pg_temp.dois(), 300.00) #>> '{parcelas,0,quitada}')::boolean, true, 'BD-06 · parcela 3/3 (R$ 110,00, a mais antiga) quitada');
select is((public.simular_baixa(pg_temp.dois(), 300.00) #>> '{parcelas,1,quitada}')::boolean, false, 'BD-06 · parcela 2/3 (R$ 200,00) não quitada');
select is((public.simular_baixa(pg_temp.dois(), 300.00) #>> '{parcelas,0,principal_pago}')::numeric, 110.00::numeric, 'BD-06 · da 3/3 foram R$ 110,00 de principal');
select is((public.simular_baixa(pg_temp.dois(), 300.00) #>> '{parcelas,1,principal_pago}')::numeric, 181.24::numeric,
  'BD-06 · da 2/3 foram R$ 181,24 de principal (R$ 300,00 - R$ 8,76 de encargos - R$ 110,00)');
select is((public.simular_baixa(pg_temp.dois(), 300.00) #>> '{parcelas,1,principal_depois}')::numeric, 18.76::numeric, 'BD-06 · a 2/3 fica com R$ 18,76');

-- ───────── primeiro multa e juros (de todas as parcelas), depois o principal ─────────
select is((public.simular_baixa(pg_temp.dois(), 5.00) #>> '{parcelas,0,multa_paga}')::numeric, 2.20::numeric, 'BD-06 · pago R$ 5,00: primeiro a multa da parcela mais antiga (R$ 2,20)');
select is((public.simular_baixa(pg_temp.dois(), 5.00) #>> '{parcelas,0,juros_pago}')::numeric, 1.36::numeric, 'BD-06 · depois os juros dela (R$ 1,36)');
select is((public.simular_baixa(pg_temp.dois(), 5.00) #>> '{parcelas,1,multa_paga}')::numeric, 1.44::numeric,
  'BD-06 · o que sobra (R$ 1,44) vai para a multa da outra parcela, antes de qualquer principal');
select is((public.simular_baixa(pg_temp.dois(), 5.00) #>> '{parcelas,0,principal_pago}')::numeric
        + (public.simular_baixa(pg_temp.dois(), 5.00) #>> '{parcelas,1,principal_pago}')::numeric, 0.00::numeric,
  'BD-06 · nenhum centavo de principal enquanto houver multa e juros por pagar');

-- ───────── recusas antes de gravar ─────────
select is(pg_temp.tenta(format($$select public.dar_baixa(%L, 400.00, pg_temp.pix_e_dinheiro(200, 200))$$, pg_temp.dois())),
  'O valor passa do total devido (R$ 318,76) [valor_acima_devido]',
  'BD-06 · pagar R$ 400,00 de R$ 318,76 devidos é recusado (valor com vírgula, como na tela)');
select is(pg_temp.tenta(format($$select public.dar_baixa(%L, 300.00, pg_temp.pix_e_dinheiro(200, 99.99))$$, pg_temp.dois())),
  'A soma das formas tem que dar exatamente o valor pago [soma_formas]',
  'BD-06 · formas somando R$ 299,99 para R$ 300,00 pagos são recusadas');
select is((select count(*)::int from public.baixas where cliente_id = pg_temp.c('cli')::uuid), 0, 'BD-06 · as recusas não gravaram baixa nenhuma');

-- ───────── dar a baixa de R$ 300,00 (PIX R$ 200,00 + dinheiro R$ 100,00) ─────────
do $$
declare r uuid;
begin
  perform pg_temp.como('admin.teste');
  r := public.dar_baixa(pg_temp.dois(), 300.00, pg_temp.pix_e_dinheiro(200, 100));
  insert into ctx values ('recibo1', r), ('baixa1', (select id::text from public.baixas where recibo_id = r));
end $$;
select is((select valor_pago from public.baixas where id = pg_temp.c('baixa1')::uuid), 300.00::numeric, 'BD-06 · baixa gravada com R$ 300,00 pagos');
select is((select multa || ' ' || juros from public.baixas where id = pg_temp.c('baixa1')::uuid), '6.20 2.56', 'BD-06 · a baixa guarda R$ 6,20 de multa e R$ 2,56 de juros pagos');
select is((select situacao from public.titulos where id = pg_temp.c('a3')::uuid), 'quitado', 'BD-06 · parcela 3/3 do DAV A fica quitada');
select is((select quitado_em from public.titulos where id = pg_temp.c('a3')::uuid), '2026-11-24 14:05:00-03'::timestamptz, 'BD-06 · quitada na hora do servidor (14:05 de 24/11)');
select is((select principal_aberto from public.titulos where id = pg_temp.c('b2')::uuid), 18.76::numeric, 'BD-06 · parcela 2/3 do DAV B com R$ 18,76 em aberto');
select is((select vencimento from public.titulos where id = pg_temp.c('b2')::uuid), '2026-11-06'::date, 'BD-06 · o resto mantém o vencimento original (06/11)');
select is((select multa_cobrada from public.titulos where id = pg_temp.c('b2')::uuid)
      and (select multa_pendente from public.titulos where id = pg_temp.c('b2')::uuid) = 0, true,
  'BD-06 · a multa paga não é cobrada de novo (multa_cobrada e nada pendente)');
select is((select juros_desde from public.titulos where id = pg_temp.c('b2')::uuid), '2026-11-24'::date, 'BD-06 · os juros recomeçam a contar do dia do pagamento (24/11)');
select is((public.simular_baixa(array[pg_temp.c('b2')::uuid]) ->> 'total_devido')::numeric, 18.76::numeric,
  'BD-06 · no mesmo dia o resto da parcela vale R$ 18,76, sem multa nem juros novos');
select is((select count(*)::int || ' ' || sum(valor) from public.baixa_pagamentos where baixa_id = pg_temp.c('baixa1')::uuid), '2 300.00',
  'BD-06 · as duas formas (PIX e dinheiro) somam os R$ 300,00 pagos');
select is((select sum(valor) from public.lancamentos where origem_tabela = 'baixas' and origem_id = pg_temp.c('baixa1')::uuid and tipo = 'entrada'), 300.00::numeric,
  'BD-06 · cada forma entra na própria conta: R$ 300,00 de entradas no financeiro');

-- ───────── recibo ─────────
select is((public.recibo(pg_temp.c('recibo1')::uuid) ->> 'valor_pago')::numeric, 300.00::numeric, 'BD-06 · recibo com R$ 300,00 pagos');
select is(jsonb_array_length(public.recibo(pg_temp.c('recibo1')::uuid) -> 'parcelas'), 2, 'BD-06 · recibo com as 2 parcelas pagas');
select is((public.recibo(pg_temp.c('recibo1')::uuid) #>> '{parcelas,1,falta_da_compra}')::numeric, 418.76::numeric,
  'BD-06 · recibo: faltam R$ 418,76 da compra do DAV B (18,76 + 200 + 200)');
select is((public.recibo(pg_temp.c('recibo1')::uuid) ->> 'saldo_devedor')::numeric, 638.76::numeric,
  'BD-06 · recibo: saldo devedor do cliente R$ 638,76 (110 + 110 + 200 + 18,76 + 200)');

-- ───────── no dia seguinte: multa não volta, juros contam 1 dia sobre R$ 18,76 ─────────
set local app.agora = '2026-11-25 10:00:00-03';
select is((public.simular_baixa(array[pg_temp.c('b2')::uuid]) #>> '{parcelas,0,multa}')::numeric, 0.00::numeric, 'BD-06 · dia seguinte: nenhuma multa nova');
select is((public.simular_baixa(array[pg_temp.c('b2')::uuid]) #>> '{parcelas,0,juros}')::numeric, 0.01::numeric,
  'BD-06 · dia seguinte: 1 dia de juros sobre R$ 18,76 = R$ 0,01');
set local app.agora = '2026-11-24 16:00:00-03';

-- ───────── desfazer baixa: administrador, motivo e só no mesmo dia ─────────
select pg_temp.como('faturista');
select is(pg_temp.tenta(format($$select public.desfazer_baixa(%L, 'Forma errada')$$, pg_temp.c('baixa1'))),
  'Esta função pede a senha do administrador [senha_administrador]', 'BD-06 · desfazer baixa sem ser administrador pede a senha do administrador');
select pg_temp.como('admin.teste');
select is(pg_temp.tenta(format($$select public.desfazer_baixa(%L, '  ')$$, pg_temp.c('baixa1'))), 'Informe o motivo [motivo_obrigatorio]', 'BD-06 · desfazer baixa sem motivo é recusado');
do $$ begin perform public.desfazer_baixa(pg_temp.c('baixa1')::uuid, 'Forma de pagamento errada'); end $$;
select is((select situacao || ' ' || principal_aberto from public.titulos where id = pg_temp.c('a3')::uuid), 'aberto 110.00',
  'BD-06 · desfeita: a parcela 3/3 volta a "aberto" com R$ 110,00');
select is((select quitado_em is null from public.titulos where id = pg_temp.c('a3')::uuid), true, 'BD-06 · desfeita: a 3/3 perde a data de quitação');
select is((select principal_aberto || ' ' || multa_cobrada || ' ' || multa_pendente || ' ' || juros_pendente || ' ' || juros_desde
           from public.titulos where id = pg_temp.c('b2')::uuid), '200.00 false 0.00 0.00 2026-11-06',
  'BD-06 · desfeita: a 2/3 volta com R$ 200,00, sem multa cobrada, sem pendências e com os juros desde 06/11');
select is((public.simular_baixa(pg_temp.dois()) ->> 'total_devido')::numeric, 318.76::numeric, 'BD-06 · desfeita: o devido volta a R$ 318,76');
select is((select desfeito from public.recibos where id = pg_temp.c('recibo1')::uuid), true, 'BD-06 · o recibo fica marcado "Baixa desfeita"');
select is((select sum(valor) from public.lancamentos where origem_tabela = 'baixas' and origem_id = pg_temp.c('baixa1')::uuid and tipo = 'saida'), 300.00::numeric,
  'BD-06 · o dinheiro sai da conta onde entrou (R$ 300,00 de saída)');
select is((select desfeita_por from public.baixas where id = pg_temp.c('baixa1')::uuid), pg_temp.uid('admin.teste'), 'BD-06 · fica registrado quem desfez');
select is(pg_temp.tenta(format($$select public.desfazer_baixa(%L, 'De novo')$$, pg_temp.c('baixa1'))),
  'Baixa não encontrada ou já desfeita [baixa_inexistente]', 'BD-06 · desfazer a mesma baixa duas vezes é recusado');

-- ───────── novo recibo "SUBSTITUI O RECIBO Nº X" ─────────
do $$
declare r2 uuid;
begin
  perform pg_temp.como('admin.teste');
  r2 := public.dar_baixa(pg_temp.dois(), 300.00, pg_temp.pix_e_dinheiro(200, 100), 0, false, null, pg_temp.c('recibo1')::uuid);
  insert into ctx values ('recibo2', r2), ('baixa2', (select id::text from public.baixas where recibo_id = r2));
end $$;
select is((public.recibo(pg_temp.c('recibo2')::uuid) ->> 'substitui_numero')::bigint, (select numero from public.recibos where id = pg_temp.c('recibo1')::uuid),
  'BD-06 · o recibo novo sai com "SUBSTITUI O RECIBO Nº" do desfeito');
select is((public.recibo(pg_temp.c('recibo1')::uuid) ->> 'substituido_por_numero')::bigint, (select numero from public.recibos where id = pg_temp.c('recibo2')::uuid),
  'BD-06 · o desfeito mostra "SUBSTITUÍDO PELO RECIBO Nº" do novo');
select is((select numero from public.recibos where id = pg_temp.c('recibo2')::uuid), (select numero from public.recibos where id = pg_temp.c('recibo1')::uuid) + 1,
  'BD-06 · a numeração de recibos da loja segue em sequência');
select is(pg_temp.tenta(format($$select public.dar_baixa(array[%L::uuid], 10.00, jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'pix'), 'valor', 10)), 0, false, null, %L)$$, pg_temp.c('a1'), pg_temp.c('recibo2'))),
  'O recibo a substituir precisa estar desfeito e ser do mesmo cliente [recibo_invalido]', 'BD-06 · só um recibo desfeito pode ser substituído');

-- ───────── só no mesmo dia: 23:59:59 ainda vale, meia-noite bloqueia ─────────
-- baixa da 1/3 do DAV A (faturista, que tem financeiro.baixa), feita às 14:40
set local app.agora = '2026-11-24 14:40:00-03';
do $$
declare r3 uuid; devido numeric;
begin
  perform pg_temp.como('faturista');
  devido := (public.simular_baixa(array[pg_temp.c('a1')::uuid]) ->> 'total_devido')::numeric;
  r3 := public.dar_baixa(array[pg_temp.c('a1')::uuid], devido, jsonb_build_array(jsonb_build_object('forma_id', pg_temp.forma('PNZ', 'dinheiro'), 'valor', devido)));
  insert into ctx values ('baixa3', (select id::text from public.baixas where recibo_id = r3));
end $$;
select pg_temp.como('admin.teste');
set local app.agora = '2026-11-24 23:59:59-03';
select is(pg_temp.tenta(format($$select public.desfazer_baixa(%L, 'Cliente errado')$$, pg_temp.c('baixa2'))), 'ok',
  'BD-06 · desfazer às 23:59:59 do mesmo dia ainda vale (o servidor está em UTC: já é o dia seguinte lá)');
set local app.agora = '2026-11-25 00:00:00-03';
select is(pg_temp.tenta(format($$select public.desfazer_baixa(%L, 'Cliente errado')$$, pg_temp.c('baixa3'))),
  'A baixa só pode ser desfeita no mesmo dia em que foi lançada [fora_do_dia]', 'BD-06 · à meia-noite o botão Desfazer fica bloqueado');
set local app.agora = '2026-11-25 14:40:00-03';
select is(pg_temp.tenta(format($$select public.desfazer_baixa(%L, 'Cliente errado')$$, pg_temp.c('baixa3'))),
  'A baixa só pode ser desfeita no mesmo dia em que foi lançada [fora_do_dia]', 'BD-06 · no dia seguinte, no mesmo horário, também bloqueado');

select * from finish();
