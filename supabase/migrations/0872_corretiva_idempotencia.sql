-- 0872 · Corretiva: idempotência mais firme nas RPCs que aceitam uuid_local.
--  * "Mesmo uuid com outros dados" passa a comparar o conteúdo, não só a loja e o tipo:
--      estoque_transferir (produtos e quantidades), estoque_entrada (quantidade, motivo e custo), estoque_saida (quantidade e motivo),
--      dar_baixa (parcelas, valor pago, desconto e dispensa).
--    (registrar_troca e registrar_devolucao já comparam na 0871; loja_criar_pedido, na 0943.) Diferente: uuid_local_em_uso.

create or replace function public.estoque_transferir(
  p_loja_id uuid, p_origem text, p_destino text, p_itens jsonb, p_observacao text default null, p_token uuid default null,
  p_uuid_local uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  tid uuid;
  num bigint;
  it record;
  doc text;
  ex public.transferencias;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('estoque_transferir:' || p_uuid_local::text, 0));
    select * into ex from public.transferencias t where t.uuid_local = p_uuid_local;
    if found then
      if ex.loja_id <> p_loja_id or ex.origem <> p_origem or ex.destino <> p_destino
         or coalesce((select string_agg(x.k || ':' || trim_scale(x.q)::text, ',' order by x.k)
                      from (select ti.produto_id::text as k, sum(ti.quantidade)::numeric as q from public.transferencia_itens ti where ti.transferencia_id = ex.id group by 1) x), '')
            <> interno.itens_assinatura(p_itens, 'produto_id') then
        perform interno.erro('uuid_local_em_uso', 'Esta transferência já foi registrada com outros dados');
      end if;
      return ex.id;
    end if;
  end if;
  perform interno.autorizacao('estoque.transferir', p_token, 'transferencias', null, null, p_loja_id);
  if p_origem not in ('frente', 'fundo') or p_destino not in ('frente', 'fundo') or p_origem = p_destino then
    perform interno.erro('rota_invalida', 'A transferência é só entre Fundo de loja e Frente de loja');
  end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    perform interno.erro('lista_vazia', 'Adicione os produtos a transferir');
  end if;
  num := interno.proximo_numero(p_loja_id, 'transferencia');
  doc := 'Transferência ' || num;
  insert into public.transferencias (loja_id, numero, origem, destino, observacao, usuario_id, uuid_local)
  values (p_loja_id, num, p_origem, p_destino, p_observacao, u.id, p_uuid_local) returning id into tid;
  for it in select (e ->> 'produto_id')::uuid as produto_id, sum((e ->> 'quantidade')::numeric) as qtd
            from jsonb_array_elements(p_itens) e group by 1 loop
    if it.qtd is null or it.qtd <= 0 or it.qtd <> trunc(it.qtd) then
      perform interno.erro('quantidade_invalida', 'Quantidades inteiras maiores que zero');
    end if;
    if it.qtd > interno.saldo(p_loja_id, it.produto_id, p_origem) - (case when p_origem = 'frente' then interno.reservado(p_loja_id, it.produto_id) else 0 end) then
      perform interno.erro('estoque_insuficiente', 'Estoque insuficiente em ' || interno.nome_local(p_origem) || ' para ' ||
        coalesce((select descricao from public.produtos where id = it.produto_id), 'o produto'));
    end if;
    insert into public.transferencia_itens (transferencia_id, produto_id, quantidade, custo_unitario)
    values (tid, it.produto_id, it.qtd::int, (select custo from public.produtos where id = it.produto_id));
    perform interno.mover_estoque(p_loja_id, it.produto_id, p_origem, -it.qtd::int, 'transferencia', null, p_observacao, 'transferencias', tid, doc, null, u.id);
    perform interno.mover_estoque(p_loja_id, it.produto_id, p_destino, it.qtd::int, 'transferencia', null, p_observacao, 'transferencias', tid, doc, null, u.id);
  end loop;
  return tid;
