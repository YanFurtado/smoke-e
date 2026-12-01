-- 0942 · loja_catalogo devolve tamanho e tipo_papel (sedas), para os filtros da E05.
-- Veio da 0242 (produtos), que roda antes de a função nascer na 0900 e quebrava a criação de um banco do zero.
-- O retorno muda: a função antiga sai e a nova entra na mesma transação.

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

do $$ begin perform interno.aplicar_grants(); end $$;
