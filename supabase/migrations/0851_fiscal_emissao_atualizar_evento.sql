-- 0851 · Fiscal: transmissão sem concorrência, hora do XML autorizado, nota autorizada nunca rebaixada e prazo de cancelamento legível.
--  * fiscal_preparar_emissao marca nfce.transmitindo_desde e recusa (nfce_transmitindo) a segunda emissão enquanto a primeira não responde
--    (expira em fiscal_config.transmissao_expira_seg, 120 s por padrão).
--  * nfce_atualizar ganha p_dh_emi e p_dh_recbto (do XML autorizado, gravados quando a situação é autorizada ou contingência);
--    não usa mais coalesce no cstat e no xmotivo (o retorno novo vale, mesmo vazio); não rebaixa nota autorizada, cancelada, inutilizada
--    ou denegada (uma resposta atrasada de "pendente" ou "rejeitada" é ignorada); limpa transmitindo_desde. A assinatura muda: a antiga sai.
--  * fiscal_preparar_evento devolve cancelamento_prazo_min, cancelamento_prazo_base, cancelavel_ate e agora (consulta incluída), para o
--    operador ler o prazo sem fiscal.configurar; o prazo conta da emissão ou da autorização conforme fiscal_config.cancelamento_prazo_base
--    (o contador ainda vai confirmar qual vale: parametrizável).
--  * salvar_config_fiscal aceita cancelamento_prazo_base e transmissao_expira_seg.

drop function if exists public.nfce_atualizar(uuid, text, text, text, text, text, smallint, text, text, numeric);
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
  -- P15: autorizada (ou emitida em contingência) finaliza a venda; rejeitada e denegada deixam a venda aguardando, com o mesmo número.
  if p_situacao in ('autorizada', 'contingencia') then
    update public.vendas set situacao = 'finalizada' where id = n.venda_id and situacao = 'aguardando_autorizacao';
  end if;
end
$$;
comment on function public.nfce_atualizar(uuid, text, text, text, text, text, smallint, text, text, numeric, timestamptz, timestamptz) is 'area=fiscal; telas=servico-fiscal; situacao=pronta; Só service_role: grava o retorno da SEFAZ. Autorizada ou contingência finaliza a venda (P15); rejeitada deixa aguardando com o mesmo número. Nota autorizada, cancelada, inutilizada ou denegada não é rebaixada por resposta atrasada. cstat e xmotivo valem como vieram (sem coalesce). p_dh_emi e p_dh_recbto são as horas do XML autorizado. Limpa transmitindo_desde.';