end
$$;
comment on function public.estoque_transferir(uuid, text, text, jsonb, text, uuid, uuid) is 'area=estoque; telas=H07; situacao=pronta; Transfere a lista entre Fundo e Frente na hora (sem aprovação). Não tira da frente o que está reservado em venda aberta. Idempotente por p_uuid_local: repetir o mesmo uuid devolve a transferência já feita, sem mover de novo e sem pedir o token outra vez; o uuid com outros dados é recusado (uuid_local_em_uso).';
comment on function public.estoque_transferir(uuid, text, text, jsonb, text, uuid, uuid) is 'area=estoque; telas=H07; situacao=pronta; Transfere a lista entre Fundo e Frente na hora (sem aprovação). Não tira da frente o que está reservado em venda aberta. Idempotente por p_uuid_local: repetir o mesmo uuid devolve a transferência já feita, sem mover de novo e sem pedir o token outra vez; o uuid com outros dados é recusado (uuid_local_em_uso). O mesmo uuid com outros produtos ou quantidades é recusado (uuid_local_em_uso).';

create or replace function public.estoque_entrada(
  p_loja_id uuid, p_produto_id uuid, p_local text, p_quantidade integer, p_motivo text,
  p_observacao text default null, p_custo_unitario numeric default null, p_token uuid default null,
  p_uuid_local uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  p public.produtos;
  mov uuid;
  ex public.estoque_movimentos;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('estoque_movimento:' || p_uuid_local::text, 0));
    select * into ex from public.estoque_movimentos m where m.uuid_local = p_uuid_local;
    if found then
      if ex.loja_id <> p_loja_id or ex.produto_id <> p_produto_id or ex.local <> p_local or ex.tipo <> 'entrada'
         or ex.quantidade <> p_quantidade or ex.motivo is distinct from p_motivo
         or (p_custo_unitario is not null and ex.custo_unitario is distinct from round(p_custo_unitario, 2)) then
        perform interno.erro('uuid_local_em_uso', 'Esta entrada já foi registrada com outros dados');
      end if;
      return ex.id;
    end if;
  end if;
  perform interno.autorizacao('estoque.entrada', p_token, 'produtos', p_produto_id, null, p_loja_id);
  if p_local not in ('frente', 'fundo') then perform interno.erro('local_invalido', 'Escolha Frente de loja ou Fundo de loja'); end if;
  if coalesce(p_quantidade, 0) <= 0 then perform interno.erro('quantidade_invalida', 'Informe uma quantidade inteira maior que zero'); end if;
  if p_motivo not in ('compra_sem_nota', 'devolucao_cliente', 'bonificacao', 'ajuste_inventario', 'transferencia_outra_loja', 'outro') then
    perform interno.erro('motivo_obrigatorio', 'Escolha o motivo');
  end if;
  if p_motivo = 'outro' and nullif(trim(coalesce(p_observacao, '')), '') is null then
    perform interno.erro('observacao_obrigatoria', 'Descreva o motivo em Observação');
  end if;
  select * into p from public.produtos where id = p_produto_id for update;
  if not found then perform interno.erro('produto_inexistente', 'Produto não encontrado'); end if;
  if p_custo_unitario is not null and p_custo_unitario <= 0 then perform interno.erro('custo_invalido', 'O custo precisa ser maior que zero'); end if;
  mov := interno.mover_estoque(p_loja_id, p_produto_id, p_local, p_quantidade, 'entrada', p_motivo, p_observacao,
                               null, null, null, null, u.id, coalesce(p_custo_unitario, p.custo));
  update public.estoque_movimentos set uuid_local = p_uuid_local where id = mov and p_uuid_local is not null;
  if p_custo_unitario is not null and p_custo_unitario <> p.custo then
    update public.produtos set custo = p_custo_unitario, atualizado_por = u.id where id = p.id;
    insert into public.historico_custo (produto_id, custo_anterior, custo_novo, origem, documento, usuario_id)
    values (p.id, p.custo, p_custo_unitario, 'entrada_manual', null, u.id);
  end if;
  return mov;
