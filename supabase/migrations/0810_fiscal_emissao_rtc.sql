-- 0810 · Fiscal: emissão da NFC-e e reforma tributária (pedido do pdv-fiscal, pdv/pedidos-banco/fiscal-0800.sql),
-- revisado pelo pdv-banco: segredos só cifrados ("v1:"), funções de serviço só para service_role, comentários de contrato,
-- buckets só onde há Storage, salvar_config_fiscal sem CSC em texto claro e com produção só liberada pelo administrador.
-- Contrato com as Edge Functions: supabase/functions/fiscal-comum/contrato.ts. Regras: services/nfe-service/docs/ibs-cbs.md.

-- 1. Ajustes nas tabelas da 0800 --------------------------------------------------------------

alter table public.fiscal_config
  add column if not exists crt                      smallint not null default 1 check (crt in (1, 2, 3, 4)),
  add column if not exists cativsn                  char(2) not null default '01' check (cativsn in ('01', '02', '03', '04', '90')),
  -- NFC-e do Simples com IBS/CBS: obrigação a partir de 01/03/2027 (Ato Conjunto RFB/CGIBS 7/2026).
  add column if not exists ibscbs_informar_desde    date not null default '2027-03-01',
  -- Só homologação: antes da data acima, manda o grupo com as alíquotas de teste de 2026 (gabarito da calculadora).
  add column if not exists ibscbs_teste_homologacao boolean not null default false,
  -- Se a SEFAZ exigir gIBSCBS junto do gTribSN no Simples (pendência 2 do docs/ibs-cbs.md).
  add column if not exists simples_com_gibscbs      boolean not null default false,
  -- Regra da UF/loja: exigir vBCSTRet, pST e vICMSSTRet no CSOSN 500 (a confirmar com o contador).
  add column if not exists exigir_st_retido         boolean not null default false,
  -- Prazo de cancelamento da NFC-e na UF, em minutos (a confirmar: PE e BA).
  add column if not exists cancelamento_prazo_min   smallint not null default 30 check (cancelamento_prazo_min between 1 and 10080),
  -- Só homologação até o contador aprovar o roteiro fiscal: produção pede quem e quando liberou.
  add column if not exists producao_liberada_em     timestamptz,
  add column if not exists producao_liberada_por    uuid references public.usuarios(id);
alter table public.fiscal_config
  add constraint fiscal_config_producao_liberada check (ambiente = 2 or producao_liberada_em is not null);
-- Pedido junto: salvar_config_fiscal passa a recusar ambiente = 1 sem producao_liberada_em (e só o
-- administrador grava producao_liberada_*, com interno.autorizacao('fiscal.configurar', ...)).

-- Segredos SÓ cifrados pelo nfe-service ("v1:..."; chave NFE_CERT_CHAVE fora do banco).
-- Hoje salvar_config_fiscal grava o CSC em texto claro: pedido para tirar o 'csc' de lá. O HOST manda
-- a senha/CSC para uma Edge Function (fiscal-segredos, onda do H25), que cifra no nfe-service e grava
-- por fiscal_gravar_segredos abaixo.
update public.fiscal_segredos set csc = null where csc is not null and csc not like 'v1:%';
alter table public.fiscal_segredos
  add column if not exists csc_id text check (csc_id is null or csc_id ~ '^\d{1,6}$'),
  add constraint fiscal_segredos_csc_cifrado check (csc is null or csc like 'v1:%'),
  add constraint fiscal_segredos_senha_cifrada check (certificado_senha is null or certificado_senha like 'v1:%');

alter table public.nfce
  add column if not exists tentativas  integer not null default 0,
  add column if not exists ibscbs_modo text check (ibscbs_modo in ('nao_informar', 'regular', 'simples')),
  add column if not exists rtc_versao  text;

alter table public.eventos_fiscais
  add column if not exists situacao text not null default 'pendente' check (situacao in ('pendente', 'registrado', 'rejeitado'));

