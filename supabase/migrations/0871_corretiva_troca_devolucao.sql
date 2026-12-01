-- 0871 · Corretiva: troca e devolução na cópia NFC-e de DAV a prazo, "forma original" com crédito do cliente ou prazo, e uuid com outros dados.
--  * registrar_devolucao abate as parcelas de coalesce(origem_dav_id, venda): devolução na cópia NFC-e de um DAV a prazo agora abate o prazo.
--    registrar_troca confere a prazo pelas parcelas do mesmo jeito (antes não achava as parcelas da cópia).
--  * Configurações › forma original: venda paga só com crédito do cliente devolve como crédito do cliente (caminho credito_cliente); venda só a
--    prazo não tem forma original, então deixa o operador escolher (o abatimento das parcelas cobre quase tudo).
--  * "mesmo uuid com outros dados" passa a comparar os itens e quantidades (e a forma da devolução) com o que foi gravado: uuid_local_em_uso.
--  * interno.itens_assinatura: texto "id:quantidade" ordenado, para comparar a lista da chamada com o gravado.

create or replace function interno.itens_assinatura(p_itens jsonb, p_campo text)
returns text
language sql immutable
set search_path = ''
as $$
  select coalesce(string_agg(x.k || ':' || trim_scale(x.q)::text, ',' order by x.k), '')
  from (select e ->> p_campo as k, sum((e ->> 'quantidade')::numeric) as q from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) e group by 1) x
$$;

create or replace function public.registrar_troca(p_venda_origem_id uuid, p_venda_destino_id uuid, p_itens jsonb, p_ticket text default null, p_token uuid default null,
  p_uuid_local uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  o public.vendas;
  d public.vendas;
  cfg public.configuracoes;
  it record;
  tid uuid;
  num bigint;
  valor numeric := 0;
  aut uuid;
  doc text;
  lj uuid;
  ex public.trocas;
begin
  -- repetição (resposta perdida): logo depois de conferir a loja, antes de qualquer outra conferência (a venda de destino pode até já ter fechado)
  select v.loja_id into lj from public.vendas v where v.id = p_venda_destino_id;
  if lj is null then perform interno.erro('venda_inexistente', 'Venda de destino não encontrada'); end if;
  perform interno.exigir_loja(u.id, lj);
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('registrar_troca:' || p_uuid_local::text, 0));
    select t.* into ex from public.trocas t where t.uuid_local = p_uuid_local;
    if found then
      if ex.venda_origem_id <> p_venda_origem_id or ex.usuario_id <> u.id
         or coalesce((select string_agg(x.k || ':' || trim_scale(x.q)::text, ',' order by x.k)
                      from (select ti.venda_item_id::text as k, sum(ti.quantidade)::numeric as q from public.troca_itens ti where ti.troca_id = ex.id group by 1) x), '')
            <> interno.itens_assinatura(p_itens, 'venda_item_id') then
        perform interno.erro('uuid_local_em_uso', 'Esta troca já foi registrada com outros dados');
      end if;
      return ex.id;
    end if;
  end if;
  d := interno.venda_aberta(p_venda_destino_id, u.id);
  perform interno.exigir_permissao(u.id, 'venda.troca');
  -- trava a venda de origem: troca e devolução do mesmo item em dois terminais não passam juntas na conferência de quantidade
  select * into o from public.vendas where id = p_venda_origem_id for update;
  if not found or o.loja_id <> d.loja_id then perform interno.erro('venda_inexistente', 'Venda de origem não encontrada'); end if;
  if o.situacao not in ('finalizada', 'importada') then perform interno.erro('nao_se_aplica', 'Só venda finalizada pode ser trocada'); end if;
  -- a prazo: as parcelas são do DAV, mesmo quando a venda trocada é a cópia NFC-e dele
  if exists (select 1 from public.titulos t where t.venda_id = coalesce(o.origem_dav_id, o.id) and t.situacao = 'aberto') then
    perform interno.erro('nao_implementado', 'nao_implementado: troca de venda a prazo (abater parcelas). Use a devolução.');
  end if;
  select * into cfg from public.configuracoes where loja_id = d.loja_id;
  if cfg.troca_exige_ticket and upper(trim(coalesce(p_ticket, ''))) <> 'T' || o.numero then
    perform interno.erro('ticket_invalido', 'Informe o número do ticket de troca desta venda');
  end if;
  if public.hoje() - interno.data_local(o.finalizada_em) > cfg.troca_prazo_dias then
    aut := interno.autorizacao('venda.troca_fora_prazo', p_token, 'vendas', o.id, null, o.loja_id, 'Troca fora do prazo');
  elsif cfg.troca_pede_senha then
    aut := interno.autorizacao('venda.devolucao_autorizar', p_token, 'vendas', o.id, null, o.loja_id, 'Troca');
  end if;
  num := interno.proximo_numero(o.loja_id, 'troca');
  doc := 'Troca ' || num || ' (venda ' || o.numero || ')';
  insert into public.trocas (loja_id, numero, venda_origem_id, venda_destino_id, caixa_id, ticket, valor_credito, usuario_id, autorizador_id, uuid_local)
  values (o.loja_id, num, o.id, d.id, d.caixa_id, p_ticket, 0.01, u.id, interno.autorizador_de(aut), p_uuid_local) returning id into tid;
  for it in select (e ->> 'venda_item_id')::uuid as item_id, (e ->> 'quantidade')::int as qtd, x.produto_id, x.vendida, x.ja_devolvida, x.valor_unitario, x.descricao
            from jsonb_array_elements(coalesce(p_itens, '[]')) e
            join interno.itens_devolviveis(o.id) x on x.venda_item_id = (e ->> 'venda_item_id')::uuid loop
    if it.qtd is null or it.qtd <= 0 or it.qtd > it.vendida - it.ja_devolvida then
      perform interno.erro('quantidade_invalida', 'Quantidade maior que a disponível para troca: ' || it.descricao);
    end if;
    insert into public.troca_itens (troca_id, venda_item_id, produto_id, quantidade, valor_unitario, volta_estoque)
    values (tid, it.item_id, it.produto_id, it.qtd, it.valor_unitario, cfg.troca_volta_estoque);
    valor := valor + it.qtd * it.valor_unitario;
    if cfg.troca_volta_estoque then
      perform interno.mover_estoque(o.loja_id, it.produto_id, 'frente', it.qtd, 'troca', null, null, 'trocas', tid, doc, d.caixa_id, u.id);
    end if;
  end loop;
  if valor <= 0 then perform interno.erro('lista_vazia', 'Escolha os itens devolvidos'); end if;
  update public.trocas set valor_credito = valor where id = tid;
  update public.vendas set credito_troca = credito_troca + valor where id = d.id;
  if d.cliente_id is null and o.cliente_id is not null then update public.vendas set cliente_id = o.cliente_id where id = d.id; end if;
  return tid;