end
$$;
comment on function public.estoque_entrada(uuid, uuid, text, integer, text, text, numeric, uuid, uuid) is 'area=estoque; telas=H09,H08; situacao=pronta; Entrada manual (motivos: compra_sem_nota, devolucao_cliente, bonificacao, ajuste_inventario, transferencia_outra_loja, outro). Custo diferente entra no histórico. Idempotente por p_uuid_local: repetir o mesmo uuid devolve o movimento já gravado, sem entrar de novo.';
comment on function public.estoque_entrada(uuid, uuid, text, integer, text, text, numeric, uuid, uuid) is 'area=estoque; telas=H09,H08; situacao=pronta; Entrada manual (motivos: compra_sem_nota, devolucao_cliente, bonificacao, ajuste_inventario, transferencia_outra_loja, outro). Custo diferente entra no histórico. Idempotente por p_uuid_local: repetir o mesmo uuid devolve o movimento já gravado, sem entrar de novo. O mesmo uuid com outra quantidade, motivo ou custo é recusado (uuid_local_em_uso).';

create or replace function public.estoque_saida(
  p_loja_id uuid, p_produto_id uuid, p_local text, p_quantidade integer, p_motivo text,
  p_observacao text default null, p_token uuid default null, p_uuid_local uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  mov uuid;
  ex public.estoque_movimentos;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('estoque_movimento:' || p_uuid_local::text, 0));
    select * into ex from public.estoque_movimentos m where m.uuid_local = p_uuid_local;
    if found then
      if ex.loja_id <> p_loja_id or ex.produto_id <> p_produto_id or ex.local <> p_local or ex.tipo <> 'saida'
         or -ex.quantidade <> p_quantidade or ex.motivo is distinct from p_motivo then
        perform interno.erro('uuid_local_em_uso', 'Esta saída já foi registrada com outros dados');
      end if;
      return ex.id;
    end if;
  end if;
  perform interno.autorizacao('estoque.saida', p_token, 'produtos', p_produto_id, null, p_loja_id);
  if p_local not in ('frente', 'fundo') then perform interno.erro('local_invalido', 'Escolha Frente de loja ou Fundo de loja'); end if;
  if coalesce(p_quantidade, 0) <= 0 then perform interno.erro('quantidade_invalida', 'Informe uma quantidade inteira maior que zero'); end if;
  if p_motivo not in ('perda_avaria', 'vencido', 'uso_interno', 'brinde_amostra', 'ajuste_inventario', 'furto_extravio', 'outro') then
    perform interno.erro('motivo_obrigatorio', 'Escolha o motivo');
  end if;
  if p_motivo = 'outro' and nullif(trim(coalesce(p_observacao, '')), '') is null then
    perform interno.erro('observacao_obrigatoria', 'Descreva o motivo em Observação');
  end if;
  if p_quantidade > interno.saldo(p_loja_id, p_produto_id, p_local) then
    perform interno.erro('saida_maior_que_estoque', 'A saída não pode ser maior que o estoque de ' || interno.nome_local(p_local));
  end if;
  mov := interno.mover_estoque(p_loja_id, p_produto_id, p_local, -p_quantidade, 'saida', p_motivo, p_observacao,
                               null, null, null, null, u.id, null);
  update public.estoque_movimentos set uuid_local = p_uuid_local where id = mov and p_uuid_local is not null;
  return mov;
end
$$;
comment on function public.estoque_saida(uuid, uuid, text, integer, text, text, uuid, uuid) is 'area=estoque; telas=H09,H08; situacao=pronta; Saída manual (motivos: perda_avaria, vencido, uso_interno, brinde_amostra, ajuste_inventario, furto_extravio, outro). Não passa do estoque do local. Idempotente por p_uuid_local: repetir o mesmo uuid devolve o movimento já gravado, sem sair de novo.';
comment on function public.estoque_saida(uuid, uuid, text, integer, text, text, uuid, uuid) is 'area=estoque; telas=H09,H08; situacao=pronta; Saída manual (motivos: perda_avaria, vencido, uso_interno, brinde_amostra, ajuste_inventario, furto_extravio, outro). Não passa do estoque do local. Idempotente por p_uuid_local: repetir o mesmo uuid devolve o movimento já gravado, sem sair de novo. O mesmo uuid com outra quantidade ou motivo é recusado (uuid_local_em_uso).';

