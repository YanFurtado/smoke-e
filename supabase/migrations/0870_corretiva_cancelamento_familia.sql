-- 0870 · Corretiva: cancelamento fiscal com devolução ou troca, família do DAV importado e consulta que traz a nota cancelada.
--  * interno.venda_familia: a venda, o DAV de onde ela veio e todas as cópias NFC-e dele (a mesma compra).
--    interno.bloqueio_familia: o texto de bloqueio quando a família tem troca não desfeita ou devolução (null quando não tem).
--  * previa_cancelamento (e por isso cancelar_venda_finalizada) passa a olhar a família, não só a própria venda.
--  * fiscal_preparar_evento recusa o cancelamento da nota quando a família tem devolução ou troca não desfeita
--    (venda_com_devolucao_ou_troca): cancelar devolveria em dobro (R$ 100 em dinheiro com devolução de R$ 40 devolviam 40 + 100).
--  * interno.cancelar_venda_estornar (cancelamento que já aconteceu na SEFAZ e não se pode recusar) devolve só o líquido: desconta o que
--    já voltou por devolução (dinheiro e crédito do cliente) e por troca.
--  * nfce_atualizar: autorizada → cancelada (a consulta devolveu a nota cancelada) fecha o evento pendente e estorna a venda, com o usuário
--    e o autorizador do evento; sem evento, o usuário que vendeu, com a anotação. Não repete se a nota já estava cancelada.

create or replace function interno.venda_familia(p_venda uuid)
returns uuid[]
language sql stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(x.id), array[p_venda])
  from public.vendas x
  where x.id = coalesce((select v.origem_dav_id from public.vendas v where v.id = p_venda), p_venda)
     or x.origem_dav_id = coalesce((select v.origem_dav_id from public.vendas v where v.id = p_venda), p_venda)
$$;

create or replace function interno.bloqueio_familia(p_venda uuid)
returns text
language sql stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.trocas t where t.venda_origem_id = any (interno.venda_familia(p_venda)) and t.situacao <> 'desfeita')
      then 'Venda que já teve troca não pode ser cancelada (a troca precisa estar desfeita)'
    when exists (select 1 from public.devolucoes d where d.venda_id = any (interno.venda_familia(p_venda)))
      or exists (select 1 from public.vendas x where x.id = any (interno.venda_familia(p_venda)) and x.devolvido_valor > 0)
      then 'Venda que já teve devolução não pode ser cancelada'
  end
$$;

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
  familia uuid[];
  ja_dinheiro numeric;
  ja_credito numeric;
  ja_troca numeric;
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

  familia := interno.venda_familia(v.id);
  teve_devolucao := exists (select 1 from public.vendas x where x.id = any (familia) and x.devolvido_valor > 0) or exists (select 1 from public.devolucoes d where d.venda_id = any (familia));
  teve_baixa := exists (select 1 from public.titulos t where t.venda_id = v.id and t.principal_aberto < t.valor and t.situacao <> 'cancelado');
  teve_troca := exists (select 1 from public.trocas t where t.venda_origem_id = any (familia) and t.situacao <> 'desfeita');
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
  -- o que já voltou ao cliente por devolução ou troca não volta de novo (R$ 100 em dinheiro com devolução de R$ 40 devolvem 60, não 140)
  select coalesce(sum(d.reembolsado) filter (where d.forma_reembolso = 'dinheiro'
                    or (d.forma_reembolso = 'forma' and d.forma_id in (select f.id from public.formas_pagamento f where f.tipo = 'dinheiro'))), 0),
         coalesce(sum(d.reembolsado) filter (where d.forma_reembolso = 'credito_cliente'), 0)
    into ja_dinheiro, ja_credito
  from public.devolucoes d where d.venda_id = any (familia);
  select coalesce(sum(t.valor_credito), 0) into ja_troca from public.trocas t where t.venda_origem_id = any (familia) and t.situacao <> 'desfeita';
  dinheiro := greatest(dinheiro - ja_dinheiro - ja_troca, 0);
  credito := greatest(credito - ja_credito, 0);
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
    when interno.bloqueio_familia(v.id) is not null then interno.bloqueio_familia(v.id)
    when troca_volta > 0 and v.cliente_id is null then 'Esta venda usou crédito de troca e não tem cliente: identifique o cliente para devolver o crédito'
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
comment on function public.previa_cancelamento(uuid) is 'area=vendas; telas=D17; situacao=pronta; retorno=PreviaCancelamento; Produtos que voltam à frente, dinheiro a devolver, crédito que volta, estornos e bloqueios (devolução, parcela paga, importado). NFC-e com nota autorizada (ou em contingência) não cancela por aqui: "Cancele a NFC-e primeiro" (N06); o cancelamento da nota cancela a venda. Devolução e troca não desfeita bloqueiam olhando a família (o DAV importado e as cópias NFC-e dele), não só a própria venda.';

