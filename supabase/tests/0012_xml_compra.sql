-- 0240: ler_xml_compra (ligação e custo atual por item, XML hostil) e importar_xml_compra com p_token. Roda e desfaz: begin … rollback.
-- DB_NAME=pdv_teste scripts/db/sql.sh supabase/tests/0012_xml_compra.sql
begin;
set local client_min_messages = notice;
set local app.agora = '2026-11-30 10:00:00-03';

create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;

-- monta uma NF-e mínima (namespace da NF-e) com os itens [{gtin, cprod, qtd, vun, ncm, cest, orig}].
-- Por padrão: destinatário = CNPJ da PNZ, tpNF 1 e protocolo cStat 100 (nota boa).
create function pg_temp.nfe(p_cnpj text, p_numero text, p_itens jsonb, p_dest text default null, p_tpnf text default '1', p_cstat text default '100') returns text language sql as $$
  select '<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe' || lpad(p_numero, 44, '3') || '" versao="4.00">'
    || '<ide><nNF>' || p_numero || '</nNF><serie>1</serie><dhEmi>2026-11-20T10:00:00-03:00</dhEmi><tpNF>' || p_tpnf || '</tpNF></ide>'
    || '<emit><CNPJ>' || p_cnpj || '</CNPJ><xNome>Distribuidora Teste XML</xNome></emit>'
    || '<dest><CNPJ>' || coalesce(p_dest, (select regexp_replace(cnpj, '\D', '', 'g') from public.lojas where codigo = 'PNZ')) || '</CNPJ><xNome>Smoke House PNZ</xNome></dest>'
    || (select string_agg('<det nItem="' || o || '"><prod><cProd>' || (i ->> 'cprod') || '</cProd><cEAN>' || coalesce(i ->> 'gtin', 'SEM GTIN')
          || '</cEAN><xProd>' || coalesce(i ->> 'desc', 'Item ' || o) || '</xProd><NCM>' || coalesce(i ->> 'ncm', '48131000') || '</NCM>'
          || coalesce('<CEST>' || (i ->> 'cest') || '</CEST>', '')
          || '<uCom>UN</uCom><qCom>' || (i ->> 'qtd') || '</qCom><vUnCom>' || (i ->> 'vun') || '</vUnCom></prod>'
          || '<imposto><ICMS><ICMS00><orig>' || coalesce(i ->> 'orig', '0') || '</orig></ICMS00></ICMS></imposto></det>', '' order by o)
        from jsonb_array_elements(p_itens) with ordinality t(i, o))
    || '<total><ICMSTot><vNF>100.00</vNF></ICMSTot></total></infNFe></NFe>'
    || coalesce('<protNFe><infProt><cStat>' || p_cstat || '</cStat></infProt></protNFe>', '')
    || '</nfeProc>'
$$;

do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  adm uuid; sup uuid; ger uuid; forn uuid; p_gtin uuid; p_forn uuid; gtin text;
begin
  -- a loja de teste não tem CNPJ cadastrado: sem ele a importação recusa (xml_destinatario); aqui vale só dentro da transação
  update public.lojas set cnpj = '11222333000181' where id = pnz;
  insert into public.usuarios (auth_id, nome, login, perfil_id, loja_id)
  values (gen_random_uuid(), 'T Admin', 't.adm', (select id from public.perfis where codigo = 'administrador'), null) returning id into adm;
  -- supervisor: vê o estoque, mas não tem estoque.importar_xml
  insert into public.usuarios (auth_id, nome, login, perfil_id, loja_id)
  values (gen_random_uuid(), 'T Supervisor', 't.sup', (select id from public.perfis where codigo = 'supervisor_caixa'), pnz) returning id into sup;
  -- gerente: autoriza (senha local)
  insert into public.usuarios (auth_id, nome, login, perfil_id, loja_id, senha_hash)
  values (null, 'T Gerente', 't.ger', (select id from public.perfis where codigo = 'gerente'), pnz, extensions.crypt('333333', extensions.gen_salt('bf'))) returning id into ger;
  assert interno.tem_permissao(sup, 'estoque.ver') and not interno.tem_permissao(sup, 'estoque.importar_xml') and interno.tem_permissao(ger, 'estoque.importar_xml'),
    'o supervisor vê mas não importa; o gerente importa';

  perform set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where id = adm), 'role', 'authenticated')::text, true);
  gtin := public.gerar_codigo_barras();
  p_gtin := public.salvar_produto(null, jsonb_build_object('descricao', 'Teste XML por GTIN', 'custo', 2.50, 'preco_venda', 5.00, 'codigo_barras', gtin,
            'ncm', '48131000', 'csosn', '102', 'cfop', '5102'), pnz);
  p_forn := public.salvar_produto(null, jsonb_build_object('descricao', 'Teste XML por código do fornecedor', 'custo', 7.00, 'preco_venda', 15.00,
            'codigo_barras', public.gerar_codigo_barras(), 'ncm', '48131000', 'csosn', '102', 'cfop', '5102'), pnz);
  assert interno.cnpj_valido('11444777000161'), 'cnpj do teste';
  insert into public.fornecedores (razao_social, cnpj) values ('Distribuidora Teste XML', '11444777000161') returning id into forn;
  insert into public.produto_fornecedor_codigo (fornecedor_id, codigo, produto_id) values (forn, 'FORN-77', p_forn);
  insert into ctx values ('pnz', pnz::text), ('gtin', gtin), ('p_gtin', p_gtin::text), ('p_forn', p_forn::text), ('sup', sup::text), ('ger', ger::text),
    ('adm_auth', (select auth_id::text from public.usuarios where id = adm)), ('sup_auth', (select auth_id::text from public.usuarios where id = sup));
