-- 0250 · Estoque: rastreio paginado e reservado por produto.
--  * rastrear_produto ganha p_limite (padrão 500, de 1 a 2000) e o cursor p_antes/p_antes_id (último criado_em e id da página anterior),
--    e cada linha traz `total` (movimentos que casam o filtro) para a tela saber se veio cortado. Ordem: do mais novo para o mais antigo.
--  * estoque_reservado(p_loja_id, p_produto_ids): reservado na Frente somado por produto (vendas abertas de qualquer terminal e pedidos do
--    site, P6) e o disponível já descontado, numa chamada só (o H07 não precisa ler `reservas` linha a linha).
-- O retorno de rastrear_produto muda: a função antiga sai e a nova entra na mesma transação.

drop function if exists public.rastrear_produto(uuid, uuid, date, date);
create or replace function public.rastrear_produto(
  p_produto_id uuid, p_loja_id uuid, p_de date default null, p_ate date default null,
  p_limite integer default 500, p_antes timestamptz default null, p_antes_id uuid default null
)
returns table (
  id uuid, criado_em timestamptz, tipo text, local text, quantidade integer, saldo_antes integer, saldo_depois integer,
  motivo text, observacao text, documento text, origem_tabela text, origem_id uuid, usuario text, total bigint
)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  lim integer := least(greatest(coalesce(p_limite, 500), 1), 2000);
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.exigir_permissao(u.id, 'estoque.rastrear');
  return query
  with filtrados as (
    select m.*, count(*) over () as total_geral
    from public.estoque_movimentos m
    where m.produto_id = p_produto_id and m.loja_id = p_loja_id
      and (p_de is null or interno.data_local(m.criado_em) >= p_de)
      and (p_ate is null or interno.data_local(m.criado_em) <= p_ate)
  )
  select f.id, f.criado_em, f.tipo, f.local, f.quantidade, f.saldo_antes, f.saldo_depois, f.motivo, f.observacao, f.documento,
         f.origem_tabela, f.origem_id, us.nome, f.total_geral
  from filtrados f left join public.usuarios us on us.id = f.usuario_id
  where p_antes is null or f.criado_em < p_antes or (f.criado_em = p_antes and f.id > coalesce(p_antes_id, '00000000-0000-0000-0000-000000000000'::uuid))
  order by f.criado_em desc, f.id
  limit lim;
end
$$;
comment on function public.rastrear_produto(uuid, uuid, date, date, integer, timestamptz, uuid) is 'area=estoque; telas=H11,H08; situacao=pronta; Tudo o que movimentou o produto na loja: vendas, cancelamentos, trocas, devoluções, transferências (e desfeitas), entradas, saídas, XML e estoque inicial. Paginado (p_limite, padrão 500; p_antes e p_antes_id = último criado_em e id da página anterior); `total` em cada linha diz quantos movimentos casam o filtro.';

create or replace function public.estoque_reservado(p_loja_id uuid, p_produto_ids uuid[] default null)
returns table (produto_id uuid, reservado integer, frente integer, disponivel integer)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.exigir_permissao(u.id, 'estoque.ver');
  return query
  with r as (
    select rs.produto_id, sum(rs.quantidade)::integer as reservado
    from public.reservas rs
    where rs.loja_id = p_loja_id and (p_produto_ids is null or rs.produto_id = any (p_produto_ids))
    group by rs.produto_id
  )
  select r.produto_id, r.reservado, coalesce(s.quantidade, 0), greatest(coalesce(s.quantidade, 0) - r.reservado, 0)
  from r left join public.estoque_saldos s on s.produto_id = r.produto_id and s.loja_id = p_loja_id and s.local = 'frente'
  order by r.produto_id;
end
$$;
comment on function public.estoque_reservado(uuid, uuid[]) is 'area=estoque; telas=H07,H06; situacao=pronta; Reservado na Frente somado por produto (vendas abertas de qualquer terminal e pedidos do site), com o saldo da Frente e o disponível. Só produtos com reserva; sem lista de produtos, todos da loja.';

do $$ begin perform interno.aplicar_grants(); end $$;