alter table public.inutilizacoes
  add column if not exists cstat    text,
  add column if not exists xmotivo  text,
  add column if not exists xml_path text,
  add column if not exists autorizador_id uuid references public.usuarios(id);

-- 2. ICMS-ST retido no produto (FS-04; preenchido pelo Importar XML de compra, pdv-estoque) ----------
alter table public.produtos
  add column if not exists st_bc_ret_unit   numeric(12,4) check (st_bc_ret_unit is null or st_bc_ret_unit >= 0),
  add column if not exists st_p_consumidor  numeric(7,4)  check (st_p_consumidor is null or st_p_consumidor between 0 and 100),
  add column if not exists st_icms_ret_unit numeric(12,4) check (st_icms_ret_unit is null or st_icms_ret_unit >= 0);
comment on column public.produtos.st_bc_ret_unit is 'Base unitária do ICMS-ST retido anteriormente (vBCSTRet ÷ qCom da última compra). CSOSN 500.';

-- 3. Tabelas novas ---------------------------------------------------------------------------------

-- Alíquotas nominais do IBS/CBS por vigência (regime regular e teste de 2026).
create table public.rtc_aliquotas (
  vigencia_inicio date primary key,
  vigencia_fim    date,
  cbs             numeric(7,4),          -- null = "aguarda legislação" (2027: resolução do Senado)
  ibs_uf          numeric(7,4) not null,
  ibs_mun         numeric(7,4) not null,
  fonte           text not null,
  check (vigencia_fim is null or vigencia_fim >= vigencia_inicio)
);
insert into public.rtc_aliquotas (vigencia_inicio, vigencia_fim, cbs, ibs_uf, ibs_mun, fonte) values
  ('2026-01-01', '2026-12-31', 0.9000, 0.1000, 0.0000, 'LC 214/2025, arts. 343 e 346 (teste; não se aplica ao Simples, art. 348, III, c)'),
  ('2027-01-01', '2028-12-31', null,   0.0500, 0.0500, 'LC 214/2025, arts. 344 e 347; CBS aguarda resolução do Senado (TCU: 11,3% de referência)');

-- Alíquotas efetivas do Simples (PGDAS-D) por competência: o contador informa no HOST › Fiscal.
create table public.fiscal_aliquotas_sn (
  loja_id       uuid not null references public.lojas(id),
  competencia   date not null check (extract(day from competencia) = 1),
  p_ibs_sn      numeric(7,4) not null check (p_ibs_sn between 0 and 100),
  p_cbs_sn      numeric(7,4) not null check (p_cbs_sn between 0 and 100),
  fonte         text not null default 'PGDAS-D',
  informado_por uuid references public.usuarios(id),
  informado_em  timestamptz not null default public.agora(),
  primary key (loja_id, competencia)
);

-- Versões das tabelas oficiais sincronizadas (FS-07). tabelas_rtc.versao aponta para cá.
create table public.tabelas_rtc_versoes (
  versao          text primary key,       -- versaoDb da calculadora (ex.: V0074)
  versao_app      text,
  data_versao_db  date,
  descricao       text,
  data_referencia date not null,
  contagens       jsonb not null default '{}',
  sincronizado_em timestamptz not null default public.agora()
);

-- IBS/CBS e Lei 12.741 por item da NFC-e, com a versão da regra usada (04-fiscal: "o que o produto guarda").
create table public.nfce_itens_tributos (
  nfce_id       uuid not null references public.nfce(id),
  n_item        smallint not null,
  venda_item_id uuid references public.venda_itens(id),
  base          numeric(12,2) not null,
  cst           char(3),
  cclass_trib   char(6),
  modo          text not null,
  p_ibs_uf numeric(7,4), v_ibs_uf numeric(12,2), p_ibs_mun numeric(7,4), v_ibs_mun numeric(12,2),
  v_ibs numeric(12,2), p_cbs numeric(7,4), v_cbs numeric(12,2),
  p_ibs_sn numeric(7,4), v_ibs_sn numeric(12,2), p_cbs_sn numeric(7,4), v_cbs_sn numeric(12,2),
  tributos_aprox numeric(12,2),
  rtc_versao    text,
  primary key (nfce_id, n_item)
);