create or replace function public.fiscal_preparar_evento(p_nfce_id uuid, p_tipo text, p_justificativa text default null, p_token uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  n public.nfce;
  l public.lojas;
  f public.fiscal_config;
  evento uuid;
  aut uuid;
  prazo_base timestamptz;
begin
  select * into n from public.nfce where id = p_nfce_id for update;
  if not found then perform interno.erro('nfce_inexistente', 'NFC-e não encontrada'); end if;
  perform interno.exigir_loja(u.id, n.loja_id);
  select * into l from public.lojas where id = n.loja_id;
  select * into f from public.fiscal_config where loja_id = n.loja_id;
  if n.chave is null then perform interno.erro('nfce_sem_chave', 'NFC-e ainda sem chave de acesso'); end if;
  prazo_base := case when f.cancelamento_prazo_base = 'autorizacao' then coalesce(n.dh_recbto, n.dh_emi) else n.dh_emi end;

  if p_tipo in ('cancelamento', 'cancelamento_substituicao') then
    if n.situacao <> 'autorizada' then perform interno.erro('nfce_situacao', 'Só NFC-e autorizada pode ser cancelada'); end if;
    -- cancelar a nota devolveria em dobro o que já voltou ao cliente por devolução ou troca (da venda, do DAV de onde veio ou das cópias dele)
    if interno.bloqueio_familia(n.venda_id) is not null then
      perform interno.erro('venda_com_devolucao_ou_troca', 'A venda (ou o DAV ligado a ela) já teve devolução ou troca: cancelar a NFC-e devolveria em dobro. ' ||
        case when exists (select 1 from public.trocas t where t.venda_origem_id = any (interno.venda_familia(n.venda_id)) and t.situacao <> 'desfeita')
             then 'Desfaça a troca antes.' else 'Trate a devolução antes.' end);
    end if;
    if length(trim(coalesce(p_justificativa, ''))) < 15 then
      perform interno.erro('justificativa_curta', 'Justificativa com 15 caracteres ou mais');
    end if;
    -- Prazo da UF pela hora do servidor (N06 mostra o prazo restante). Conta da emissão ou da autorização (fiscal_config.cancelamento_prazo_base).
    if public.agora() > prazo_base + make_interval(mins => f.cancelamento_prazo_min) then
      perform interno.erro('prazo_cancelamento', 'Prazo de cancelamento da SEFAZ-' || l.uf || ' encerrado (' || f.cancelamento_prazo_min || ' min)');
    end if;
    aut := interno.autorizacao('fiscal.cancelar_nfce', p_token, 'nfce', n.id, jsonb_build_object('justificativa', p_justificativa), n.loja_id, p_justificativa);
    insert into public.eventos_fiscais (nfce_id, loja_id, tipo, justificativa, usuario_id, autorizador_id)
    values (n.id, n.loja_id, p_tipo, trim(p_justificativa), u.id, interno.autorizador_de(aut))
    returning id into evento;
  elsif p_tipo <> 'consulta' then
    perform interno.erro('tipo_invalido', 'Tipo de evento inválido');
  end if;

  return jsonb_build_object('evento_id', evento, 'nfce_id', n.id, 'loja_id', l.id, 'loja_codigo', l.codigo,
    'ambiente', n.ambiente, 'emitente', jsonb_build_object('cnpj', l.cnpj, 'razao', l.razao_social, 'uf', l.uf),
    'chave', n.chave, 'protocolo', n.protocolo,
    -- o operador lê o prazo sem precisar de fiscal.configurar (N06 mostra o que resta)
    'cancelamento_prazo_min', f.cancelamento_prazo_min, 'cancelamento_prazo_base', f.cancelamento_prazo_base,
    'cancelavel_ate', case when prazo_base is not null then prazo_base + make_interval(mins => f.cancelamento_prazo_min) end,
    'agora', public.agora());
end
$$;

comment on function public.fiscal_preparar_evento(uuid, text, text, uuid) is 'area=fiscal; telas=N04,N06; situacao=pronta; Consulta ou cancelamento (110111/110112): justificativa 15+, prazo da UF pela hora do servidor, token de fiscal.cancelar_nfce. Devolve o pacote para o serviço. A consulta e o cancelamento devolvem cancelamento_prazo_min, cancelamento_prazo_base (emissao ou autorizacao, parametrizável), cancelavel_ate e agora, para o operador ver o prazo sem fiscal.configurar.';
comment on function public.fiscal_preparar_evento(uuid, text, text, uuid) is 'area=fiscal; telas=N04,N06; situacao=pronta; Consulta ou cancelamento (110111/110112): justificativa 15+, prazo da UF pela hora do servidor, token de fiscal.cancelar_nfce. Devolve o pacote para o serviço. A consulta e o cancelamento devolvem cancelamento_prazo_min, cancelamento_prazo_base (emissao ou autorizacao, parametrizável), cancelavel_ate e agora, para o operador ver o prazo sem fiscal.configurar. Não cancela quando a venda (ou o DAV e as cópias NFC-e dela) tem devolução ou troca não desfeita: venda_com_devolucao_ou_troca.';

create or replace function public.nfce_atualizar(
  p_nfce_id uuid, p_situacao text, p_chave text default null, p_protocolo text default null, p_cstat text default null,
  p_xmotivo text default null, p_tp_emis smallint default null, p_xml_path text default null, p_danfe_path text default null,
  p_tributos_aprox numeric default null, p_dh_emi timestamptz default null, p_dh_recbto timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  n public.nfce;
  e public.eventos_fiscais;
  quem uuid;
  autorizou uuid;
  texto text;
begin
  select * into n from public.nfce where id = p_nfce_id for update;
  if not found then perform interno.erro('nfce_inexistente', 'NFC-e não encontrada'); end if;
  -- nota que já chegou a um estado final não volta para trás: resposta atrasada ou repetida não desfaz a autorização
  if (n.situacao = 'autorizada' and p_situacao not in ('autorizada', 'cancelada'))
     or (n.situacao in ('cancelada', 'inutilizada', 'denegada') and p_situacao <> n.situacao) then
    return;
  end if;
  update public.nfce set situacao = p_situacao, chave = coalesce(p_chave, chave), protocolo = coalesce(p_protocolo, protocolo),
    cstat = p_cstat, xmotivo = p_xmotivo, tp_emis = coalesce(p_tp_emis, tp_emis),
    -- as horas da nota autorizada vêm do XML; fora disso a hora da emissão (gravada em fiscal_preparar_emissao) fica como está
    dh_emi = case when p_situacao in ('autorizada', 'contingencia') then coalesce(p_dh_emi, dh_emi, public.agora()) else dh_emi end,
    dh_recbto = case when p_situacao = 'autorizada' then coalesce(p_dh_recbto, dh_recbto) else dh_recbto end,
    dh_cont = case when p_tp_emis = 9 then coalesce(dh_cont, public.agora()) else dh_cont end,
    xml_path = coalesce(p_xml_path, xml_path), danfe_path = coalesce(p_danfe_path, danfe_path), tributos_aprox = coalesce(p_tributos_aprox, tributos_aprox),
    transmitindo_desde = null
  where id = p_nfce_id;
  -- a consulta à SEFAZ trouxe a nota cancelada (cancelamento pedido por aqui ou feito por fora): fecha o evento pendente e estorna a venda,
  -- com o usuário e o autorizador do evento (sem evento, o usuário que vendeu, anotado)
  if p_situacao = 'cancelada' and n.situacao in ('autorizada', 'contingencia') then
    select * into e from public.eventos_fiscais where nfce_id = n.id and tipo in ('cancelamento', 'cancelamento_substituicao') and situacao = 'pendente'
    order by criado_em desc limit 1 for update;
    if found then
      update public.eventos_fiscais set situacao = 'registrado', cstat = coalesce(p_cstat, cstat), xmotivo = coalesce(p_xmotivo, xmotivo),
        protocolo = coalesce(p_protocolo, protocolo) where id = e.id;
      quem := e.usuario_id; autorizou := e.autorizador_id; texto := coalesce(e.justificativa, '');
    else
      select coalesce(v.finalizada_por, v.usuario_id) into quem from public.vendas v where v.id = n.venda_id;
      autorizou := null; texto := 'cancelada na SEFAZ sem pedido pelo sistema (conferir quem cancelou)';
    end if;
    perform interno.cancelar_venda_estornar(n.venda_id, quem, autorizou, 'outro',
      'Cancelamento da NFC-e ' || n.serie || '/' || n.numero || ' (protocolo ' || coalesce(p_protocolo, n.protocolo, '?') || ', pela consulta): ' || texto);
  end if;
  -- P15: autorizada (ou emitida em contingência) finaliza a venda; rejeitada e denegada deixam a venda aguardando, com o mesmo número.
  if p_situacao in ('autorizada', 'contingencia') then
    update public.vendas set situacao = 'finalizada' where id = n.venda_id and situacao = 'aguardando_autorizacao';
  end if;
end
$$;
comment on function public.nfce_atualizar(uuid, text, text, text, text, text, smallint, text, text, numeric, timestamptz, timestamptz) is 'area=fiscal; telas=servico-fiscal; situacao=pronta; Só service_role: grava o retorno da SEFAZ. Autorizada ou contingência finaliza a venda (P15); rejeitada deixa aguardando com o mesmo número. Nota autorizada, cancelada, inutilizada ou denegada não é rebaixada por resposta atrasada. cstat e xmotivo valem como vieram (sem coalesce). p_dh_emi e p_dh_recbto são as horas do XML autorizado. Limpa transmitindo_desde.';
comment on function public.nfce_atualizar(uuid, text, text, text, text, text, smallint, text, text, numeric, timestamptz, timestamptz) is 'area=fiscal; telas=servico-fiscal; situacao=pronta; Só service_role: grava o retorno da SEFAZ. Autorizada ou contingência finaliza a venda (P15); rejeitada deixa aguardando com o mesmo número. Nota autorizada, cancelada, inutilizada ou denegada não é rebaixada por resposta atrasada. cstat e xmotivo valem como vieram (sem coalesce). p_dh_emi e p_dh_recbto são as horas do XML autorizado. Limpa transmitindo_desde. Nota que passa de autorizada para cancelada (consulta à SEFAZ) fecha o evento de cancelamento pendente e estorna a venda com o usuário e o autorizador do evento.';

do $$ begin perform interno.aplicar_grants(); end $$;