create or replace function public.dar_baixa(
  p_titulo_ids uuid[], p_valor_pago numeric, p_pagamentos jsonb, p_desconto numeric default 0, p_dispensar_multa_juros boolean default false,
  p_token uuid default null, p_substitui_recibo_id uuid default null, p_token_desconto uuid default null, p_uuid_local uuid default null, p_token_dispensa uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  aloc jsonb;
  l jsonb;
  lj uuid;
  cli uuid;
  cfg public.configuracoes;
  soma numeric;
  bid uuid;
  rid uuid;
  num bigint;
  aut uuid;
  t public.titulos;
  pg record;
  h date := public.hoje();
  conteudo jsonb;
  devido numeric;
  ex public.baixas;
begin
  perform interno.exigir_permissao(u.id, 'financeiro.baixa');
  -- repetição (duplo clique ou resposta perdida): devolve o recibo da baixa já feita, sem baixar de novo e sem pedir o token outra vez
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('dar_baixa:' || p_uuid_local::text, 0));
    select b.* into ex from public.baixas b where b.uuid_local = p_uuid_local;
    if found then
      perform interno.exigir_loja(u.id, ex.loja_id);
      if ex.usuario_id <> u.id or ex.valor_pago <> round(coalesce(p_valor_pago, -1), 2) or ex.desconto <> round(coalesce(p_desconto, 0), 2)
         or ex.dispensou_multa_juros <> coalesce(p_dispensar_multa_juros, false)
         or (select array_agg(distinct bp.titulo_id order by bp.titulo_id) from public.baixa_parcelas bp where bp.baixa_id = ex.id)
         is distinct from (select array_agg(distinct x order by x) from unnest(p_titulo_ids) x) then
        perform interno.erro('uuid_local_em_uso', 'Esta baixa já foi registrada com outros dados');
      end if;
      return ex.recibo_id;
    end if;
  end if;
  select min(loja_id::text)::uuid, min(cliente_id::text)::uuid into lj, cli from public.titulos where id = any (p_titulo_ids);
  if lj is null then perform interno.erro('sem_parcelas', 'Marque as parcelas em aberto'); end if;
  if (select count(distinct loja_id) from public.titulos where id = any (p_titulo_ids)) > 1
     or (select count(distinct cliente_id) from public.titulos where id = any (p_titulo_ids)) > 1 then
    perform interno.erro('parcelas_misturadas', 'Marque parcelas de um só cliente e uma só loja');
  end if;
  perform interno.exigir_loja(u.id, lj);
  select * into cfg from public.configuracoes where loja_id = lj;
  perform 1 from public.titulos where id = any (p_titulo_ids) order by id for update;
  p_desconto := coalesce(p_desconto, 0);
  if p_desconto < 0 or coalesce(p_valor_pago, -1) < 0 then perform interno.erro('valor_invalido', 'Valores não podem ser negativos'); end if;

  if p_dispensar_multa_juros then
    aut := interno.autorizacao('financeiro.dispensar_juros', coalesce(p_token_dispensa, p_token), 'titulos', p_titulo_ids[1], null, lj, 'Dispensar multa e juros');
  end if;
  aloc := interno.alocar_baixa(p_titulo_ids, p_valor_pago, p_desconto, coalesce(p_dispensar_multa_juros, false));
  devido := (aloc ->> 'total_devido')::numeric + p_desconto;
  if p_desconto > 0 and devido > 0 and p_desconto / devido * 100 > cfg.desconto_max_sem_senha then
    -- dispensar e desconto acima do limite são duas ações: cada uma com o seu token (p_token_desconto); sem ele, o p_token vale para o desconto quando não há dispensa
    aut := interno.autorizacao('financeiro.desconto_baixa', coalesce(p_token_desconto, case when p_dispensar_multa_juros then null else p_token end), 'titulos', p_titulo_ids[1],
                               jsonb_build_object('desconto', p_desconto), lj, 'Desconto acima do limite');
  end if;
  if (aloc ->> 'sobra')::numeric > 0 or (aloc ->> 'desconto_sobra')::numeric > 0 then
    perform interno.erro('valor_acima_devido', 'O valor passa do total devido (R$ ' || to_char((aloc ->> 'total_devido')::numeric, 'FM999G990D00') || ')');
  end if;
  if p_valor_pago + p_desconto <= 0 then perform interno.erro('valor_invalido', 'Informe o valor que o cliente está pagando'); end if;
  select coalesce(sum(round((e ->> 'valor')::numeric, 2)), 0) into soma from jsonb_array_elements(coalesce(p_pagamentos, '[]')) e;
  if soma <> p_valor_pago then perform interno.erro('soma_formas', 'A soma das formas tem que dar exatamente o valor pago'); end if;

  insert into public.baixas (loja_id, cliente_id, valor_pago, multa, juros, desconto, dispensou_multa_juros, usuario_id, autorizador_id, uuid_local)
  values (lj, cli, p_valor_pago, 0, 0, p_desconto, coalesce(p_dispensar_multa_juros, false), u.id,
          case when aut is not null then interno.autorizador_de(aut) end, p_uuid_local)
  returning id into bid;

  for l in select * from jsonb_array_elements(aloc -> 'parcelas') loop
    select * into t from public.titulos where id = (l ->> 'titulo_id')::uuid;
    insert into public.baixa_parcelas (baixa_id, titulo_id, principal_antes, multa_cobrada_antes, multa_pendente_antes, juros_pendente_antes, juros_desde_antes,
      situacao_antes, multa_paga, juros_pago, principal_pago, desconto, multa_dispensada, juros_dispensado, principal_depois)
    values (bid, t.id, t.principal_aberto, t.multa_cobrada, t.multa_pendente, t.juros_pendente, t.juros_desde, t.situacao,
      (l ->> 'multa_paga')::numeric, (l ->> 'juros_pago')::numeric, (l ->> 'principal_pago')::numeric, (l ->> 'desconto')::numeric,
      (l ->> 'multa_dispensada')::numeric, (l ->> 'juros_dispensado')::numeric, (l ->> 'principal_depois')::numeric);
    update public.titulos set
      principal_aberto = (l ->> 'principal_depois')::numeric,
      multa_cobrada = multa_cobrada or (l ->> 'dias_atraso')::int > 0,
      multa_pendente = (l ->> 'multa')::numeric - (l ->> 'multa_paga')::numeric,
      juros_pendente = (l ->> 'juros')::numeric - (l ->> 'juros_pago')::numeric,
      juros_desde = greatest(h, juros_desde),
      situacao = case when (l ->> 'principal_depois')::numeric = 0 then 'quitado' else 'aberto' end,
      quitado_em = case when (l ->> 'principal_depois')::numeric = 0 then public.agora() end
    where id = t.id;
  end loop;
  update public.baixas set multa = (select coalesce(sum((x ->> 'multa_paga')::numeric), 0) from jsonb_array_elements(aloc -> 'parcelas') x),
    juros = (select coalesce(sum((x ->> 'juros_pago')::numeric), 0) from jsonb_array_elements(aloc -> 'parcelas') x)
  where id = bid;

  for pg in select f.id as forma_id, f.conta_id, f.nome, round((e ->> 'valor')::numeric, 2) as valor
            from jsonb_array_elements(coalesce(p_pagamentos, '[]')) e join public.formas_pagamento f on f.id = (e ->> 'forma_id')::uuid
            where f.loja_id = lj and f.ativa and f.tipo not in ('prazo', 'credito_cliente') loop
    insert into public.baixa_pagamentos (baixa_id, forma_id, conta_id, valor) values (bid, pg.forma_id, pg.conta_id, pg.valor);
    insert into public.lancamentos (loja_id, conta_id, tipo, categoria, descricao, valor, data, origem_tabela, origem_id, forma_id, usuario_id)
    values (lj, pg.conta_id, 'entrada', 'Recebimento a prazo', 'Baixa de parcela · ' || pg.nome, pg.valor, h, 'baixas', bid, pg.forma_id, u.id);
  end loop;
  if (select coalesce(sum(valor), 0) from public.baixa_pagamentos where baixa_id = bid) <> p_valor_pago then
    perform interno.erro('forma_invalida', 'Forma de pagamento inválida para a baixa');
  end if;

  -- Recibo (retrato do dia).
  num := interno.proximo_numero(lj, 'recibo');
  conteudo := jsonb_build_object(
    'numero', num, 'data', public.agora(), 'operador', u.nome,
    'cliente', (select jsonb_build_object('id', c.id, 'nome', c.nome, 'documento', c.documento, 'telefone', c.telefone) from public.clientes c where c.id = cli),
    'parcelas', (select jsonb_agg(jsonb_build_object(
        'titulo_id', bp.titulo_id, 'parcela', ti.parcela, 'total_parcelas', ti.total_parcelas, 'vencimento', ti.vencimento,
        'compra', jsonb_build_object('venda_id', v.id, 'tipo', v.tipo, 'numero', v.numero, 'data', v.finalizada_em, 'total', v.total,
          'produtos', (select jsonb_agg(jsonb_build_object('descricao', i.descricao, 'quantidade', i.quantidade, 'total', i.total) order by i.criado_em)
                       from public.venda_itens i where i.venda_id = v.id and not i.cancelado)),
        'multa', bp.multa_paga, 'juros', bp.juros_pago, 'principal', bp.principal_pago, 'desconto', bp.desconto,
        'multa_dispensada', bp.multa_dispensada, 'juros_dispensado', bp.juros_dispensado, 'principal_depois', bp.principal_depois,
        'falta_da_compra', (select coalesce(sum(t2.principal_aberto), 0) from public.titulos t2 where t2.venda_id = v.id and t2.situacao = 'aberto'))
        order by ti.vencimento, ti.parcela)
      from public.baixa_parcelas bp join public.titulos ti on ti.id = bp.titulo_id join public.vendas v on v.id = ti.venda_id where bp.baixa_id = bid),
    'formas', (select jsonb_agg(jsonb_build_object('forma', f.nome, 'valor', bp.valor)) from public.baixa_pagamentos bp join public.formas_pagamento f on f.id = bp.forma_id where bp.baixa_id = bid),
    'valor_pago', p_valor_pago, 'desconto', p_desconto, 'dispensou_multa_juros', coalesce(p_dispensar_multa_juros, false),
    'saldo_devedor', (select coalesce(sum(principal_aberto), 0) from public.titulos where cliente_id = cli and situacao = 'aberto'),
    'substitui_numero', (select numero from public.recibos where id = p_substitui_recibo_id));
  if p_substitui_recibo_id is not null and not exists (select 1 from public.recibos r where r.id = p_substitui_recibo_id and r.desfeito
                                                       and r.substituido_por_id is null and r.cliente_id = cli) then
    perform interno.erro('recibo_invalido', 'O recibo a substituir precisa estar desfeito e ser do mesmo cliente');
  end if;
  insert into public.recibos (loja_id, numero, cliente_id, conteudo, substitui_recibo_id) values (lj, num, cli, conteudo, p_substitui_recibo_id) returning id into rid;
  if p_substitui_recibo_id is not null then update public.recibos set substituido_por_id = rid where id = p_substitui_recibo_id; end if;
  update public.baixas set recibo_id = rid where id = bid;
  return rid;