create or replace function public.fiscal_preparar_emissao(p_nfce_id uuid, p_contingencia jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  n public.nfce;
  v public.vendas;
  l public.lojas;
  f public.fiscal_config;
  agora_ timestamptz := public.agora();
  dia date := (public.agora() at time zone 'America/Recife')::date;
  regra jsonb;
  itens jsonb;
  pags jsonb;
  dh text;
  tp smallint := case when p_contingencia is null then 1 else 9 end;
begin
  select * into n from public.nfce where id = p_nfce_id for update;
  if not found then perform interno.erro('nfce_inexistente', 'NFC-e não encontrada'); end if;
  perform interno.exigir_loja(u.id, n.loja_id);
  perform interno.exigir_permissao(u.id, 'nfce.vender');
  if n.situacao not in ('pendente', 'rejeitada') then
    perform interno.erro('nfce_situacao', 'NFC-e ' || n.situacao || ': não há o que emitir');
  end if;
  if p_contingencia is not null and length(coalesce(p_contingencia ->> 'motivo', '')) < 15 then
    perform interno.erro('contingencia_motivo', 'Motivo da contingência com 15 caracteres ou mais');
  end if;
  select * into v from public.vendas where id = n.venda_id;
  select * into l from public.lojas where id = n.loja_id;
  select * into f from public.fiscal_config where loja_id = n.loja_id;
  -- emissão concorrente: se outra já está transmitindo e ainda não expirou, esta espera (a SEFAZ pode estar autorizando a primeira)
  if n.transmitindo_desde is not null and agora_ < n.transmitindo_desde + make_interval(secs => f.transmissao_expira_seg) then
    perform interno.erro('nfce_transmitindo', 'Esta NFC-e já está sendo transmitida. Aguarde a resposta ou consulte a nota na SEFAZ');
  end if;
  if l.cnpj is null or l.ie is null or l.razao_social is null then
    perform interno.erro('loja_sem_dados_fiscais', 'Razão social, CNPJ e IE da loja não cadastrados (HOST › Empresa)');
  end if;

  regra := interno.ibscbs_regra(n.loja_id, dia, f.ambiente);
  dh := to_char(agora_ at time zone 'America/Recife', 'YYYY-MM-DD"T"HH24:MI:SS') || '-03:00';

  -- Itens ativos com desconto (F8) e acréscimo da venda rateados pelo valor; a sobra de centavo vai no maior item.
  with base as (
    select vi.*, p.ncm, p.cest, p.cfop, p.origem, p.csosn, p.cst_ibscbs, p.cclass_trib, p.codigo_barras,
           p.st_bc_ret_unit, p.st_p_consumidor, p.st_icms_ret_unit,
           row_number() over (order by vi.criado_em, vi.id) as n_item,
           row_number() over (order by vi.total desc, vi.criado_em) as ordem_valor,
           sum(vi.total) over () as soma
    from public.venda_itens vi join public.produtos p on p.id = vi.produto_id
    where vi.venda_id = v.id and not vi.cancelado
  ), rateio as (
    select b.*,
      round(v.desconto_valor * b.total / nullif(b.soma, 0), 2) as desc_bruto,
      round(v.acrescimo_valor * b.total / nullif(b.soma, 0), 2) as acr_bruto
    from base b
  ), ajustado as (
    select r.*,
      r.desc_bruto + case when r.ordem_valor = 1 then v.desconto_valor - sum(r.desc_bruto) over () else 0 end as desconto,
      r.acr_bruto + case when r.ordem_valor = 1 then v.acrescimo_valor - sum(r.acr_bruto) over () else 0 end as outros
    from rateio r
  )
  select jsonb_agg(jsonb_build_object(
      'venda_item_id', a.id,
      'codigo', lpad(a.codigo::text, 6, '0'),
      'ean', a.codigo_barras,
      'descricao', a.descricao,
      'ncm', a.ncm, 'cest', a.cest, 'cfop', a.cfop,
      'unidade', a.unidade,
      'quantidade', a.quantidade::text,
      'valor_unitario', a.preco_unitario::text,
      'desconto', a.desconto::text,
      'outros', a.outros::text,
      'icms', jsonb_build_object('origem', a.origem, 'csosn', a.csosn,
        'st_retido', case when a.csosn = '500' and a.st_bc_ret_unit is not null and a.st_icms_ret_unit is not null then
          jsonb_build_object('vBCSTRet', round(a.st_bc_ret_unit * a.quantidade, 2)::text,
                             'pST', a.st_p_consumidor::text,
                             'vICMSSTRet', round(a.st_icms_ret_unit * a.quantidade, 2)::text) end),
      'pis_cofins', jsonb_build_object('cst', '49'),
      'ibscbs', jsonb_build_object('cst', coalesce(a.cst_ibscbs, '000'), 'cclasstrib', coalesce(a.cclass_trib, '000001'),
        'conferir', interno.ibscbs_item(a.total - a.desconto + a.outros, regra)),
      'ibpt', null   -- FS-05: tabela IBPT por NCM (pedido separado quando o contador mandar a tabela)
    ) order by a.n_item)
  into itens from ajustado a;
  if itens is null then perform interno.erro('nfce_sem_itens', 'Venda sem itens para a nota'); end if;

  -- Tributos por item, com a versão da regra (reemissão P15 apaga e grava de novo).
  delete from public.nfce_itens_tributos where nfce_id = n.id;
  insert into public.nfce_itens_tributos (nfce_id, n_item, venda_item_id, base, cst, cclass_trib, modo,
    v_ibs_uf, v_ibs_mun, v_ibs, v_cbs, v_ibs_sn, v_cbs_sn, p_ibs_uf, p_ibs_mun, p_cbs, p_ibs_sn, p_cbs_sn, rtc_versao)
  select n.id, ord::smallint, (i ->> 'venda_item_id')::uuid,
    ((i ->> 'quantidade')::numeric * (i ->> 'valor_unitario')::numeric) - (i ->> 'desconto')::numeric + (i ->> 'outros')::numeric,
    i -> 'ibscbs' ->> 'cst', i -> 'ibscbs' ->> 'cclasstrib', regra ->> 'modo',
    (i -> 'ibscbs' -> 'conferir' ->> 'vIBSUF')::numeric, (i -> 'ibscbs' -> 'conferir' ->> 'vIBSMun')::numeric,
    (i -> 'ibscbs' -> 'conferir' ->> 'vIBS')::numeric, (i -> 'ibscbs' -> 'conferir' ->> 'vCBS')::numeric,
    (i -> 'ibscbs' -> 'conferir' ->> 'vIBSSN')::numeric, (i -> 'ibscbs' -> 'conferir' ->> 'vCBSSN')::numeric,
    (regra -> 'aliquotas' ->> 'ibs_uf')::numeric, (regra -> 'aliquotas' ->> 'ibs_mun')::numeric, (regra -> 'aliquotas' ->> 'cbs')::numeric,
    (regra -> 'simples' ->> 'p_ibs')::numeric, (regra -> 'simples' ->> 'p_cbs')::numeric, regra ->> 'versao_tabelas'
  from jsonb_array_elements(itens) with ordinality as e(i, ord);

  -- Um detPag por forma ativa (FS-03). Crédito de troca (P11) é forma de pagamento também.
  select jsonb_agg(jsonb_build_object(
      'tpag', case fp.tipo when 'dinheiro' then '01' when 'credito' then '03' when 'debito' then '04' when 'pix' then '17'
                           when 'credito_cliente' then '05' when 'prazo' then '05' when 'vale' then '12' else '99' end,
      'valor', vp.valor::text,
      'descricao', fp.nome,
      'cartao', case when fp.tipo in ('credito', 'debito', 'pix') then
        jsonb_build_object('tp_integra', 2, 'autorizacao', vp.nsu) end
    ) order by vp.criado_em)
  into pags
  from public.venda_pagamentos vp join public.formas_pagamento fp on fp.id = vp.forma_id
  where vp.venda_id = v.id and vp.ativo;

  update public.nfce set
    tp_emis = tp, ambiente = f.ambiente, dh_emi = agora_,
    dh_cont = case when tp = 9 then agora_ else null end,
    motivo_contingencia = p_contingencia ->> 'motivo',
    ibscbs_modo = regra ->> 'modo', rtc_versao = regra ->> 'versao_tabelas',
    tentativas = tentativas + 1, transmitindo_desde = agora_
  where id = n.id;

  return jsonb_build_object(
    'nfce_id', n.id, 'loja_id', l.id, 'loja_codigo', l.codigo, 'serie', n.serie, 'numero', n.numero,
    'payload', jsonb_build_object(
      'ambiente', f.ambiente,
      'loja', l.codigo,
      'emitente', jsonb_build_object('cnpj', l.cnpj, 'razao', l.razao_social, 'fantasia', l.nome_fantasia, 'ie', l.ie,
        'crt', f.crt, 'uf', l.uf, 'endereco', jsonb_build_object('logradouro', l.endereco, 'numero', l.numero,
        'bairro', l.bairro, 'codigo_municipio', l.codigo_ibge, 'municipio', l.cidade, 'cep', l.cep, 'fone', l.telefone)),
      'nota', jsonb_build_object('serie', n.serie, 'numero', n.numero, 'dh_emi', dh, 'natureza', 'VENDA AO CONSUMIDOR',
        'contingencia', case when tp = 9 then jsonb_build_object('desde', dh, 'motivo', p_contingencia ->> 'motivo') end,
        'informacoes_complementares', 'Venda ' || coalesce(v.numero::text, '') || ' - ' || coalesce((select t.nome from public.terminais t where t.id = n.terminal_id), '')),
      'consumidor', case when v.cpf_na_nota is not null then jsonb_build_object('cpf_cnpj', v.cpf_na_nota) end,
      'ibscbs', regra,
      'icms_exigir_st_retido', f.exigir_st_retido,
      'ibpt_fonte', l.tabela_ibpt,
      'itens', itens,
      'pagamentos', coalesce(pags, '[]'::jsonb),
      'troco', v.troco::text));
end
$$;

comment on function public.fiscal_preparar_emissao(uuid, jsonb) is 'area=fiscal; telas=N01,N02,N05,N07; situacao=pronta; retorno=PreparoEmissao; Payload da NFC-e para o nfe-service (sem segredos), com IBS/CBS por item e hora do servidor. Marca transmitindo_desde e recusa (nfce_transmitindo) uma segunda emissão enquanto a primeira não responde, até fiscal_config.transmissao_expira_seg.';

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

create or replace function public.salvar_config_fiscal(p_loja_id uuid, p_dados jsonb, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  f public.fiscal_config;
  amb smallint;
  liberar boolean := coalesce((p_dados ->> 'liberar_producao')::boolean, false);
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  if p_dados ? 'csc' or p_dados ? 'certificado_senha' then
    perform interno.erro('segredo_nao_aqui', 'CSC e certificado vão pela tela de segredos (cifrados no serviço fiscal), não por aqui');
  end if;
  perform interno.autorizacao('fiscal.configurar', p_token, 'fiscal_config', null, p_dados, p_loja_id);
  select * into f from public.fiscal_config where loja_id = p_loja_id for update;
  amb := coalesce((p_dados ->> 'ambiente')::smallint, f.ambiente);
  if liberar and not exists (select 1 from public.perfis pf where pf.id = u.perfil_id and pf.eh_administrador) and not u.principal then
    perform interno.erro('senha_administrador', 'Liberar produção pede o administrador', 'fiscal.configurar');
  end if;
  if amb = 1 and f.producao_liberada_em is null and not liberar then
    perform interno.erro('producao_nao_liberada', 'Produção só depois de o administrador liberar (roteiro fiscal aprovado pelo contador)');
  end if;
  begin
    update public.fiscal_config set
      ambiente = amb,
      csc_id = case when p_dados ? 'csc_id' then nullif(p_dados ->> 'csc_id', '') else csc_id end,
      ibscbs_opcao = coalesce(p_dados ->> 'ibscbs_opcao', ibscbs_opcao),
      crt = coalesce((p_dados ->> 'crt')::smallint, crt),
      cativsn = coalesce(p_dados ->> 'cativsn', cativsn),
      ibscbs_informar_desde = coalesce((p_dados ->> 'ibscbs_informar_desde')::date, ibscbs_informar_desde),
      ibscbs_teste_homologacao = coalesce((p_dados ->> 'ibscbs_teste_homologacao')::boolean, ibscbs_teste_homologacao),
      simples_com_gibscbs = coalesce((p_dados ->> 'simples_com_gibscbs')::boolean, simples_com_gibscbs),
      exigir_st_retido = coalesce((p_dados ->> 'exigir_st_retido')::boolean, exigir_st_retido),
      cancelamento_prazo_min = coalesce((p_dados ->> 'cancelamento_prazo_min')::smallint, cancelamento_prazo_min),
      cancelamento_prazo_base = coalesce(p_dados ->> 'cancelamento_prazo_base', cancelamento_prazo_base),
      transmissao_expira_seg = coalesce((p_dados ->> 'transmissao_expira_seg')::smallint, transmissao_expira_seg),
      producao_liberada_em = case when liberar then public.agora() else producao_liberada_em end,
      producao_liberada_por = case when liberar then u.id else producao_liberada_por end,
      atualizado_por = u.id
    where loja_id = p_loja_id;
  exception when check_violation then
    perform interno.erro('valor_invalido', 'Valor fiscal fora do permitido');
  end;
end
$$;

comment on function public.salvar_config_fiscal(uuid, jsonb, uuid) is 'area=fiscal; telas=H25; situacao=pronta; Ambiente (produção só depois de liberar_producao pelo administrador), id do CSC, opção IBS/CBS, CRT, cAtivSN, datas e chaves do IBS/CBS, ST retido, prazo de cancelamento. CSC e certificado não passam por aqui (fiscal_gravar_segredos, cifrado v1:). Também cancelamento_prazo_base (emissao ou autorizacao) e transmissao_expira_seg (30 a 900).';

do $$ begin perform interno.aplicar_grants(); end $$;