end
$$;
comment on function public.registrar_troca(uuid, uuid, jsonb, text, uuid, uuid) is 'area=vendas; telas=D18,D07b; situacao=pronta; P11: itens devolvidos pelo valor pago de fato viram crédito de troca na venda aberta. Prazo, ticket e senha conforme Configurações. Troca de venda a prazo ainda não implementada. Idempotente por p_uuid_local (repetir devolve a troca já feita, antes das conferências); trava a venda de origem (for update).';
comment on function public.registrar_troca(uuid, uuid, jsonb, text, uuid, uuid) is 'area=vendas; telas=D18,D07b; situacao=pronta; P11: itens devolvidos pelo valor pago de fato viram crédito de troca na venda aberta. Prazo, ticket e senha conforme Configurações. Troca de venda a prazo ainda não implementada. Idempotente por p_uuid_local (repetir devolve a troca já feita, antes das conferências); trava a venda de origem (for update). O mesmo uuid com outros itens ou quantidades é recusado (uuid_local_em_uso). Venda a prazo conferida pelas parcelas do DAV quando a origem é a cópia NFC-e.';

create or replace function public.registrar_devolucao(
  p_venda_id uuid, p_itens jsonb, p_forma_reembolso text, p_forma_id uuid default null, p_cliente_id uuid default null,
  p_terminal_id uuid default null, p_token uuid default null, p_reembolso_esperado numeric default null, p_uuid_local uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  cfg public.configuracoes;
  it record;
  did uuid;
  num bigint;
  valor numeric := 0;
  abatido numeric := 0;
  reembolso numeric;
  cid uuid;
  aut uuid;
  cliente uuid;
  doc text;
  ex public.devolucoes;
  forma uuid := p_forma_id;
  originais uuid[];
begin
  select * into v from public.vendas where id = p_venda_id for update;
  if not found then perform interno.erro('venda_inexistente', 'Venda não encontrada'); end if;
  perform interno.exigir_loja(u.id, v.loja_id);
  -- repetição (resposta perdida): devolve o que já foi feito, antes das conferências, da senha e do caixa
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('registrar_devolucao:' || p_uuid_local::text, 0));
    select d.* into ex from public.devolucoes d where d.uuid_local = p_uuid_local;
    if found then
      if ex.venda_id <> v.id or ex.usuario_id <> u.id or ex.forma_reembolso <> p_forma_reembolso
         or coalesce((select string_agg(x.k || ':' || trim_scale(x.q)::text, ',' order by x.k)
                      from (select di.venda_item_id::text as k, sum(di.quantidade)::numeric as q from public.devolucao_itens di where di.devolucao_id = ex.id group by 1) x), '')
            <> interno.itens_assinatura(p_itens, 'venda_item_id') then
        perform interno.erro('uuid_local_em_uso', 'Esta devolução já foi registrada com outros dados');
      end if;
      return jsonb_build_object('id', ex.id, 'valor', ex.valor_total, 'abatido', ex.abatido_prazo, 'reembolsado', ex.reembolsado, 'repetida', true);
    end if;
  end if;
  perform interno.exigir_permissao(u.id, 'venda.devolucao');
  if v.situacao not in ('finalizada', 'importada') then perform interno.erro('nao_se_aplica', 'Só venda finalizada pode ter devolução'); end if;
  if p_forma_reembolso not in ('dinheiro', 'credito_cliente', 'forma') then perform interno.erro('forma_invalida', 'Escolha a forma de reembolso'); end if;
  select * into cfg from public.configuracoes where loja_id = v.loja_id;
  -- a forma escolhida tem de ser desta loja e estar ativa
  if forma is not null and not exists (select 1 from public.formas_pagamento f where f.id = forma and f.loja_id = v.loja_id and f.ativa) then
    perform interno.erro('forma_invalida', 'Forma de pagamento inválida para esta loja');
  end if;
  if p_forma_reembolso = 'forma' and forma is null and cfg.devolucao_forma_reembolso <> 'forma_original' then
    perform interno.erro('forma_invalida', 'Escolha a forma de reembolso');
  end if;
  -- Configurações › devolução: a loja pode fixar como devolve
  if cfg.devolucao_forma_reembolso = 'dinheiro' and p_forma_reembolso <> 'dinheiro' then
    perform interno.erro('forma_reembolso_fixa', 'Esta loja devolve só em dinheiro');
  elsif cfg.devolucao_forma_reembolso = 'credito_cliente' and p_forma_reembolso <> 'credito_cliente' then
    perform interno.erro('forma_reembolso_fixa', 'Esta loja devolve só em crédito do cliente');
  elsif cfg.devolucao_forma_reembolso = 'forma_original' then
    select array_agg(distinct p.forma_id) into originais from public.venda_pagamentos p
    where p.venda_id = v.id and p.ativo and p.tipo not in ('prazo', 'credito_cliente');
    if originais is not null then
      -- paga em dinheiro, cartão, PIX...: devolve numa dessas formas
      if p_forma_reembolso <> 'forma' then perform interno.erro('forma_reembolso_fixa', 'Esta loja devolve na forma de pagamento original da venda'); end if;
      if forma is null and cardinality(originais) = 1 then forma := originais[1]; end if;
      if forma is null or not (forma = any (originais)) then
        perform interno.erro('forma_reembolso_fixa', 'Esta loja devolve na forma de pagamento original: escolha uma das formas usadas na venda');
      end if;
    elsif exists (select 1 from public.venda_pagamentos p where p.venda_id = v.id and p.ativo and p.tipo = 'credito_cliente') then
      -- paga só com crédito do cliente: o reembolso volta pelo caminho do crédito do cliente
      if p_forma_reembolso <> 'credito_cliente' then
        perform interno.erro('forma_reembolso_fixa', 'Venda paga com crédito do cliente: o reembolso volta como crédito do cliente');
      end if;
    end if;
    -- venda só a prazo: não há forma original (a devolução abate as parcelas); o que sobrar, o operador escolhe
  end if;
  cid := interno.caixa_aberto_terminal(coalesce(p_terminal_id, v.terminal_id));
  if public.hoje() - interno.data_local(v.finalizada_em) > cfg.troca_prazo_dias then
    aut := interno.autorizacao('venda.troca_fora_prazo', p_token, 'vendas', v.id, null, v.loja_id, 'Devolução fora do prazo');
  elsif cfg.devolucao_pede_senha then
    aut := interno.autorizacao('venda.devolucao_autorizar', p_token, 'vendas', v.id, null, v.loja_id, 'Devolução');
  else
    aut := interno.autorizacao('venda.devolucao', null, 'vendas', v.id, null, v.loja_id, 'Devolução');
  end if;
  cliente := coalesce(v.cliente_id, p_cliente_id);
  if p_forma_reembolso = 'credito_cliente' and cliente is null then
    perform interno.erro('cliente_obrigatorio', 'Crédito do cliente: informe CPF, CNPJ ou telefone de um cliente cadastrado');
  end if;
  num := interno.proximo_numero(v.loja_id, 'devolucao');
  doc := 'Devolução ' || num || ' (venda ' || v.numero || ')';
  insert into public.devolucoes (loja_id, numero, venda_id, caixa_id, forma_reembolso, forma_id, cliente_id, valor_total, usuario_id, autorizador_id, uuid_local)
  values (v.loja_id, num, v.id, cid, p_forma_reembolso, forma, cliente, 0.01, u.id, interno.autorizador_de(aut), p_uuid_local) returning id into did;
  for it in select (e ->> 'venda_item_id')::uuid as item_id, (e ->> 'quantidade')::int as qtd, x.produto_id, x.vendida, x.ja_devolvida, x.valor_unitario, x.descricao
            from jsonb_array_elements(coalesce(p_itens, '[]')) e
            join interno.itens_devolviveis(v.id) x on x.venda_item_id = (e ->> 'venda_item_id')::uuid loop
    if it.qtd is null or it.qtd <= 0 or it.qtd > it.vendida - it.ja_devolvida then
      perform interno.erro('quantidade_invalida', 'Quantidade maior que a disponível para devolução: ' || it.descricao);
    end if;
    insert into public.devolucao_itens (devolucao_id, venda_item_id, produto_id, quantidade, valor_unitario, volta_estoque)
    values (did, it.item_id, it.produto_id, it.qtd, it.valor_unitario, cfg.troca_volta_estoque);
    valor := valor + it.qtd * it.valor_unitario;
    if cfg.troca_volta_estoque then
      perform interno.mover_estoque(v.loja_id, it.produto_id, 'frente', it.qtd, 'devolucao', null, null, 'devolucoes', did, doc, cid, u.id);
    end if;
  end loop;
  if valor <= 0 then perform interno.erro('lista_vazia', 'Escolha os itens devolvidos'); end if;
  -- as parcelas a prazo são do DAV, mesmo quando a devolução é na cópia NFC-e dele
  abatido := interno.abater_parcelas(coalesce(v.origem_dav_id, v.id), valor, did);
  reembolso := valor - abatido;
  -- uma parcela paga no meio do atendimento muda o quanto abate do prazo e, com isso, o reembolso: a tela confirma o valor que mostrou
  if p_reembolso_esperado is not null and abs(p_reembolso_esperado - reembolso) > 0.005 then
    perform interno.erro('reembolso_mudou', 'O valor a devolver mudou para R$ ' || to_char(reembolso, 'FM999G990D00') || ' (uma parcela foi paga durante o atendimento). Confira e confirme de novo');
  end if;
  if reembolso > 0 and p_forma_reembolso = 'credito_cliente' then
    perform interno.mover_credito(cliente, reembolso, 'devolucao', doc, v.id, cid, null, null, u.id, aut);
  end if;
  update public.devolucoes set valor_total = valor, abatido_prazo = abatido, reembolsado = reembolso where id = did;
  update public.vendas set devolvido_valor = devolvido_valor + valor where id = v.id;
  if v.cliente_id is not null then perform interno.recalcular_etiquetas(v.cliente_id); end if;
  return jsonb_build_object('id', did, 'valor', valor, 'abatido', abatido, 'reembolsado', reembolso);
