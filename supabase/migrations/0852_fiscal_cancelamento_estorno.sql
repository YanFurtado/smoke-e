-- 0852 · Fiscal: cancelamento da NFC-e cancela a venda, D17 não cancela venda com nota autorizada, denegada tem saída, abandono e inutilização mais firmes.
--  * interno.cancelar_venda_estornar: núcleo do cancelamento fiscal, sem senha e sem exigir caixa aberto (ver o comentário na função).
--  * fiscal_registrar_evento: cancelamento registrado cancela a venda ligada, na mesma transação, com o usuário e o autorizador do evento.
--  * previa_cancelamento (e por isso cancelar_venda_finalizada, D17): venda NFC-e com nota autorizada é bloqueada, "Cancele a NFC-e primeiro".
--  * tratar_nfce_denegada: saída provisória para a nota denegada (aguarda o contador).
--  * abandonar_nfce_rejeitada: só rejeitada (nunca pendente), e não com cStat 204 ou 539 (duplicidade: a SEFAZ já tem a nota).
--  * fiscal_preparar_inutilizacao: recusa número cuja venda ainda está aguardando autorização.

-- Núcleo interno do cancelamento fiscal: cancela a venda ligada a uma NFC-e sem senha (a autorização já está no evento ou na tratativa)
-- e sem exigir caixa aberto no terminal. Quem chama diz o usuário e o autorizador.
--  * NFC-e de DAV importado: só a cópia NFC-e é cancelada e o DAV VOLTA A FINALIZADO (decisão: o DAV segue como venda comum, que pode ser
--    cancelada na D17 com a senha do supervisor; a cópia não mexeu em estoque, crédito nem títulos).
--  * Venda comum: produtos voltam à Frente (menos o que já foi devolvido), crédito do cliente volta, parcelas a prazo em aberto
--    cancelam e entra uma linha em cancelamentos (dinheiro e estornos a devolver ficam registrados, mesmo com o caixa fechado).
--  * Venda já cancelada: não faz nada (devolve ja_cancelada).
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
  if teve_devolucao then nota := nota || ' [a venda tinha devolução: voltou à Frente só o que não foi devolvido]'; end if;
  if teve_baixa then nota := nota || ' [a venda tinha parcela paga: conferir as baixas em Contas a receber]'; end if;

  for it in select i.produto_id,
                   sum(i.quantidade - coalesce((select sum(di.quantidade) from public.devolucao_itens di where di.venda_item_id = i.id), 0))::int as qtd
            from public.venda_itens i where i.venda_id = v.id and not i.cancelado group by i.produto_id loop
    if it.qtd > 0 then
      perform interno.mover_estoque(v.loja_id, it.produto_id, 'frente', it.qtd, 'venda_cancelada', p_motivo, nota, 'vendas', v.id, doc, cid, p_usuario);
    end if;
  end loop;

  select coalesce(sum(p.valor) filter (where p.tipo = 'credito_cliente'), 0), coalesce(sum(p.valor) filter (where p.tipo = 'dinheiro'), 0) - v.troco
    into credito, dinheiro
  from public.venda_pagamentos p where p.venda_id = v.id and p.ativo;
  if credito > 0 and v.cliente_id is not null then
    perform interno.mover_credito(v.cliente_id, credito, 'estorno_cancelamento', doc, v.id, cid, null, null, p_usuario, null);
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