end $$;

-- 1) Leitura: como cada item foi ligado e o custo atual
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz');
  gtin text := (select v from ctx where k = 'gtin');
  xml_ text; r jsonb;
begin
  xml_ := pg_temp.nfe('11444777000161', '9001', jsonb_build_array(
    jsonb_build_object('gtin', gtin, 'cprod', 'A1', 'qtd', '3.0000', 'vun', '4.0000'),
    jsonb_build_object('cprod', 'FORN-77', 'qtd', '2.0000', 'vun', '9.0000'),
    jsonb_build_object('cprod', 'NOVO-1', 'qtd', '1.0000', 'vun', '1.5000')));
  r := public.ler_xml_compra(pnz, xml_);
  assert jsonb_array_length(r -> 'itens') = 3 and r ->> 'numero' = '9001' and (r ->> 'fornecedor_id') is not null, 'leu a nota: ' || r::text;
  assert (r -> 'itens' -> 0 ->> 'ligacao') = 'gtin' and (r -> 'itens' -> 0 ->> 'custo_atual')::numeric = 2.50, 'item 1 ligado por GTIN, custo 2,50';
  assert (r -> 'itens' -> 1 ->> 'ligacao') = 'fornecedor' and (r -> 'itens' -> 1 ->> 'custo_atual')::numeric = 7.00, 'item 2 ligado pelo código do fornecedor, custo 7,00';
  assert (r -> 'itens' -> 2 ->> 'ligacao') is null and (r -> 'itens' -> 2 -> 'custo_atual') = 'null'::jsonb and (r -> 'itens' -> 2 ->> 'produto_id') is null, 'item 3 sem ligação';
  raise notice 'ok ler_xml_compra: ligacao gtin / fornecedor / nulo e custo atual do produto ligado';

  -- NCM, CEST e origem por item; destinatário e conferências
  r := public.ler_xml_compra(pnz, pg_temp.nfe('11444777000161', '9010', jsonb_build_array(
    jsonb_build_object('cprod', 'T1', 'qtd', '1', 'vun', '1', 'ncm', '24022000', 'cest', '0200100', 'orig', '1'),
    jsonb_build_object('cprod', 'T2', 'qtd', '1', 'vun', '1'))));
  assert (r -> 'itens' -> 0 ->> 'ncm') = '24022000' and (r -> 'itens' -> 0 ->> 'cest') = '0200100' and (r -> 'itens' -> 0 ->> 'origem')::int = 1, 'NCM, CEST e origem do item 1: ' || (r -> 'itens' -> 0)::text;
  assert (r -> 'itens' -> 1 ->> 'ncm') = '48131000' and (r -> 'itens' -> 1 -> 'cest') = 'null'::jsonb and (r -> 'itens' -> 1 ->> 'origem')::int = 0, 'item 2 sem CEST';
  assert (r -> 'destinatario' ->> 'cnpj') = (select regexp_replace(cnpj, '\D', '', 'g') from public.lojas where id = pnz) and (r ->> 'destinatario_confere')::boolean
     and (r ->> 'tp_nf') = '1' and (r ->> 'cstat') = '100' and (r ->> 'autorizada')::boolean and r -> 'avisos' = '[]'::jsonb, 'nota boa, sem avisos: ' || r::text;
  -- a leitura avisa (não recusa) quando a nota não bate
  r := public.ler_xml_compra(pnz, pg_temp.nfe('11444777000161', '9011', jsonb_build_array(jsonb_build_object('cprod', 'T1', 'qtd', '1', 'vun', '1')), '11444777000161', '0', null));
  assert not (r ->> 'destinatario_confere')::boolean and not (r ->> 'autorizada')::boolean and jsonb_array_length(r -> 'avisos') = 3, 'três avisos: ' || (r -> 'avisos')::text;
  raise notice 'ok ler_xml_compra devolve NCM, CEST, origem, destinatário e avisos (destinatário, tpNF, protocolo)';