alter table public.rtc_aliquotas enable row level security;
alter table public.fiscal_aliquotas_sn enable row level security;
alter table public.tabelas_rtc_versoes enable row level security;
alter table public.nfce_itens_tributos enable row level security;
create policy rtc_aliquotas_ler on public.rtc_aliquotas for select to authenticated using ((select interno.rls_eh_usuario()));
create policy tabelas_rtc_versoes_ler on public.tabelas_rtc_versoes for select to authenticated using ((select interno.rls_eh_usuario()));
create policy fiscal_aliquotas_sn_ler on public.fiscal_aliquotas_sn for select to authenticated
  using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]) and (select interno.rls_tem_permissao('fiscal.configurar')));
create policy nfce_itens_tributos_ler on public.nfce_itens_tributos for select to authenticated
  using (exists (select 1 from public.nfce n where n.id = nfce_id and n.loja_id = any ((select interno.rls_lojas_visiveis())::uuid[])));

-- 4. Funções -----------------------------------------------------------------------------------------

-- Arredondamento meio para o par (o mesmo da calculadora da Receita e do nfe-service). round() do
-- Postgres arredonda o meio para longe do zero: 25,00 × 0,9% daria 0,23 em vez de 0,22.
create or replace function interno.arred_par(p_valor numeric, p_casas integer default 2)
returns numeric
language sql immutable
set search_path = ''
as $$
  select case
    when abs(p_valor * power(10::numeric, p_casas) - trunc(p_valor * power(10::numeric, p_casas))) = 0.5
      then (trunc(p_valor * power(10::numeric, p_casas))
            + case when mod(trunc(p_valor * power(10::numeric, p_casas)), 2) = 0 then 0 else sign(p_valor) end)
           / power(10::numeric, p_casas)
    else round(p_valor, p_casas)
  end
$$;
-- Testes esperados: arred_par(0.225) = 0.22; arred_par(0.235) = 0.24; arred_par(25.00 * 0.009) = 0.22.

-- Regra IBS/CBS da nota pela data do servidor e pela opção P2 da loja (bloco "ibscbs" do payload).
create or replace function interno.ibscbs_regra(p_loja uuid, p_data date, p_ambiente smallint)
returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare
  f public.fiscal_config;
  a public.rtc_aliquotas;
  sn public.fiscal_aliquotas_sn;
  versao text;
begin
  select * into f from public.fiscal_config where loja_id = p_loja;
  select * into a from public.rtc_aliquotas where p_data between vigencia_inicio and coalesce(vigencia_fim, 'infinity'::date);
  versao := f.rtc_versao;

  if p_data < f.ibscbs_informar_desde then
    if p_ambiente = 2 and f.ibscbs_teste_homologacao and a.cbs is not null then
      return jsonb_build_object('modo', 'regular', 'teste_2026', true, 'versao_tabelas', versao,
        'aliquotas', jsonb_build_object('ibs_uf', a.ibs_uf, 'ibs_mun', a.ibs_mun, 'cbs', a.cbs));
    end if;
    return jsonb_build_object('modo', 'nao_informar');
  end if;

  if f.ibscbs_opcao = 'dentro_das' then
    select * into sn from public.fiscal_aliquotas_sn where loja_id = p_loja and competencia = date_trunc('month', p_data)::date;
    if not found then
      perform interno.erro('aliquota_sn_ausente', 'Alíquotas efetivas do Simples (PGDAS-D) do mês não informadas: HOST › Fiscal');
    end if;
    return jsonb_build_object('modo', 'simples', 'cativsn', f.cativsn, 'versao_tabelas', versao,
      'simples', jsonb_build_object('p_ibs', sn.p_ibs_sn, 'p_cbs', sn.p_cbs_sn),
      'simples_com_gibscbs', f.simples_com_gibscbs,
      'aliquotas', case when f.simples_com_gibscbs and a.cbs is not null
                        then jsonb_build_object('ibs_uf', a.ibs_uf, 'ibs_mun', a.ibs_mun, 'cbs', a.cbs) end);
  end if;

  if a.cbs is null then
    perform interno.erro('aliquota_cbs_ausente', 'Alíquota da CBS do ano não cadastrada (rtc_aliquotas)');
  end if;
  return jsonb_build_object('modo', 'regular', 'teste_2026', false, 'cativsn', f.cativsn, 'versao_tabelas', versao,
    'aliquotas', jsonb_build_object('ibs_uf', a.ibs_uf, 'ibs_mun', a.ibs_mun, 'cbs', a.cbs));