create or replace function public.fiscal_registrar_evento(p_evento_id uuid, p_retorno jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.eventos_fiscais;
  n public.nfce;
  ok boolean := coalesce((p_retorno ->> 'ok')::boolean, false);
begin
  select * into e from public.eventos_fiscais where id = p_evento_id for update;
  if not found then perform interno.erro('evento_inexistente', 'Evento fiscal não encontrado'); end if;
  if e.situacao = 'registrado' then return; end if;   -- o serviço repetiu a resposta: já está feito
  update public.eventos_fiscais set
    situacao = case when ok then 'registrado' else 'rejeitado' end,
    cstat = p_retorno ->> 'cstat', xmotivo = p_retorno ->> 'xmotivo', protocolo = p_retorno ->> 'protocolo',
    xml_path = p_retorno ->> 'xml_path'
  where id = p_evento_id;
  if ok and e.tipo in ('cancelamento', 'cancelamento_substituicao') then
    select * into n from public.nfce where id = e.nfce_id for update;
    update public.nfce set situacao = 'cancelada', transmitindo_desde = null where id = e.nfce_id;
    -- a venda ligada segue a nota, na mesma transação: estoque volta à Frente, crédito volta, parcelas a prazo cancelam e entra em cancelamentos.
    -- Quem cancelou é o usuário do evento (a função roda como service_role, sem sessão) e o autorizador também vem do evento.
    perform interno.cancelar_venda_estornar(n.venda_id, e.usuario_id, e.autorizador_id, 'outro',
      'Cancelamento da NFC-e ' || n.serie || '/' || n.numero || ' (protocolo ' || coalesce(p_retorno ->> 'protocolo', '?') || '): ' || coalesce(e.justificativa, ''));
  end if;
end
$$;
comment on function public.fiscal_registrar_evento(uuid, jsonb) is 'area=fiscal; telas=servico-fiscal; situacao=pronta; Só service_role: retorno do evento; cancelamento registrado marca a NFC-e cancelada. Cancelamento registrado marca a NFC-e cancelada e cancela a venda ligada na mesma transação (estoque volta à Frente, crédito volta, parcelas a prazo cancelam, registro em cancelamentos; sem caixa aberto também), com o usuário e o autorizador do evento. Repetir a resposta não faz de novo.';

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
begin
  select * into v from public.vendas where id = p_venda_id;
  if not found then perform interno.erro('venda_inexistente', 'Venda não encontrada'); end if;
  perform interno.exigir_loja(u.id, v.loja_id);
  bloqueio := case
    when v.situacao = 'importada' then 'DAV importado: cancele a NFC-e'
    when v.situacao <> 'finalizada' then 'Esta venda não está finalizada'
    when exists (select 1 from public.nfce n where n.venda_id = v.id and n.situacao in ('autorizada', 'contingencia')) then 'Cancele a NFC-e primeiro'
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
    'credito_volta', coalesce((select sum(p.valor) from public.venda_pagamentos p where p.venda_id = v.id and p.ativo and p.tipo = 'credito_cliente'), 0),
    'prazo_cancelado', coalesce((select sum(t.principal_aberto) from public.titulos t where t.venda_id = v.id and t.situacao = 'aberto'), 0),
    'estornos', (select coalesce(jsonb_agg(jsonb_build_object('forma', f.nome, 'tipo', p.tipo, 'valor', p.valor)), '[]')
                 from public.venda_pagamentos p join public.formas_pagamento f on f.id = p.forma_id
                 where p.venda_id = v.id and p.ativo and p.tipo in ('credito', 'debito', 'pix', 'vale', 'outro')));
end
$$;
comment on function public.previa_cancelamento(uuid) is 'area=vendas; telas=D17; situacao=pronta; retorno=PreviaCancelamento; Produtos que voltam à frente, dinheiro a devolver, crédito que volta, estornos e bloqueios (devolução, parcela paga, importado). NFC-e com nota autorizada (ou em contingência) não cancela por aqui: "Cancele a NFC-e primeiro" (N06); o cancelamento da nota cancela a venda.';

