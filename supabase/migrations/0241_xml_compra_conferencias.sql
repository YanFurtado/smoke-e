-- 0241 · XML de compra: conferências da nota, NCM/CEST/origem por item e produto novo da importação fora do site.
--  * ler_xml_compra devolve o destinatário (destinatario), se confere com o CNPJ da loja (destinatario_confere), tpNF, cStat e `autorizada`,
--    e uma lista `avisos` com o que não bate; por item, além de `ligacao` e `custo_atual`, o NCM, o CEST e a origem do ICMS.
--    Ler continua mostrando mesmo com aviso (a tela explica); quem decide é a importação.
--  * importar_xml_compra recusa: nota sem protocolo de autorização (cStat 100, ou 150 = autorizada fora do prazo): xml_nao_autorizada;
--    tpNF diferente de 1 (a nota de compra é saída do fornecedor): xml_tipo_nota; destinatário diferente da loja, ou loja sem CNPJ
--    cadastrado para conferir: xml_destinatario.
--  * salvar_produto: produto NOVO com importacao_xml = true (a importação manda isso ao cadastrar os itens sem produto) nasce com
--    visivel_site = false; um visivel_site explícito na chamada vale. Cadastro manual segue visível por padrão.

create or replace function public.salvar_produto(p_id uuid, p_dados jsonb, p_loja_id uuid default null, p_token uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  atual public.produtos;
  n public.produtos;
  novo_id uuid;
  ini numeric;
  local_ini text;
  l record;
begin
  perform interno.autorizacao('produtos.editar', p_token, 'produtos', p_id);
  if p_id is not null then
    select * into atual from public.produtos where id = p_id for update;
    if not found then perform interno.erro('produto_inexistente', 'Produto não encontrado'); end if;
    n := atual;
  else
    n.id := null; n.ativo := true; n.unidade := 'UN'; n.origem := 0; n.desconto_max_pct := 0;
    -- produto novo vindo da importação do XML de compra nasce fora do site (sem foto nem preço revisado); a tela pode ligar depois
    n.visivel_site := not coalesce((p_dados ->> 'importacao_xml')::boolean, false); n.site_destaque := false; n.site_promocao := false;
  end if;
  n := jsonb_populate_record(n, p_dados - array['id','codigo','criado_em','criado_por','atualizado_em','atualizado_por','busca',
                                                'estoque_inicial','local_inicial','minimo_frente','minimo_fundo','importacao_xml']);
  n.descricao := trim(coalesce(n.descricao, ''));
  n.codigo_barras := nullif(trim(coalesce(n.codigo_barras, '')), '');
  n.ncm := interno.so_digitos(n.ncm);
  n.cest := interno.so_digitos(n.cest);

  if n.descricao = '' then perform interno.erro('descricao_obrigatoria', 'Informe a descrição'); end if;
  if exists (select 1 from public.produtos x where lower(x.descricao) = lower(n.descricao) and x.id is distinct from p_id) then
    perform interno.erro('descricao_repetida', 'Já existe um produto com essa descrição');
  end if;
  if n.custo is null or n.custo <= 0 then perform interno.erro('custo_invalido', 'O custo precisa ser maior que zero'); end if;
  if n.preco_venda is null or n.preco_venda <= 0 then perform interno.erro('preco_invalido', 'O preço de venda precisa ser maior que zero'); end if;
  if n.preco_venda < n.custo then perform interno.erro('preco_abaixo_custo', 'O preço não pode ficar abaixo do custo'); end if;
  if n.preco_atacado is not null and n.preco_atacado > n.preco_venda then
    perform interno.erro('atacado_acima_venda', 'O preço de atacado não pode passar do preço de venda');
  end if;
  if n.codigo_barras is not null then
    if not interno.gtin_valido(n.codigo_barras) then
      perform interno.erro('codigo_barras_invalido', 'Código de barras com 8, 12, 13 ou 14 dígitos e dígito verificador correto');
    end if;
    if exists (select 1 from public.produtos x where x.codigo_barras = n.codigo_barras and x.id is distinct from p_id) then
      perform interno.erro('codigo_barras_repetido', 'Código de barras já usado em outro produto');
    end if;
  end if;
  if n.unidade not in ('UN', 'CX', 'PCT', 'KIT', 'PAR') then perform interno.erro('unidade_invalida', 'Unidade: UN, CX, PCT, KIT ou PAR'); end if;
  if n.desconto_max_pct < 0 or n.desconto_max_pct > 100 then perform interno.erro('desconto_invalido', 'Desconto máximo entre 0 e 100%'); end if;
  if n.ncm is not null and length(n.ncm) <> 8 then perform interno.erro('ncm_invalido', 'NCM com 8 dígitos'); end if;
  if n.ncm is not null and left(n.ncm, 4) in ('2402', '2403') and n.cest is null then
    perform interno.erro('cest_obrigatorio', 'Cigarro, charuto e fumo (NCM 2402 e 2403) exigem CEST');
  end if;
  if coalesce((p_dados ->> 'minimo_frente')::int, 0) < 0 or coalesce((p_dados ->> 'minimo_fundo')::int, 0) < 0 then
    perform interno.erro('minimo_invalido', 'O estoque mínimo não pode ser negativo');
  end if;

  if p_id is null then
    insert into public.produtos (descricao, codigo_barras, referencia, categoria_id, marca_id, unidade, fornecedor_id, custo, preco_venda,
      preco_atacado, qtd_min_atacado, desconto_max_pct, localizacao, foto_path, ncm, cest, cfop, origem, csosn, cst_ibscbs, cclass_trib,
      unidade_tributavel, visivel_site, site_destaque, site_promocao, ativo, criado_por, atualizado_por)
    values (n.descricao, n.codigo_barras, n.referencia, n.categoria_id, n.marca_id, n.unidade, n.fornecedor_id, n.custo, n.preco_venda,
      n.preco_atacado, n.qtd_min_atacado, n.desconto_max_pct, n.localizacao, n.foto_path, n.ncm, n.cest, n.cfop, n.origem, n.csosn,
      n.cst_ibscbs, n.cclass_trib, n.unidade_tributavel, n.visivel_site, n.site_destaque, n.site_promocao, coalesce(n.ativo, true), u.id, u.id)
    returning id into novo_id;
    insert into public.historico_custo (produto_id, custo_anterior, custo_novo, origem, usuario_id) values (novo_id, null, n.custo, 'cadastro', u.id);
    for l in select id from public.lojas loop
      insert into public.estoque_saldos (produto_id, loja_id, local, minimo)
      values (novo_id, l.id, 'frente', case when l.id = p_loja_id then coalesce((p_dados ->> 'minimo_frente')::int, 0) else 0 end),
             (novo_id, l.id, 'fundo', case when l.id = p_loja_id then coalesce((p_dados ->> 'minimo_fundo')::int, 0) else 0 end);
    end loop;
    ini := coalesce((p_dados ->> 'estoque_inicial')::numeric, 0);
    if ini <> trunc(ini) or ini < 0 then perform interno.erro('quantidade_invalida', 'Estoque inicial em número inteiro'); end if;
    if ini > 0 then
      local_ini := p_dados ->> 'local_inicial';
      if local_ini not in ('frente', 'fundo') or p_loja_id is null then
        perform interno.erro('local_invalido', 'Escolha a loja e o local do estoque inicial');
      end if;
      perform interno.exigir_loja(u.id, p_loja_id);
      perform interno.mover_estoque(p_loja_id, novo_id, local_ini, ini::int, 'estoque_inicial', 'Estoque inicial', null,
                                    'produtos', novo_id, null, null, u.id, n.custo);
    end if;
    return novo_id;
  end if;

  update public.produtos set descricao = n.descricao, codigo_barras = n.codigo_barras, referencia = n.referencia, categoria_id = n.categoria_id,
    marca_id = n.marca_id, unidade = n.unidade, fornecedor_id = n.fornecedor_id, custo = n.custo, preco_venda = n.preco_venda,
    preco_atacado = n.preco_atacado, qtd_min_atacado = n.qtd_min_atacado, desconto_max_pct = n.desconto_max_pct, localizacao = n.localizacao,
    foto_path = n.foto_path, ncm = n.ncm, cest = n.cest, cfop = n.cfop, origem = n.origem, csosn = n.csosn, cst_ibscbs = n.cst_ibscbs,
    cclass_trib = n.cclass_trib, unidade_tributavel = n.unidade_tributavel, visivel_site = n.visivel_site, site_destaque = n.site_destaque,
    site_promocao = n.site_promocao, ativo = coalesce(n.ativo, true), atualizado_por = u.id
  where id = p_id;
  if n.preco_venda <> atual.preco_venda then
    insert into public.historico_preco (produto_id, de, para, usuario_id) values (p_id, atual.preco_venda, n.preco_venda, u.id);
  end if;
  if n.custo <> atual.custo then
    insert into public.historico_custo (produto_id, custo_anterior, custo_novo, origem, usuario_id) values (p_id, atual.custo, n.custo, 'alteracao_manual', u.id);
  end if;
  if p_loja_id is not null and (p_dados ? 'minimo_frente' or p_dados ? 'minimo_fundo') then
    perform interno.exigir_loja(u.id, p_loja_id);
    insert into public.estoque_saldos (produto_id, loja_id, local, minimo)
    values (p_id, p_loja_id, 'frente', coalesce((p_dados ->> 'minimo_frente')::int, 0)), (p_id, p_loja_id, 'fundo', coalesce((p_dados ->> 'minimo_fundo')::int, 0))
    on conflict (produto_id, loja_id, local) do update set minimo = case excluded.local
      when 'frente' then coalesce((p_dados ->> 'minimo_frente')::int, public.estoque_saldos.minimo)
      else coalesce((p_dados ->> 'minimo_fundo')::int, public.estoque_saldos.minimo) end;
  end if;
  return p_id;
end
$$;
comment on function public.salvar_produto(uuid, jsonb, uuid, uuid) is 'area=estoque; telas=H08,H12; situacao=pronta; Novo ou edição. Valida descrição única, custo>0, preço>0 e >= custo, atacado <= venda, GTIN com DV e único, NCM 8 dígitos, CEST em 2402/2403. Grava histórico de preço/custo. Estoque inicial só no novo (estoque_inicial, local_inicial). Produto novo com importacao_xml = true (vindo do XML de compra) nasce com visivel_site = false, a menos que visivel_site venha na chamada.';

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
  v_dest text; v_dest_nome text; v_tp text; v_cstat text; loja_cnpj text; confere boolean; autorizada boolean;
  avisos jsonb := '[]';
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
    v_dest := interno.so_digitos((xpath('//n:dest/n:CNPJ/text()', x, ns))[1]::text);
    v_dest_nome := (xpath('//n:dest/n:xNome/text()', x, ns))[1]::text;
    v_tp := (xpath('//n:ide/n:tpNF/text()', x, ns))[1]::text;
    v_cstat := (xpath('//n:protNFe/n:infProt/n:cStat/text()', x, ns))[1]::text;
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
        'custo_atual', (select custo from public.produtos where id = prod),
        'ncm', interno.so_digitos((xpath('/n:det/n:prod/n:NCM/text()', det, ns))[1]::text),
        'cest', interno.so_digitos((xpath('/n:det/n:prod/n:CEST/text()', det, ns))[1]::text),
        'origem', (xpath('/n:det/n:imposto/n:ICMS/*/n:orig/text()', det, ns))[1]::text::int);
    end loop;
  exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow or invalid_datetime_format
            or invalid_parameter_value or null_value_not_allowed then
    perform interno.erro('xml_invalido', 'Arquivo XML inválido: há valores fora do formato da NF-e');
  end;
  -- conferências da nota de compra: destinatário = esta loja, tpNF 1 (saída do fornecedor) e protocolo de autorização (cStat 100 ou 150)
  select interno.so_digitos(l.cnpj) into loja_cnpj from public.lojas l where l.id = p_loja_id;
  confere := case when loja_cnpj is null or v_dest is null then null else v_dest = loja_cnpj end;
  autorizada := coalesce(v_cstat in ('100', '150'), false);
  if loja_cnpj is null then avisos := avisos || to_jsonb('CNPJ da loja não cadastrado (HOST › Empresa): o destinatário da nota não foi conferido'::text);
  elsif v_dest is null then avisos := avisos || to_jsonb('A nota não traz o CNPJ do destinatário'::text);
  elsif v_dest <> loja_cnpj then avisos := avisos || to_jsonb(('A nota é do destinatário ' || v_dest || ', não desta loja (' || loja_cnpj || ')')::text); end if;
  if v_tp is distinct from '1' then avisos := avisos || to_jsonb(('A nota não é de saída do fornecedor (tpNF ' || coalesce(v_tp, 'ausente') || ')')::text); end if;
  if not autorizada then avisos := avisos || to_jsonb(('A nota não traz protocolo de autorização (cStat ' || coalesce(v_cstat, 'ausente') || ')')::text); end if;
  return jsonb_build_object('cnpj_emitente', v_cnpj, 'fornecedor_nome', v_nome, 'fornecedor_id', forn, 'numero', v_numero, 'serie', v_serie,
    'chave', v_chave, 'data_emissao', v_emissao, 'valor_total', v_total, 'itens', itens,
    'ja_importada', exists (select 1 from public.notas_compra nc where nc.cnpj_emitente = v_cnpj and nc.numero = v_numero),
    'destinatario', jsonb_build_object('cnpj', v_dest, 'nome', v_dest_nome), 'destinatario_confere', confere,
    'tp_nf', v_tp, 'cstat', v_cstat, 'autorizada', autorizada, 'avisos', avisos);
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
comment on function public.ler_xml_compra(uuid, text) is 'area=estoque; telas=H12; situacao=pronta; retorno=XmlCompraLido; Lê fornecedor, número, data, valor e itens da NF-e e liga cada item pelo código de barras ou pelo código do fornecedor (ligacao: gtin, fornecedor ou nulo) com o custo atual do produto ligado, NCM, CEST e origem de cada item, o destinatário e as conferências (destinatário igual à loja, tpNF 1, protocolo cStat 100/150) em `avisos`. Recusa XML com DOCTYPE/ENTITY, acima de 3 MB, com mais de 25 níveis ou mais de 990 itens.';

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
  -- só entra nota autorizada, de saída do fornecedor e para esta loja
  if not (lido ->> 'autorizada')::boolean then perform interno.erro('xml_nao_autorizada', 'A nota não tem protocolo de autorização (cStat 100)'); end if;
  if (lido ->> 'tp_nf') is distinct from '1' then perform interno.erro('xml_tipo_nota', 'A nota não é de saída do fornecedor (tpNF 1)'); end if;
  if (lido ->> 'destinatario_confere') is null then
    perform interno.erro('xml_destinatario', 'Não deu para conferir o destinatário: cadastre o CNPJ da loja (HOST › Empresa) e confira se a nota traz o CNPJ do destinatário');
  end if;
  if not (lido ->> 'destinatario_confere')::boolean then
    perform interno.erro('xml_destinatario', 'A nota é de outro destinatário (CNPJ ' || coalesce(lido -> 'destinatario' ->> 'cnpj', '?') || '), não desta loja');
  end if;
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
comment on function public.importar_xml_compra(uuid, text, jsonb, text, date, uuid) is 'area=estoque; telas=H12; situacao=pronta; Dá entrada (Fundo por padrão), atualiza custo com histórico, liga código do fornecedor, cria fornecedor se faltar, recusa nota repetida (número + CNPJ) e cria a conta a pagar. Aceita p_token: quem não tem estoque.importar_xml usa a senha de um supervisor (uso único). Recusa nota sem autorização (xml_nao_autorizada), que não é de saída do fornecedor (xml_tipo_nota) ou de outro destinatário (xml_destinatario).';

do $$ begin perform interno.aplicar_grants(); end $$;