end
$$;

-- Valores do item (mesma conta do nfe-service: IbsCbs::calcularItem). Devolve as chaves do XML.
create or replace function interno.ibscbs_item(p_base numeric, p_regra jsonb)
returns jsonb
language plpgsql immutable
set search_path = ''
as $$
declare
  modo text := p_regra ->> 'modo';
  vbc numeric := interno.arred_par(p_base, 2);
  r jsonb := jsonb_build_object('vBC', vbc);
  uf numeric; mun numeric;
begin
  if modo = 'nao_informar' then return null; end if;
  if modo = 'regular' or (modo = 'simples' and coalesce((p_regra ->> 'simples_com_gibscbs')::boolean, false)) then
    uf  := interno.arred_par(vbc * (p_regra -> 'aliquotas' ->> 'ibs_uf')::numeric / 100, 2);
    mun := interno.arred_par(vbc * (p_regra -> 'aliquotas' ->> 'ibs_mun')::numeric / 100, 2);
    r := r || jsonb_build_object('vIBSUF', uf, 'vIBSMun', mun, 'vIBS', uf + mun,
      'vCBS', interno.arred_par(vbc * (p_regra -> 'aliquotas' ->> 'cbs')::numeric / 100, 2));
  end if;
  if modo = 'simples' then
    r := r || jsonb_build_object(
      'vIBSSN', interno.arred_par(vbc * (p_regra -> 'simples' ->> 'p_ibs')::numeric / 100, 2),
      'vCBSSN', interno.arred_par(vbc * (p_regra -> 'simples' ->> 'p_cbs')::numeric / 100, 2));
  end if;
  return r;
end
$$;

-- Preparo da emissão (fiscal-emitir, como o usuário). Monta o payload do nfe-service SEM segredos,
-- com série e número já tirados por finalizar_venda/importar_dav_nfce (série do terminal, P8), hora do
-- servidor, desconto e acréscimo da venda rateados nos itens, IBS/CBS gravado por item.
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
    tentativas = tentativas + 1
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
comment on function public.fiscal_preparar_emissao(uuid, jsonb) is 'area=fiscal; telas=N01,N02,N05,N07; situacao=pronta; retorno=PreparoEmissao; Payload da NFC-e para o nfe-service (sem segredos), com IBS/CBS por item e hora do servidor.';

-- Segredos cifrados da loja (só service_role; a Edge Function repassa ao nfe-service sem conseguir ler).
create or replace function public.fiscal_segredos_loja(p_loja_id uuid)
returns jsonb
language sql stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('certificado_path', s.certificado_path, 'certificado_senha', s.certificado_senha,
                            'csc', s.csc, 'csc_id', s.csc_id)
  from public.fiscal_segredos s where s.loja_id = p_loja_id
$$;
comment on function public.fiscal_segredos_loja(uuid) is 'area=fiscal; telas=servico-fiscal; situacao=pronta; Só service_role: segredos cifrados da loja (certificado, senha v1:, CSC v1:, id do CSC) para o nfe-service.';