-- NFC-e denegada (cStat 110, 301, 302, 303): a SEFAZ usou o número e não autorizou o uso. Nenhuma outra RPC tirava a venda de
-- aguardando_autorizacao (e o caixa não fecha com ela). SAÍDA PROVISÓRIA, AGUARDA O CONTADOR: o administrador cancela a venda
-- (estoque e crédito voltam como no cancelamento da nota), a denegação fica registrada em eventos_fiscais e o número NÃO é
-- inutilizado (continua da nota denegada, usado pela SEFAZ; fiscal_preparar_inutilizacao já recusa faixa com nota denegada).
create or replace function public.tratar_nfce_denegada(p_venda_id uuid, p_motivo text, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  n public.nfce;
  aut uuid;
  aut_user uuid;
begin
  select * into v from public.vendas where id = p_venda_id for update;
  if not found then perform interno.erro('venda_inexistente', 'Venda não encontrada'); end if;
  perform interno.exigir_loja(u.id, v.loja_id);
  select * into n from public.nfce where venda_id = v.id for update;
  if not found then perform interno.erro('nfce_inexistente', 'NFC-e não encontrada'); end if;
  if v.situacao <> 'aguardando_autorizacao' or n.situacao <> 'denegada' then
    perform interno.erro('nao_se_aplica', 'Só NFC-e denegada, com a venda aguardando autorização, pode ser tratada aqui');
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 5 then perform interno.erro('motivo_obrigatorio', 'Informe o motivo'); end if;
  aut := interno.autorizacao('fiscal.tratar_denegada', p_token, 'vendas', v.id, jsonb_build_object('cstat', n.cstat, 'numero', n.numero), v.loja_id, p_motivo);
  aut_user := interno.autorizador_de(aut);
  perform interno.cancelar_venda_estornar(v.id, u.id, aut_user, 'outro',
    'NFC-e ' || n.serie || '/' || n.numero || ' DENEGADA (cStat ' || coalesce(n.cstat, '?') || '): venda cancelada. PROVISÓRIO, aguarda o contador; o número fica usado pela SEFAZ, não inutilizar. ' || trim(p_motivo));
  insert into public.eventos_fiscais (nfce_id, loja_id, tipo, justificativa, cstat, xmotivo, protocolo, usuario_id, autorizador_id, situacao)
  values (n.id, n.loja_id, 'denegacao', 'PROVISÓRIO (aguarda contador): ' || trim(p_motivo), n.cstat, n.xmotivo, n.protocolo, u.id, aut_user, 'registrado');
end
$$;
comment on function public.tratar_nfce_denegada(uuid, text, uuid) is 'area=fiscal; telas=N07,N04; situacao=parcial; PROVISÓRIO (aguarda o contador): NFC-e denegada deixava a venda aguardando e o caixa sem fechar. Senha do administrador (fiscal.tratar_denegada): cancela a venda (estoque e crédito voltam), registra a denegação em eventos_fiscais e NÃO inutiliza o número (usado pela SEFAZ).';

create or replace function public.abandonar_nfce_rejeitada(p_venda_id uuid, p_motivo text, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  n public.nfce;
begin
  select * into v from public.vendas where id = p_venda_id for update;
  if not found or v.tipo <> 'nfce' or v.situacao <> 'aguardando_autorizacao' then
    perform interno.erro('nao_se_aplica', 'Só NFC-e aguardando autorização pode ser abandonada');
  end if;
  perform interno.exigir_loja(u.id, v.loja_id);
  select * into n from public.nfce where venda_id = v.id for update;
  if not found then
    perform interno.erro('nfce_inexistente', 'NFC-e não encontrada');
  end if;
  if n.situacao = 'pendente' then
    perform interno.erro('nfce_pendente', 'Consulte a nota na SEFAZ antes de abandonar');
  end if;
  if n.situacao = 'denegada' then
    perform interno.erro('nfce_denegada', 'NFC-e denegada: trate pela tela de NFC-e denegada (senha do administrador)');
  end if;
  if n.situacao = 'rejeitada' and n.cstat in ('204', '539') then
    -- 204/539 = duplicidade de NF-e: a SEFAZ já tem uma nota com esta numeração (pode estar autorizada); abandonar cancelaria uma venda com nota válida
    perform interno.erro('nfce_duplicidade', 'A SEFAZ já tem uma nota com esta numeração (cStat ' || n.cstat || '): consulte a nota na SEFAZ antes de abandonar');
  end if;
  if n.situacao <> 'rejeitada' then
    perform interno.erro('nfce_situacao', 'A NFC-e está ' || n.situacao || ': não dá para abandonar');
  end if;
  if nullif(trim(coalesce(p_motivo, '')), '') is null then perform interno.erro('motivo_obrigatorio', 'Informe o motivo'); end if;
  if v.origem_dav_id is not null then
    -- NFC-e de DAV importado: o DAV volta a finalizado sem nota; a cópia é cancelada (ela não mexeu em estoque nem crédito)
    perform interno.autorizacao('venda.cancelar_finalizada', p_token, 'vendas', v.id, jsonb_build_object('nfce_abandonada', n.numero), v.loja_id, p_motivo);
    update public.vendas set situacao = 'cancelada', cancelada_em = public.agora(), cancelada_por = u.id where id = v.id;
    update public.vendas set situacao = 'finalizada', nfce_importada_id = null where id = v.origem_dav_id;
  else
    update public.vendas set situacao = 'finalizada' where id = v.id;
    perform public.cancelar_venda_finalizada(v.id, 'outro', 'NFC-e rejeitada abandonada: ' || trim(p_motivo), p_token);
  end if;
  update public.nfce set situacao = 'rejeitada', xmotivo = coalesce(xmotivo, 'Abandonada: ' || trim(p_motivo)) where id = n.id;
end
$$;
comment on function public.abandonar_nfce_rejeitada(uuid, text, uuid) is 'area=fiscal; telas=N07; situacao=pronta; P15: desiste da NFC-e rejeitada (senha do supervisor): a venda é cancelada (estoque e crédito voltam; DAV importado volta a finalizado) e o número fica para inutilizar (fiscal_preparar_inutilizacao). Só vale com a nota rejeitada: pendente é recusada (nfce_pendente, "Consulte a nota na SEFAZ antes de abandonar"), porque a SEFAZ pode ter autorizado sem a resposta chegar. Recusa também rejeição por duplicidade (cStat 204 ou 539: nfce_duplicidade) e nota denegada (nfce_denegada).';

create or replace function public.fiscal_preparar_inutilizacao(
  p_loja_id uuid, p_serie smallint, p_numero_inicial bigint, p_numero_final bigint, p_justificativa text, p_token uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  l public.lojas;
  f public.fiscal_config;
  id_ uuid;
  aut uuid;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  if not exists (select 1 from public.terminais t where t.loja_id = p_loja_id and t.serie_nfce = p_serie) then
    perform interno.erro('serie_invalida', 'Série não pertence a um terminal da loja');
  end if;
  if p_numero_final < p_numero_inicial or p_numero_inicial < 1 then perform interno.erro('faixa_invalida', 'Faixa de numeração inválida'); end if;
  if p_numero_final > coalesce((select n.ultimo from public.numeracoes n where n.loja_id = p_loja_id and n.tipo = 'nfce' and n.serie = p_serie), 0) then
    perform interno.erro('faixa_futura', 'Só números já tirados podem ser inutilizados');
  end if;
  if exists (select 1 from public.nfce n where n.loja_id = p_loja_id and n.serie = p_serie
             and n.numero between p_numero_inicial and p_numero_final and n.situacao in ('autorizada', 'contingencia', 'pendente', 'cancelada', 'denegada')) then
    perform interno.erro('faixa_com_nota', 'A faixa tem NFC-e autorizada, em contingência ou pendente');
  end if;
  if exists (select 1 from public.nfce n join public.vendas v on v.id = n.venda_id
             where n.loja_id = p_loja_id and n.serie = p_serie and n.numero between p_numero_inicial and p_numero_final
               and v.situacao = 'aguardando_autorizacao') then
    perform interno.erro('faixa_aguardando', 'A faixa tem NFC-e ainda aguardando autorização: abandone a nota rejeitada primeiro');
  end if;
  aut := interno.autorizacao('fiscal.inutilizar', p_token, 'inutilizacoes', null,
    jsonb_build_object('serie', p_serie, 'de', p_numero_inicial, 'ate', p_numero_final), p_loja_id, p_justificativa);
  insert into public.inutilizacoes (loja_id, serie, numero_inicial, numero_final, justificativa, usuario_id, autorizador_id)
  values (p_loja_id, p_serie, p_numero_inicial, p_numero_final, trim(p_justificativa), u.id, interno.autorizador_de(aut))
  returning id into id_;
  select * into l from public.lojas where id = p_loja_id;
  select * into f from public.fiscal_config where loja_id = p_loja_id;
  return jsonb_build_object('inutilizacao_id', id_, 'loja_id', l.id, 'loja_codigo', l.codigo, 'ambiente', f.ambiente,
    'emitente', jsonb_build_object('cnpj', l.cnpj, 'razao', l.razao_social, 'uf', l.uf));
end
$$;
comment on function public.fiscal_preparar_inutilizacao(uuid, smallint, bigint, bigint, text, uuid) is 'area=fiscal; telas=N07,H25; situacao=pronta; Inutilização de faixa já tirada da série, sem nota autorizada, pendente ou em contingência; token de fiscal.inutilizar. Recusa número cuja venda ainda está aguardando autorização (faixa_aguardando).';

do $$ begin perform interno.aplicar_grants(); end $$;