end $$;

-- 2) XML hostil
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz');
  base text := pg_temp.nfe('11444777000161', '9002', jsonb_build_array(jsonb_build_object('cprod', 'X', 'qtd', '1', 'vun', '1')));
  h text; profundo text; muitos text;
begin
  -- XXE: entidade externa lendo arquivo do servidor
  begin
    perform public.ler_xml_compra(pnz, '<?xml version="1.0"?><!DOCTYPE nfe [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>' || replace(base, '<xNome>Distribuidora Teste XML', '<xNome>&xxe;'));
    raise exception 'XXE devia ser recusado';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'xml_invalido', coalesce(h, sqlerrm);
  end;
  -- bilhão de risadas: entidade que se multiplica
  begin
    perform public.ler_xml_compra(pnz, '<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;">]>' || replace(base, '<xNome>Distribuidora Teste XML', '<xNome>&c;'));
    raise exception 'bilhão de risadas devia ser recusado';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'xml_invalido', coalesce(h, sqlerrm);
  end;
  -- DOCTYPE em maiúsculas e com espaço também
  begin
    perform public.ler_xml_compra(pnz, '<?xml version="1.0"?><! DOCTYPE x>' || base);
    raise exception 'DOCTYPE devia ser recusado';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h in ('xml_invalido'), coalesce(h, sqlerrm);
  end;
  -- tamanho máximo
  begin
    perform public.ler_xml_compra(pnz, '<a>' || repeat('x', 3000001) || '</a>');
    raise exception 'arquivo enorme devia ser recusado';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'xml_grande_demais', coalesce(h, sqlerrm);
  end;
  -- profundidade
  profundo := repeat('<n>', 40) || 'x' || repeat('</n>', 40);
  begin
    perform public.ler_xml_compra(pnz, profundo);
    raise exception 'aninhamento profundo devia ser recusado';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'xml_grande_demais', coalesce(h, sqlerrm);
  end;
  -- mais de 990 itens
  muitos := pg_temp.nfe('11444777000161', '9003', (select jsonb_agg(jsonb_build_object('cprod', 'P' || g, 'qtd', '1', 'vun', '1')) from generate_series(1, 991) g));
  begin
    perform public.ler_xml_compra(pnz, muitos);
    raise exception '991 itens devia ser recusado';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'xml_grande_demais', coalesce(h, sqlerrm);
  end;
  -- 990 itens passam (limite do layout)
  assert jsonb_array_length(public.ler_xml_compra(pnz, pg_temp.nfe('11444777000161', '9004', (select jsonb_agg(jsonb_build_object('cprod', 'P' || g, 'qtd', '1', 'vun', '1')) from generate_series(1, 990) g))) -> 'itens') = 990, '990 itens passam';
  -- valor que não é número: erro do arquivo, não do Postgres
  begin
    perform public.ler_xml_compra(pnz, pg_temp.nfe('11444777000161', '9005', jsonb_build_array(jsonb_build_object('cprod', 'X', 'qtd', 'abc', 'vun', '1'))));
    raise exception 'quantidade inválida devia ser recusada';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'xml_invalido' and sqlerrm like 'Arquivo XML inválido%', coalesce(h, sqlerrm);
  end;
  -- vazio, malformado e não-NF-e
  begin perform public.ler_xml_compra(pnz, ''); raise exception 'vazio'; exception when others then
    get stacked diagnostics h = pg_exception_hint; assert h = 'xml_invalido', coalesce(h, sqlerrm); end;
  begin perform public.ler_xml_compra(pnz, '<a><b></a>'); raise exception 'malformado'; exception when others then
    get stacked diagnostics h = pg_exception_hint; assert h = 'xml_invalido', coalesce(h, sqlerrm); end;
  begin perform public.ler_xml_compra(pnz, '<a>texto</a>'); raise exception 'não é NF-e'; exception when others then
    get stacked diagnostics h = pg_exception_hint; assert h = 'xml_nao_nfe', coalesce(h, sqlerrm); end;
  raise notice 'ok XML hostil recusado: XXE, bilhão de risadas, DOCTYPE, mais de 3 MB, mais de 25 níveis, mais de 990 itens, valor fora do formato; 990 itens passam';