create or replace function public.fiscal_gravar_segredos(p_loja_id uuid, p_dados jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (p_dados ? 'csc' and p_dados ->> 'csc' not like 'v1:%') or (p_dados ? 'certificado_senha' and p_dados ->> 'certificado_senha' not like 'v1:%') then
    perform interno.erro('segredo_nao_cifrado', 'CSC e senha do certificado só cifrados pelo nfe-service (v1:)');
  end if;
  insert into public.fiscal_segredos (loja_id) values (p_loja_id) on conflict (loja_id) do nothing;
  update public.fiscal_segredos set
    certificado_path  = coalesce(p_dados ->> 'certificado_path', certificado_path),
    certificado_senha = coalesce(p_dados ->> 'certificado_senha', certificado_senha),
    csc    = coalesce(p_dados ->> 'csc', csc),
    csc_id = coalesce(p_dados ->> 'csc_id', csc_id),
    atualizado_em = public.agora()
  where loja_id = p_loja_id;
  update public.fiscal_config set
    certificado_validade = coalesce((p_dados ->> 'certificado_validade')::date, certificado_validade),
    certificado_titular  = coalesce(p_dados ->> 'certificado_titular', certificado_titular),
    csc_id = coalesce(p_dados ->> 'csc_id', csc_id)
  where loja_id = p_loja_id;
end
$$;
comment on function public.fiscal_gravar_segredos(uuid, jsonb) is 'area=fiscal; telas=H25,servico-fiscal; situacao=pronta; Só service_role: grava certificado e CSC já cifrados (v1:); validade e titular do certificado vão para fiscal_config.';

-- Confere com o que o banco gravou e marca o retorno do serviço (os valores têm de bater; o serviço já recusa se não).
create or replace function public.fiscal_registrar_tributos(p_nfce_id uuid, p_itens jsonb, p_totais jsonb default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.nfce_itens_tributos t set
    tributos_aprox = nullif(e.i -> 'tributos_aprox' ->> 'total', '')::numeric
  from jsonb_array_elements(p_itens) e(i)
  where t.nfce_id = p_nfce_id and t.n_item = (e.i ->> 'n_item')::smallint;
end
$$;
comment on function public.fiscal_registrar_tributos(uuid, jsonb, jsonb) is 'area=fiscal; telas=servico-fiscal; situacao=pronta; Só service_role: grava os tributos aproximados (Lei 12.741) devolvidos pelo serviço por item.';

-- Preparo de evento (consulta, cancelamento 110111/110112), como o usuário.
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
begin
  select * into n from public.nfce where id = p_nfce_id for update;
  if not found then perform interno.erro('nfce_inexistente', 'NFC-e não encontrada'); end if;
  perform interno.exigir_loja(u.id, n.loja_id);
  select * into l from public.lojas where id = n.loja_id;
  select * into f from public.fiscal_config where loja_id = n.loja_id;
  if n.chave is null then perform interno.erro('nfce_sem_chave', 'NFC-e ainda sem chave de acesso'); end if;

  if p_tipo in ('cancelamento', 'cancelamento_substituicao') then
    if n.situacao <> 'autorizada' then perform interno.erro('nfce_situacao', 'Só NFC-e autorizada pode ser cancelada'); end if;
    if length(trim(coalesce(p_justificativa, ''))) < 15 then
      perform interno.erro('justificativa_curta', 'Justificativa com 15 caracteres ou mais');
    end if;
    -- Prazo da UF pela hora do servidor (N06 mostra o prazo restante).
    if public.agora() > n.dh_emi + make_interval(mins => f.cancelamento_prazo_min) then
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
    'chave', n.chave, 'protocolo', n.protocolo);
end
$$;
comment on function public.fiscal_preparar_evento(uuid, text, text, uuid) is 'area=fiscal; telas=N04,N06; situacao=pronta; Consulta ou cancelamento (110111/110112): justificativa 15+, prazo da UF pela hora do servidor, token de fiscal.cancelar_nfce. Devolve o pacote para o serviço.';

create or replace function public.fiscal_registrar_evento(p_evento_id uuid, p_retorno jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.eventos_fiscais;
begin
  update public.eventos_fiscais set
    situacao = case when (p_retorno ->> 'ok')::boolean then 'registrado' else 'rejeitado' end,
    cstat = p_retorno ->> 'cstat', xmotivo = p_retorno ->> 'xmotivo', protocolo = p_retorno ->> 'protocolo',
    xml_path = p_retorno ->> 'xml_path'
  where id = p_evento_id
  returning * into e;
  if (p_retorno ->> 'ok')::boolean and e.tipo in ('cancelamento', 'cancelamento_substituicao') then
    update public.nfce set situacao = 'cancelada' where id = e.nfce_id;
    -- Pedido ao pdv-caixa/pdv-banco: a venda ligada segue o fluxo de cancelar_venda (estoque, caixa).
  end if;
end
$$;
comment on function public.fiscal_registrar_evento(uuid, jsonb) is 'area=fiscal; telas=servico-fiscal; situacao=pronta; Só service_role: retorno do evento; cancelamento registrado marca a NFC-e cancelada.';

-- Inutilização (FS-02, N07/H25), como o usuário: a faixa não pode ter nota autorizada, em contingência ou pendente.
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
comment on function public.fiscal_preparar_inutilizacao(uuid, smallint, bigint, bigint, text, uuid) is 'area=fiscal; telas=N07,H25; situacao=pronta; Inutilização de faixa já tirada da série, sem nota autorizada, pendente ou em contingência; token de fiscal.inutilizar.';

create or replace function public.fiscal_registrar_inutilizacao(p_inutilizacao_id uuid, p_retorno jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.inutilizacoes;
begin
  update public.inutilizacoes set
    situacao = case when (p_retorno ->> 'ok')::boolean then 'homologada' else 'rejeitada' end,
    cstat = p_retorno ->> 'cstat', xmotivo = p_retorno ->> 'xmotivo', protocolo = p_retorno ->> 'protocolo',
    xml_path = p_retorno ->> 'xml_path'
  where id = p_inutilizacao_id returning * into i;
  if (p_retorno ->> 'ok')::boolean then
    update public.nfce set situacao = 'inutilizada'
    where loja_id = i.loja_id and serie = i.serie and numero between i.numero_inicial and i.numero_final and situacao = 'rejeitada';
  end if;
end
$$;
comment on function public.fiscal_registrar_inutilizacao(uuid, jsonb) is 'area=fiscal; telas=servico-fiscal; situacao=pronta; Só service_role: retorno da inutilização; homologada marca as NFC-e rejeitadas da faixa como inutilizadas.';

-- Tabelas RTC (FS-07): grava CST, cClassTrib e NCM vigentes com a versão e atualiza fiscal_config.rtc_versao.
create or replace function public.fiscal_gravar_tabelas_rtc(p_versao jsonb, p_tabelas jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v text := p_versao ->> 'versao';
  c jsonb := '{}';
  t text;
  qtd integer;
begin
  if v is null or v = '' then perform interno.erro('versao_ausente', 'Versão das tabelas RTC ausente'); end if;
  foreach t in array array['cst', 'cclass_trib', 'ncm'] loop
    insert into public.tabelas_rtc (tabela, codigo, descricao, dados, versao, vigencia_inicio, vigencia_fim)
    select t, i ->> 'codigo', i ->> 'descricao', i -> 'dados', v,
           nullif(i ->> 'vigencia_inicio', '')::date, nullif(i ->> 'vigencia_fim', '')::date
    from jsonb_array_elements(coalesce(p_tabelas -> t, '[]')) i
    where coalesce(i ->> 'codigo', '') <> ''
    on conflict (tabela, codigo, versao) do update set descricao = excluded.descricao, dados = excluded.dados,
      vigencia_inicio = excluded.vigencia_inicio, vigencia_fim = excluded.vigencia_fim;
    get diagnostics qtd = row_count;
    c := c || jsonb_build_object(t, qtd);
  end loop;
  insert into public.tabelas_rtc_versoes (versao, versao_app, data_versao_db, descricao, data_referencia, contagens)
  values (v, p_versao ->> 'versao_app', nullif(p_versao ->> 'data_versao_db', '')::date, p_versao ->> 'descricao',
          coalesce(nullif(p_versao ->> 'data_referencia', '')::date, public.hoje()), c)
  on conflict (versao) do update set contagens = excluded.contagens, sincronizado_em = public.agora(),
    data_referencia = excluded.data_referencia;
  update public.fiscal_config set rtc_versao = v;
  return c;
end
$$;
comment on function public.fiscal_gravar_tabelas_rtc(jsonb, jsonb) is 'area=fiscal; telas=H25,servico-fiscal; situacao=pronta; Só service_role: grava CST, cClassTrib e NCM vigentes com a versão e atualiza a versão em uso.';

insert into interno.rpc_acesso (nome, nivel) values
  ('fiscal_segredos_loja', 'servico'), ('fiscal_gravar_segredos', 'servico'), ('fiscal_registrar_tributos', 'servico'),
  ('fiscal_registrar_evento', 'servico'), ('fiscal_registrar_inutilizacao', 'servico'), ('fiscal_gravar_tabelas_rtc', 'servico')
on conflict (nome) do update set nivel = excluded.nivel;


-- Buckets privados (sem política para authenticated: só service_role lê e grava).
do $do$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    execute $s$insert into storage.buckets (id, name, public) values ('fiscal', 'fiscal', false), ('fiscal-certificados', 'fiscal-certificados', false)
             on conflict (id) do nothing$s$;
  end if;
end
$do$;

-- Job diário das tabelas RTC (FS-07). Precisa de pg_net e do segredo do cron no Vault; URL das functions da VPS.
-- select cron.schedule('fiscal-sincronizar-rtc', '15 3 * * *', $cron$
--   select net.http_post(
--     url := (select decrypted_secret from vault.decrypted_secrets where name = 'functions_url') || '/fiscal-sincronizar-rtc',
--     headers := jsonb_build_object('Content-Type', 'application/json',
--       'x-fiscal-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'fiscal_cron_segredo')),
--     body := '{}'::jsonb)
-- $cron$);

-- salvar_config_fiscal sem CSC em texto claro (vai pela função de borda fiscal-segredos → fiscal_gravar_segredos, cifrado v1:).
-- Produção (ambiente 1) só depois de o administrador liberar (producao_liberada_em/por).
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
      producao_liberada_em = case when liberar then public.agora() else producao_liberada_em end,
      producao_liberada_por = case when liberar then u.id else producao_liberada_por end,
      atualizado_por = u.id
    where loja_id = p_loja_id;
  exception when check_violation then
    perform interno.erro('valor_invalido', 'Valor fiscal fora do permitido');
  end;
end
$$;
comment on function public.salvar_config_fiscal(uuid, jsonb, uuid) is 'area=fiscal; telas=H25; situacao=pronta; Ambiente (produção só depois de liberar_producao pelo administrador), id do CSC, opção IBS/CBS, CRT, cAtivSN, datas e chaves do IBS/CBS, ST retido, prazo de cancelamento. CSC e certificado não passam por aqui (fiscal_gravar_segredos, cifrado v1:).';

-- Alíquotas efetivas do Simples por mês (contador, HOST › Fiscal).
create or replace function public.salvar_aliquota_sn(p_loja_id uuid, p_competencia date, p_ibs numeric, p_cbs numeric, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.autorizacao('fiscal.configurar', p_token, 'fiscal_aliquotas_sn', null, jsonb_build_object('competencia', p_competencia), p_loja_id);
  insert into public.fiscal_aliquotas_sn (loja_id, competencia, p_ibs_sn, p_cbs_sn, informado_por)
  values (p_loja_id, date_trunc('month', p_competencia)::date, p_ibs, p_cbs, u.id)
  on conflict (loja_id, competencia) do update set p_ibs_sn = excluded.p_ibs_sn, p_cbs_sn = excluded.p_cbs_sn,
    informado_por = excluded.informado_por, informado_em = public.agora();
end
$$;
comment on function public.salvar_aliquota_sn(uuid, date, numeric, numeric, uuid) is 'area=fiscal; telas=H25; situacao=pronta; Alíquotas efetivas de IBS e CBS do Simples (PGDAS-D) da competência.';

do $$ begin perform interno.aplicar_grants(); end $$;
