-- 0860 · D17: venda com troca não desfeita não cancela; crédito de troca usado volta como crédito do cliente (e aparece na prévia).
--  * previa_cancelamento (e por isso cancelar_venda_finalizada): bloqueia venda que teve troca não desfeita (venda_origem_id = a venda):
--    cancelar depois de uma troca devolvia à Frente o item já devolvido e deixava o cliente com a venda e com o crédito.
--  * Venda que usou crédito de troca: o crédito volta como CRÉDITO DO CLIENTE (a troca já está usada, não reabre). credito_volta soma o crédito do
--    cliente pago e o de troca; credito_troca_volta mostra a parte da troca. Sem cliente na venda, a prévia bloqueia (não há onde pôr o crédito).
--  * interno.cancelar_venda_estornar (cancelamento fiscal) também desconta o que foi trocado e devolve o crédito de troca.
-- Fica depois da 0852 (fiscal): a prévia e o núcleo nascem lá e esta versão é a que vale em qualquer ordem.

create or replace function public.previa_cancelamento(p_venda_id uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  bloqueio text;
  troca_volta numeric;
  credito_cliente numeric;
begin
  select * into v from public.vendas where id = p_venda_id;
  if not found then perform interno.erro('venda_inexistente', 'Venda não encontrada'); end if;
  perform interno.exigir_loja(u.id, v.loja_id);
  -- crédito de troca usado nesta venda volta como crédito do cliente (só dá se a venda tem cliente)
  troca_volta := least(v.credito_troca, v.total);
  credito_cliente := coalesce((select sum(p.valor) from public.venda_pagamentos p where p.venda_id = v.id and p.ativo and p.tipo = 'credito_cliente'), 0);
  bloqueio := case
    when v.situacao = 'importada' then 'DAV importado: cancele a NFC-e'
    when v.situacao <> 'finalizada' then 'Esta venda não está finalizada'
    when exists (select 1 from public.nfce n where n.venda_id = v.id and n.situacao in ('autorizada', 'contingencia')) then 'Cancele a NFC-e primeiro'
    when exists (select 1 from public.trocas t where t.venda_origem_id = v.id and t.situacao <> 'desfeita')
      then 'Venda que já teve troca não pode ser cancelada (a troca precisa estar desfeita)'
    when troca_volta > 0 and v.cliente_id is null then 'Esta venda usou crédito de troca e não tem cliente: identifique o cliente para devolver o crédito'
    when v.devolvido_valor > 0 or exists (select 1 from public.devolucoes d where d.venda_id = v.id) then 'Venda que já teve devolução não pode ser cancelada'
    when exists (select 1 from public.titulos t where t.venda_id = v.id and t.principal_aberto < t.valor and t.situacao <> 'cancelado')
      then 'Esta venda tem parcela paga: primeiro desfaça as baixas em Contas a receber'
    when exists (select 1 from public.caixas c where c.id = v.caixa_id and c.fechado_em is not null)
      and not exists (select 1 from public.caixas c2 where c2.terminal_id = v.terminal_id and c2.fechado_em is null) then 'Caixa fechado'
  end;
  return jsonb_build_object(
    'pode_cancelar', bloqueio is null,
    'bloqueio', bloqueio,
    'produtos', (select coalesce(jsonb_agg(jsonb_build_object('descricao', i.descricao, 'quantidade', i.quantidade)), '[]')
                 from public.venda_itens i where i.venda_id = v.id and not i.cancelado),
    'sai_do_historico', v.cliente_id is not null,
    'dinheiro_devolver', coalesce((select sum(p.valor) from public.venda_pagamentos p where p.venda_id = v.id and p.ativo and p.tipo = 'dinheiro'), 0) - v.troco,
    -- crédito que volta ao cliente: o que pagou com crédito do cliente + o crédito de troca usado
    'credito_volta', credito_cliente + troca_volta,
    'credito_troca_volta', troca_volta,
    'credito_troca_modo', case when troca_volta > 0 then 'credito_do_cliente' end,
    'prazo_cancelado', coalesce((select sum(t.principal_aberto) from public.titulos t where t.venda_id = v.id and t.situacao = 'aberto'), 0),
    'estornos', (select coalesce(jsonb_agg(jsonb_build_object('forma', f.nome, 'tipo', p.tipo, 'valor', p.valor)), '[]')
                 from public.venda_pagamentos p join public.formas_pagamento f on f.id = p.forma_id
                 where p.venda_id = v.id and p.ativo and p.tipo in ('credito', 'debito', 'pix', 'vale', 'outro')));
end
$$;
comment on function public.previa_cancelamento(uuid) is 'area=vendas; telas=D17; situacao=pronta; retorno=PreviaCancelamento; Produtos que voltam à frente, dinheiro a devolver, crédito que volta, estornos e bloqueios (devolução, parcela paga, importado). NFC-e com nota autorizada (ou em contingência) não cancela por aqui: "Cancele a NFC-e primeiro" (N06); o cancelamento da nota cancela a venda.';
comment on function public.previa_cancelamento(uuid) is 'area=vendas; telas=D17; situacao=pronta; retorno=PreviaCancelamento; Produtos que voltam à frente, dinheiro a devolver, crédito que volta (credito_volta = crédito do cliente usado + crédito de troca usado; credito_troca_volta mostra a parte da troca, que volta como crédito do cliente), estornos e bloqueios (devolução, troca não desfeita, parcela paga, importado, nota autorizada: Cancele a NFC-e primeiro).';

create or replace function interno.cancelar_venda_estornar(p_venda_id uuid, p_usuario uuid, p_autorizador uuid, p_motivo text, p_observacao text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.vendas;
  cid uuid;
  doc text;
  it record;
  credito numeric;
  dinheiro numeric;
  estornos jsonb;
  cancel_id uuid;
  nota text := p_observacao;
  teve_devolucao boolean;
  teve_baixa boolean;
  teve_troca boolean;
  troca_volta numeric;
begin
  if p_usuario is null then perform interno.erro('usuario_obrigatorio', 'Cancelamento fiscal sem usuário'); end if;
  select * into v from public.vendas where id = p_venda_id for update;
  if not found then perform interno.erro('venda_inexistente', 'Venda não encontrada'); end if;
  if v.situacao = 'cancelada' then return jsonb_build_object('ja_cancelada', true, 'venda_id', v.id); end if;
  if v.situacao not in ('finalizada', 'aguardando_autorizacao') then
    perform interno.erro('venda_situacao', 'A venda está ' || v.situacao || ': não dá para cancelar');
  end if;
  doc := case v.tipo when 'dav' then 'DAV ' || v.numero else 'NFC-e ' || v.serie || '/' || v.numero end || ' cancelado';
  select c.id into cid from public.caixas c where c.terminal_id = v.terminal_id and c.fechado_em is null;

  if v.origem_dav_id is not null then
    update public.vendas set situacao = 'cancelada', cancelada_em = public.agora(), cancelada_por = p_usuario where id = v.id;
    update public.vendas set situacao = 'finalizada', nfce_importada_id = null where id = v.origem_dav_id and situacao = 'importada';
    insert into public.cancelamentos (venda_id, caixa_id, motivo, observacao, dinheiro_devolvido, credito_devolvido, estornos, usuario_id, autorizador_id)
    values (v.id, cid, p_motivo, nota || ' [cópia NFC-e de DAV importado: o DAV voltou a finalizado]', 0, 0, '[]', p_usuario, p_autorizador)
    returning id into cancel_id;
    return jsonb_build_object('venda_id', v.id, 'cancelamento_id', cancel_id, 'dav_restaurado', v.origem_dav_id);
  end if;

  teve_devolucao := v.devolvido_valor > 0 or exists (select 1 from public.devolucoes d where d.venda_id = v.id);
  teve_baixa := exists (select 1 from public.titulos t where t.venda_id = v.id and t.principal_aberto < t.valor and t.situacao <> 'cancelado');
  teve_troca := exists (select 1 from public.trocas t where t.venda_origem_id = v.id and t.situacao <> 'desfeita');
  if teve_troca then nota := nota || ' [a venda tinha troca: voltou à Frente só o que não foi trocado; conferir o crédito da troca]'; end if;
  if teve_devolucao then nota := nota || ' [a venda tinha devolução: voltou à Frente só o que não foi devolvido]'; end if;
  if teve_baixa then nota := nota || ' [a venda tinha parcela paga: conferir as baixas em Contas a receber]'; end if;

  for it in select i.produto_id,
                   sum(i.quantidade - coalesce((select sum(di.quantidade) from public.devolucao_itens di where di.venda_item_id = i.id), 0)
                                    - coalesce((select sum(ti.quantidade) from public.troca_itens ti join public.trocas t on t.id = ti.troca_id
                                                where ti.venda_item_id = i.id and t.situacao <> 'desfeita'), 0))::int as qtd
            from public.venda_itens i where i.venda_id = v.id and not i.cancelado group by i.produto_id loop
    if it.qtd > 0 then
      perform interno.mover_estoque(v.loja_id, it.produto_id, 'frente', it.qtd, 'venda_cancelada', p_motivo, nota, 'vendas', v.id, doc, cid, p_usuario);
    end if;
  end loop;

  select coalesce(sum(p.valor) filter (where p.tipo = 'credito_cliente'), 0), coalesce(sum(p.valor) filter (where p.tipo = 'dinheiro'), 0) - v.troco
    into credito, dinheiro
  from public.venda_pagamentos p where p.venda_id = v.id and p.ativo;
  -- o crédito de troca usado nesta venda volta como crédito do cliente (junto com o crédito do cliente pago)
  troca_volta := least(v.credito_troca, v.total);
  if troca_volta > 0 and v.cliente_id is null then nota := nota || ' [a venda usou crédito de troca de R$ ' || to_char(troca_volta, 'FM999G990D00') || ' e não tem cliente: o crédito não pôde voltar]'; troca_volta := 0; end if;
  credito := credito + troca_volta;
  if credito > 0 and v.cliente_id is not null then
    perform interno.mover_credito(v.cliente_id, credito, 'estorno_cancelamento', doc, v.id, cid, null,
      case when troca_volta > 0 then 'Inclui crédito de troca usado na venda' end, p_usuario, null);
  end if;
  update public.titulos set situacao = 'cancelado', cancelado_em = public.agora() where venda_id = v.id and situacao = 'aberto';
  select coalesce(jsonb_agg(jsonb_build_object('forma', f.nome, 'tipo', p.tipo, 'valor', p.valor)), '[]') into estornos
  from public.venda_pagamentos p join public.formas_pagamento f on f.id = p.forma_id
  where p.venda_id = v.id and p.ativo and p.tipo in ('credito', 'debito', 'pix', 'vale', 'outro');
  insert into public.cancelamentos (venda_id, caixa_id, motivo, observacao, dinheiro_devolvido, credito_devolvido, estornos, usuario_id, autorizador_id)
  values (v.id, cid, p_motivo, nota, greatest(dinheiro, 0), credito, estornos, p_usuario, p_autorizador)
  returning id into cancel_id;
  update public.vendas set situacao = 'cancelada', cancelada_em = public.agora(), cancelada_por = p_usuario where id = v.id;
  if v.cliente_id is not null then perform interno.recalcular_etiquetas(v.cliente_id); end if;
  return jsonb_build_object('venda_id', v.id, 'cancelamento_id', cancel_id, 'caixa_id', cid, 'dinheiro_a_devolver', greatest(dinheiro, 0),
                            'credito_devolvido', credito, 'estornos', estornos);
end
$$;

do $$ begin perform interno.aplicar_grants(); end $$;