end $$;

-- 3) Importar com a senha de terceiro (supervisor vê o estoque mas não importa)
select set_config('request.jwt.claims', json_build_object('sub', (select v from ctx where k = 'sup_auth'), 'role', 'authenticated')::text, true);
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz');
  ger uuid := (select v::uuid from ctx where k = 'ger');
  gtin text := (select v from ctx where k = 'gtin');
  p_gtin uuid := (select v::uuid from ctx where k = 'p_gtin');
  xml_ text; xml2 text; tok uuid; nid uuid; h text; fundo_antes integer;
begin
  xml_ := pg_temp.nfe('11444777000161', '9101', jsonb_build_array(jsonb_build_object('gtin', gtin, 'cprod', 'A1', 'qtd', '3.0000', 'vun', '4.0000')));
  fundo_antes := interno.saldo(pnz, p_gtin, 'fundo');
  -- o supervisor lê (só mostra)
  assert jsonb_array_length(public.ler_xml_compra(pnz, xml_) -> 'itens') = 1, 'quem vê o estoque lê a nota';
  -- importar sem senha: pede a senha do supervisor
  begin
    perform public.importar_xml_compra(pnz, xml_, '[]'::jsonb);
    raise exception 'devia pedir a senha';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'senha_supervisor', coalesce(h, sqlerrm);
  end;
  -- com o token do gerente: importa
  tok := public.autorizar('estoque.importar_xml', ger, '333333', 'Nota de compra 9101');
  nid := public.importar_xml_compra(pnz, xml_, '[]'::jsonb, 'fundo', null, tok);
  assert nid is not null and interno.saldo(pnz, p_gtin, 'fundo') = fundo_antes + 3, 'entrou 3 no Fundo';
  assert (select custo from public.produtos where id = p_gtin) = 4.00, 'custo atualizado para 4,00';
  assert exists (select 1 from public.autorizacoes where acao = 'estoque.importar_xml' and registro_tabela = 'notas_compra' and not direto), 'autorização de terceiro gravada';
  -- o token é de uso único: outra nota com o mesmo token não passa
  xml2 := pg_temp.nfe('11444777000161', '9102', jsonb_build_array(jsonb_build_object('gtin', gtin, 'cprod', 'A1', 'qtd', '1.0000', 'vun', '4.0000')));
  begin
    perform public.importar_xml_compra(pnz, xml2, '[]'::jsonb, 'fundo', null, tok);
    raise exception 'token gasto devia recusar';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'token_usado', coalesce(h, sqlerrm);
  end;
  -- nota de outro destinatário, que não é de saída do fornecedor ou sem protocolo: recusadas
  begin
    perform public.importar_xml_compra(pnz, pg_temp.nfe('11444777000161', '9201', jsonb_build_array(jsonb_build_object('gtin', gtin, 'cprod', 'A1', 'qtd', '1', 'vun', '4')), '11444777000161'),
      '[]'::jsonb, 'fundo', null, public.autorizar('estoque.importar_xml', ger, '333333', 'Outro destinatário'));
    raise exception 'outro destinatário devia ser recusado';
  exception when others then
    get stacked diagnostics h = pg_exception_hint; assert h = 'xml_destinatario', coalesce(h, sqlerrm);
  end;
  begin
    perform public.importar_xml_compra(pnz, pg_temp.nfe('11444777000161', '9202', jsonb_build_array(jsonb_build_object('gtin', gtin, 'cprod', 'A1', 'qtd', '1', 'vun', '4')), null, '0'),
      '[]'::jsonb, 'fundo', null, public.autorizar('estoque.importar_xml', ger, '333333', 'tpNF 0'));
    raise exception 'tpNF 0 devia ser recusado';
  exception when others then
    get stacked diagnostics h = pg_exception_hint; assert h = 'xml_tipo_nota', coalesce(h, sqlerrm);
  end;
  begin
    perform public.importar_xml_compra(pnz, pg_temp.nfe('11444777000161', '9203', jsonb_build_array(jsonb_build_object('gtin', gtin, 'cprod', 'A1', 'qtd', '1', 'vun', '4')), null, '1', null),
      '[]'::jsonb, 'fundo', null, public.autorizar('estoque.importar_xml', ger, '333333', 'Sem protocolo'));
    raise exception 'sem protocolo devia ser recusado';
  exception when others then
    get stacked diagnostics h = pg_exception_hint; assert h = 'xml_nao_autorizada', coalesce(h, sqlerrm);
  end;
  begin
    perform public.importar_xml_compra(pnz, pg_temp.nfe('11444777000161', '9204', jsonb_build_array(jsonb_build_object('gtin', gtin, 'cprod', 'A1', 'qtd', '1', 'vun', '4')), null, '1', '110'),
      '[]'::jsonb, 'fundo', null, public.autorizar('estoque.importar_xml', ger, '333333', 'Denegada'));
    raise exception 'cStat 110 (denegada) devia ser recusado';
  exception when others then
    get stacked diagnostics h = pg_exception_hint; assert h = 'xml_nao_autorizada', coalesce(h, sqlerrm);
  end;
  assert not exists (select 1 from public.notas_compra where numero in ('9201', '9202', '9203', '9204')), 'as recusadas não gravaram nota';
  -- autorizada fora do prazo (cStat 150) entra
  assert public.importar_xml_compra(pnz, pg_temp.nfe('11444777000161', '9205', jsonb_build_array(jsonb_build_object('gtin', gtin, 'cprod', 'A1', 'qtd', '1', 'vun', '4')), null, '1', '150'),
    '[]'::jsonb, 'fundo', null, public.autorizar('estoque.importar_xml', ger, '333333', 'Fora do prazo')) is not null, 'cStat 150 entra';
  raise notice 'ok importar_xml_compra recusa outro destinatário (xml_destinatario), tpNF 0 (xml_tipo_nota) e sem autorização (xml_nao_autorizada); cStat 150 entra';

  -- nota repetida continua recusada
  begin
    perform public.importar_xml_compra(pnz, xml_, '[]'::jsonb, 'fundo', null, public.autorizar('estoque.importar_xml', ger, '333333', 'Repetida'));
    raise exception 'nota repetida devia ser recusada';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'nota_repetida', coalesce(h, sqlerrm);
  end;
  raise notice 'ok importar_xml_compra com p_token: sem senha pede a do supervisor; com o token do gerente importa; token gasto e nota repetida recusados';