end
$$;
comment on function public.registrar_devolucao(uuid, jsonb, text, uuid, uuid, uuid, uuid, numeric, uuid) is 'area=vendas; telas=D19; situacao=pronta; retorno=DevolucaoRegistrada; Itens pelo valor pago de fato; prazo abate parcelas em aberto (mais nova primeiro, P10); o resto volta em dinheiro, crédito do cliente (pede cliente) ou outra forma da loja. Faz valer Configurações › devolução (forma_reembolso_fixa). p_reembolso_esperado: recusa (reembolso_mudou) se o reembolso calculado for outro. Idempotente por p_uuid_local. Devolve {id, valor, abatido, reembolsado}. Grava operador e quem autorizou.';
comment on function public.registrar_devolucao(uuid, jsonb, text, uuid, uuid, uuid, uuid, numeric, uuid) is 'area=vendas; telas=D19; situacao=pronta; retorno=DevolucaoRegistrada; Itens pelo valor pago de fato; prazo abate parcelas em aberto (mais nova primeiro, P10); o resto volta em dinheiro, crédito do cliente (pede cliente) ou outra forma da loja. Faz valer Configurações › devolução (forma_reembolso_fixa). p_reembolso_esperado: recusa (reembolso_mudou) se o reembolso calculado for outro. Idempotente por p_uuid_local. Devolve {id, valor, abatido, reembolsado}. Grava operador e quem autorizou. Venda a prazo: abate as parcelas do DAV também quando a devolução é na cópia NFC-e. Com Configurações › forma original: venda paga com crédito do cliente volta como crédito do cliente; venda só a prazo deixa escolher. O mesmo uuid com outros itens ou outra forma é recusado (uuid_local_em_uso).';

do $$ begin perform interno.aplicar_grants(); end $$;