end
$$;
comment on function public.dar_baixa(uuid[], numeric, jsonb, numeric, boolean, uuid, uuid, uuid, uuid, uuid) is 'area=prazo; telas=H15,H16; situacao=pronta; Baixa na data de hoje: encargos e depois principal, da mais antiga para a mais nova; parcial deixa o resto com o vencimento original, multa não volta e juros recomeçam hoje. Formas somam exatamente o valor pago e entram na conta de cada forma. Devolve o recibo. Dispensar multa e juros usa p_token_dispensa (ou p_token, como antes); desconto acima do limite usa p_token_desconto (duas ações, duas senhas). Idempotente por p_uuid_local: repetir devolve o recibo já emitido.';
comment on function public.dar_baixa(uuid[], numeric, jsonb, numeric, boolean, uuid, uuid, uuid, uuid, uuid) is 'area=prazo; telas=H15,H16; situacao=pronta; Baixa na data de hoje: encargos e depois principal, da mais antiga para a mais nova; parcial deixa o resto com o vencimento original, multa não volta e juros recomeçam hoje. Formas somam exatamente o valor pago e entram na conta de cada forma. Devolve o recibo. Dispensar multa e juros usa p_token_dispensa (ou p_token, como antes); desconto acima do limite usa p_token_desconto (duas ações, duas senhas). Idempotente por p_uuid_local: repetir devolve o recibo já emitido. O mesmo uuid com outras parcelas, valor, desconto ou dispensa é recusado (uuid_local_em_uso).';

do $$ begin perform interno.aplicar_grants(); end $$;
