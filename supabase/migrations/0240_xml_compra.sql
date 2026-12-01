-- 0240 · XML de compra (H12): ligação e custo atual por item, senha de terceiro na importação e defesa contra XML hostil.
--  * ler_xml_compra devolve, por item, `ligacao` ('gtin' | 'fornecedor' | null: como o produto foi achado) e `custo_atual` (custo do produto ligado).
--    Ler (só mostra) vale para quem tem estoque.ver ou estoque.importar_xml; quem só vê ainda precisa da senha de supervisor para importar.
--  * importar_xml_compra ganha p_token: a senha de terceiro funciona quando o usuário não tem estoque.importar_xml. A leitura que ela faz
--    por dentro (interno.xml_compra_ler) não confere a permissão de novo, senão o token nunca adiantaria.
--  * XML hostil: o texto é conferido ANTES de virar xml.
--      - sem DOCTYPE nem ENTITY (NF-e não tem DTD): fecha XXE (entidade externa) e "bilhão de risadas" (entidade que se multiplica);
--        o libxml2 do Postgres também não carrega entidade externa, mas a recusa fica explícita (xml_invalido);
--      - tamanho máximo de 3.000.000 caracteres e profundidade máxima de 25 níveis (a NF-e usa uns 10), no máximo 990 itens
--        (limite do layout): xml_grande_demais;
--      - valor que não é número ou data na nota vira xml_invalido, em vez da mensagem crua do Postgres.
-- A assinatura de importar_xml_compra muda (p_token no fim): a antiga sai e a nova entra na mesma transação.

create or replace function interno.xml_compra_ler(p_loja_id uuid, p_xml text)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  x xml;
  ns text[] := array[array['n', 'http://www.portalfiscal.inf.br/nfe']];
  v_cnpj text; v_nome text; v_numero text; v_serie text; v_chave text; v_emissao date; v_total numeric;
  forn uuid;
  itens jsonb := '[]';
  det xml;
  gtin text; cprod text; prod uuid; q numeric; lig text;
