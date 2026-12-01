-- 0242 · Produtos ganham `tamanho` e `tipo_papel` (sedas e atacado de sedas); o catálogo da loja devolve os dois e o cadastro grava.
--  * produtos.tamanho e produtos.tipo_papel: texto livre, até 60 caracteres, opcionais.
--  * loja_catalogo (público) devolve tamanho e tipo_papel (para os filtros da E05). O retorno muda: a função antiga sai e a nova entra.
--  * salvar_produto grava os dois (vazio vira nulo); produto_detalhe já os traz (devolve a linha inteira do produto).

alter table public.produtos add column if not exists tamanho text check (tamanho is null or char_length(tamanho) <= 60);
alter table public.produtos add column if not exists tipo_papel text check (tipo_papel is null or char_length(tipo_papel) <= 60);

drop function if exists public.loja_catalogo(text, uuid, text, uuid[], integer);
create or replace function public.loja_catalogo(p_loja text, p_categoria_id uuid default null, p_busca text default null, p_ids uuid[] default null, p_limite integer default 200)
returns table (id uuid, codigo integer, descricao text, marca text, categoria_id uuid, categoria text, unidade text, preco numeric, preco_atacado numeric,
               qtd_min_atacado integer, foto_path text, disponivel integer, destaque boolean, promocao_3por2 boolean, tamanho text, tipo_papel text)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  lid uuid := interno.loja_por_codigo(p_loja);
  b text := interno.normalizar(trim(coalesce(p_busca, '')));
begin
  return query
  select p.id, p.codigo, p.descricao, m.nome, c.id, c.nome, p.unidade, p.preco_venda, p.preco_atacado, p.qtd_min_atacado, p.foto_path,
         greatest(coalesce(s.quantidade, 0) - interno.reservado(lid, p.id), 0), p.site_destaque, p.site_promocao, p.tamanho, p.tipo_papel
  from public.produtos p
  left join public.categorias c on c.id = p.categoria_id
  left join public.marcas m on m.id = p.marca_id
  left join public.estoque_saldos s on s.produto_id = p.id and s.loja_id = lid and s.local = 'frente'
  where p.ativo and p.visivel_site and (c.id is null or (c.ativa and c.visivel_site))
    and (p_categoria_id is null or p.categoria_id = p_categoria_id)
    and (p_ids is null or p.id = any (p_ids))
    and (b = '' or p.busca like '%' || b || '%' or interno.normalizar(coalesce(m.nome, '')) like '%' || b || '%' or interno.normalizar(coalesce(c.nome, '')) like '%' || b || '%')
  order by p.site_destaque desc, p.busca
  limit least(greatest(coalesce(p_limite, 200), 1), 1000);
end
$$;
comment on function public.loja_catalogo(text, uuid, text, uuid[], integer) is 'area=loja; telas=E03,E04,E05,E06,E08,C05; situacao=pronta; Público (anon): produtos ativos e visíveis no site da loja (PNZ ou LEM) com preço, foto e disponível na Frente de loja (frente − reservado, P6). Sem custo. Traz tamanho e tipo_papel (sedas) para o filtro.';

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
  n.tamanho := nullif(trim(coalesce(n.tamanho, '')), '');
  n.tipo_papel := nullif(trim(coalesce(n.tipo_papel, '')), '');
  if length(n.tamanho) > 60 or length(n.tipo_papel) > 60 then perform interno.erro('texto_longo', 'Tamanho e tipo de papel aceitam até 60 caracteres'); end if;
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
      unidade_tributavel, visivel_site, site_destaque, site_promocao, tamanho, tipo_papel, ativo, criado_por, atualizado_por)
    values (n.descricao, n.codigo_barras, n.referencia, n.categoria_id, n.marca_id, n.unidade, n.fornecedor_id, n.custo, n.preco_venda,
      n.preco_atacado, n.qtd_min_atacado, n.desconto_max_pct, n.localizacao, n.foto_path, n.ncm, n.cest, n.cfop, n.origem, n.csosn,
      n.cst_ibscbs, n.cclass_trib, n.unidade_tributavel, n.visivel_site, n.site_destaque, n.site_promocao, n.tamanho, n.tipo_papel, coalesce(n.ativo, true), u.id, u.id)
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
    site_promocao = n.site_promocao, tamanho = n.tamanho, tipo_papel = n.tipo_papel, ativo = coalesce(n.ativo, true), atualizado_por = u.id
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
comment on function public.salvar_produto(uuid, jsonb, uuid, uuid) is 'area=estoque; telas=H08,H12; situacao=pronta; Novo ou edição. Valida descrição única, custo>0, preço>0 e >= custo, atacado <= venda, GTIN com DV e único, NCM 8 dígitos, CEST em 2402/2403. Grava histórico de preço/custo. Estoque inicial só no novo (estoque_inicial, local_inicial). Produto novo com importacao_xml = true (vindo do XML de compra) nasce com visivel_site = false, a menos que visivel_site venha na chamada. Tamanho e tipo de papel (sedas, até 60 caracteres cada) aparecem no filtro do site.';

do $$ begin perform interno.aplicar_grants(); end $$;