end $$;

-- 4) Produto novo da importação nasce fora do site
select set_config('request.jwt.claims', json_build_object('sub', (select v from ctx where k = 'adm_auth'), 'role', 'authenticated')::text, true);
do $$
declare
  pnz uuid := (select v::uuid from ctx where k = 'pnz');
  a uuid; b uuid; c uuid;
begin
  a := public.salvar_produto(null, jsonb_build_object('descricao', 'Teste importado do XML', 'custo', 3, 'preco_venda', 6, 'codigo_barras', public.gerar_codigo_barras(),
        'ncm', '48131000', 'csosn', '102', 'cfop', '5102', 'importacao_xml', true), pnz);
  b := public.salvar_produto(null, jsonb_build_object('descricao', 'Teste importado e liberado', 'custo', 3, 'preco_venda', 6, 'codigo_barras', public.gerar_codigo_barras(),
        'ncm', '48131000', 'csosn', '102', 'cfop', '5102', 'importacao_xml', true, 'visivel_site', true), pnz);
  c := public.salvar_produto(null, jsonb_build_object('descricao', 'Teste cadastro manual', 'custo', 3, 'preco_venda', 6, 'codigo_barras', public.gerar_codigo_barras(),
        'ncm', '48131000', 'csosn', '102', 'cfop', '5102'), pnz);
  assert not (select visivel_site from public.produtos where id = a), 'importado nasce fora do site';
  assert (select visivel_site from public.produtos where id = b), 'visivel_site explícito vale';
  assert (select visivel_site from public.produtos where id = c), 'cadastro manual segue visível por padrão';
  -- editar um produto não mexe na visibilidade por causa do importacao_xml
  perform public.salvar_produto(a, jsonb_build_object('descricao', 'Teste importado do XML', 'custo', 3, 'preco_venda', 7, 'importacao_xml', true), pnz);
  assert not (select visivel_site from public.produtos where id = a), 'edição mantém';
  raise notice 'ok salvar_produto: importacao_xml nasce com visivel_site = false; explícito vale; manual segue visível';
end $$;
rollback;