begin
  if p_xml is null or btrim(p_xml) = '' then perform interno.erro('xml_invalido', 'Arquivo XML inválido'); end if;
  if length(p_xml) > 3000000 then perform interno.erro('xml_grande_demais', 'O arquivo é maior do que uma NF-e permite'); end if;
  -- NF-e não tem DTD: qualquer DOCTYPE ou ENTITY é tentativa de entidade externa ou de expansão em massa
  if p_xml ~* '<!\s*(doctype|entity)' then perform interno.erro('xml_invalido', 'Arquivo XML inválido'); end if;
  begin
    x := xmlparse(document p_xml);
  exception when others then
    perform interno.erro('xml_invalido', 'Arquivo XML inválido');
  end;
  if (xpath('count(//*[count(ancestor::*) >= 25])', x))[1]::text::numeric > 0 then
    perform interno.erro('xml_grande_demais', 'O arquivo é maior do que uma NF-e permite');
  end if;
  if (xpath('count(//n:det)', x, ns))[1]::text::numeric > 990 then
    perform interno.erro('xml_grande_demais', 'O arquivo é maior do que uma NF-e permite');
  end if;
  begin
    v_cnpj := (xpath('//n:emit/n:CNPJ/text()', x, ns))[1]::text;
    v_nome := (xpath('//n:emit/n:xNome/text()', x, ns))[1]::text;
    v_numero := (xpath('//n:ide/n:nNF/text()', x, ns))[1]::text;
    v_serie := (xpath('//n:ide/n:serie/text()', x, ns))[1]::text;
    v_emissao := left((xpath('//n:ide/n:dhEmi/text()', x, ns))[1]::text, 10)::date;
    v_total := (xpath('//n:ICMSTot/n:vNF/text()', x, ns))[1]::text::numeric;
    v_chave := substr((xpath('//n:infNFe/@Id', x, ns))[1]::text, 4);
    if v_cnpj is null or v_numero is null then perform interno.erro('xml_nao_nfe', 'O arquivo não é uma NF-e'); end if;
    select id into forn from public.fornecedores where fornecedores.cnpj = v_cnpj and fornecedores.excluido_em is null;
    for det in select unnest(xpath('//n:det', x, ns)) loop
      gtin := nullif((xpath('/n:det/n:prod/n:cEAN/text()', det, ns))[1]::text, 'SEM GTIN');
      cprod := (xpath('/n:det/n:prod/n:cProd/text()', det, ns))[1]::text;
      q := (xpath('/n:det/n:prod/n:qCom/text()', det, ns))[1]::text::numeric;
      prod := null;
      lig := null;
      if gtin is not null then
        select id into prod from public.produtos where codigo_barras = gtin;
        if prod is not null then lig := 'gtin'; end if;
      end if;
      if prod is null and forn is not null then
        select produto_id into prod from public.produto_fornecedor_codigo where fornecedor_id = forn and codigo = cprod;
        if prod is not null then lig := 'fornecedor'; end if;
      end if;
      itens := itens || jsonb_build_object(
        'n_item', (xpath('/n:det/@nItem', det, ns))[1]::text::int,
        'codigo_fornecedor', cprod, 'gtin', gtin,
        'descricao', (xpath('/n:det/n:prod/n:xProd/text()', det, ns))[1]::text,
        'unidade', (xpath('/n:det/n:prod/n:uCom/text()', det, ns))[1]::text,
        'quantidade', q,
        'valor_unitario', (xpath('/n:det/n:prod/n:vUnCom/text()', det, ns))[1]::text::numeric,
        'fracionada', q <> trunc(q),
        'produto_id', prod,
        'produto', (select descricao from public.produtos where id = prod),
        'ligacao', lig,
        'custo_atual', (select custo from public.produtos where id = prod));
    end loop;
  exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow or invalid_datetime_format
            or invalid_parameter_value or null_value_not_allowed then
    perform interno.erro('xml_invalido', 'Arquivo XML inválido: há valores fora do formato da NF-e');
  end;
  return jsonb_build_object('cnpj_emitente', v_cnpj, 'fornecedor_nome', v_nome, 'fornecedor_id', forn, 'numero', v_numero, 'serie', v_serie,
    'chave', v_chave, 'data_emissao', v_emissao, 'valor_total', v_total, 'itens', itens,
    'ja_importada', exists (select 1 from public.notas_compra nc where nc.cnpj_emitente = v_cnpj and nc.numero = v_numero));
end
$$;

create or replace function public.ler_xml_compra(p_loja_id uuid, p_xml text)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  -- ler só mostra: quem importa ou quem vê o estoque (a importação continua pedindo a senha de supervisor a quem não pode)
  if not (interno.tem_permissao(u.id, 'estoque.importar_xml') or interno.tem_permissao(u.id, 'estoque.ver')) then
    perform interno.exigir_permissao(u.id, 'estoque.importar_xml');
  end if;
  return interno.xml_compra_ler(p_loja_id, p_xml);
end
$$;
comment on function public.ler_xml_compra(uuid, text) is 'area=estoque; telas=H12; situacao=pronta; retorno=XmlCompraLido; Lê fornecedor, número, data, valor e itens da NF-e e liga cada item pelo código de barras ou pelo código do fornecedor (ligacao: gtin, fornecedor ou nulo) com o custo atual do produto ligado. Recusa XML com DOCTYPE/ENTITY, acima de 3 MB, com mais de 25 níveis ou mais de 990 itens.';

drop function if exists public.importar_xml_compra(uuid, text, jsonb, text, date);
create or replace function public.importar_xml_compra(p_loja_id uuid, p_xml text, p_itens jsonb, p_destino text default 'fundo', p_vencimento date default null,
  p_token uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  lido jsonb;
  forn uuid;
  nid uuid;
  it jsonb;
  esc jsonb;
  prod uuid;
  custo_novo numeric;
  custo_atual numeric;
  doc text;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.autorizacao('estoque.importar_xml', p_token, 'notas_compra', null, null, p_loja_id);
  if p_destino not in ('frente', 'fundo') then perform interno.erro('local_invalido', 'Escolha o estoque de destino'); end if;
  lido := interno.xml_compra_ler(p_loja_id, p_xml);
  if (lido ->> 'ja_importada')::boolean then perform interno.erro('nota_repetida', 'Esta nota já foi importada'); end if;
  doc := 'NF ' || (lido ->> 'numero');

  forn := (lido ->> 'fornecedor_id')::uuid;
  if forn is null then
    insert into public.fornecedores (razao_social, cnpj, criado_por) values (coalesce(lido ->> 'fornecedor_nome', 'Fornecedor'), lido ->> 'cnpj_emitente', u.id)
    returning id into forn;
  end if;

  insert into public.notas_compra (loja_id, fornecedor_id, cnpj_emitente, numero, serie, chave, data_emissao, valor_total, destino, xml, usuario_id)
  values (p_loja_id, forn, lido ->> 'cnpj_emitente', lido ->> 'numero', lido ->> 'serie', nullif(lido ->> 'chave', ''),
          (lido ->> 'data_emissao')::date, (lido ->> 'valor_total')::numeric, p_destino, p_xml, u.id)
  returning id into nid;

  for it in select * from jsonb_array_elements(lido -> 'itens') loop
    select e into esc from jsonb_array_elements(coalesce(p_itens, '[]')) e where (e ->> 'n_item')::int = (it ->> 'n_item')::int;
    prod := coalesce((esc ->> 'produto_id')::uuid, case when esc is null then (it ->> 'produto_id')::uuid end);
    insert into public.nota_compra_itens (nota_id, n_item, codigo_fornecedor, gtin, descricao, unidade, quantidade, valor_unitario, produto_id, entrou)
    values (nid, (it ->> 'n_item')::int, it ->> 'codigo_fornecedor', it ->> 'gtin', it ->> 'descricao', it ->> 'unidade',
            (it ->> 'quantidade')::numeric, (it ->> 'valor_unitario')::numeric, prod, prod is not null);
    continue when prod is null;
    if (it ->> 'fracionada')::boolean then
      perform interno.erro('quantidade_fracionada', 'Item ' || (it ->> 'n_item') || ' tem quantidade fracionada: deixe-o de fora');
    end if;
    perform interno.mover_estoque(p_loja_id, prod, p_destino, (it ->> 'quantidade')::numeric::int, 'nota_compra', null, null,
                                  'notas_compra', nid, doc, null, u.id, (it ->> 'valor_unitario')::numeric);
    insert into public.produto_fornecedor_codigo (fornecedor_id, codigo, produto_id) values (forn, it ->> 'codigo_fornecedor', prod)
    on conflict (fornecedor_id, codigo) do update set produto_id = excluded.produto_id;
    custo_novo := round((it ->> 'valor_unitario')::numeric, 2);
    select custo into custo_atual from public.produtos where id = prod for update;
    if custo_novo > 0 and custo_novo <> custo_atual then
      update public.produtos set custo = custo_novo, atualizado_por = u.id where id = prod;
      insert into public.historico_custo (produto_id, custo_anterior, custo_novo, origem, documento, usuario_id)
      values (prod, custo_atual, custo_novo, 'nota_compra', doc, u.id);
    end if;
  end loop;

  insert into public.contas_pagar (loja_id, fornecedor_id, descricao, categoria, documento, valor, vencimento, origem, nota_compra_id, criado_por)
  values (p_loja_id, forn, 'Nota de compra ' || (lido ->> 'numero'), 'Fornecedor', doc, (lido ->> 'valor_total')::numeric,
          coalesce(p_vencimento, (lido ->> 'data_emissao')::date + 30), 'nota_compra', nid, u.id);
  return nid;
end
$$;
comment on function public.importar_xml_compra(uuid, text, jsonb, text, date, uuid) is 'area=estoque; telas=H12; situacao=pronta; Dá entrada (Fundo por padrão), atualiza custo com histórico, liga código do fornecedor, cria fornecedor se faltar, recusa nota repetida (número + CNPJ) e cria a conta a pagar. Aceita p_token: quem não tem estoque.importar_xml usa a senha de um supervisor (uso único).';

do $$ begin perform interno.aplicar_grants(); end $$;
