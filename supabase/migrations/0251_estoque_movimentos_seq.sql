-- 0251 · estoque_movimentos ganha `seq` (ordem de gravação) e o rastreio ordena por ela; índice das transferências por loja e data.
--  * agora() é a hora do início da transação: duas vendas simultâneas gravam a corrente (saldo_antes → saldo_depois) fora de ordem por criado_em.
--    seq é um identity atribuído no insert, depois de mover_estoque travar o saldo, então acompanha a corrente.
--    As linhas que já existem recebem seq na ordem em que estão gravadas.
--  * rastrear_produto devolve seq e ordena por ela (mais novo primeiro); o cursor passa a ser p_antes_seq (o seq da última linha da página
--    anterior), no lugar de p_antes e p_antes_id da 0250. `total` continua em cada linha.
--  * índice em transferencias (loja_id, criado_em desc) para a lista e os quadros do H10.

alter table public.estoque_movimentos add column if not exists seq bigint generated always as identity;
create unique index if not exists estoque_movimentos_seq on public.estoque_movimentos (seq);
create index if not exists estoque_movimentos_produto_seq on public.estoque_movimentos (produto_id, loja_id, seq desc);
create index if not exists transferencias_loja_data on public.transferencias (loja_id, criado_em desc);

drop function if exists public.rastrear_produto(uuid, uuid, date, date, integer, timestamptz, uuid);
create or replace function public.rastrear_produto(
  p_produto_id uuid, p_loja_id uuid, p_de date default null, p_ate date default null,
  p_limite integer default 500, p_antes_seq bigint default null
)
returns table (
  id uuid, criado_em timestamptz, tipo text, local text, quantidade integer, saldo_antes integer, saldo_depois integer,
  motivo text, observacao text, documento text, origem_tabela text, origem_id uuid, usuario text, total bigint, seq bigint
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
         f.origem_tabela, f.origem_id, us.nome, f.total_geral, f.seq
  from filtrados f left join public.usuarios us on us.id = f.usuario_id
  where p_antes_seq is null or f.seq < p_antes_seq
  order by f.seq desc
  limit lim;
end
$$;
comment on function public.rastrear_produto(uuid, uuid, date, date, integer, bigint) is 'area=estoque; telas=H11,H08; situacao=pronta; Tudo o que movimentou o produto na loja: vendas, cancelamentos, trocas, devoluções, transferências (e desfeitas), entradas, saídas, XML e estoque inicial. Ordenado pela ordem de gravação (seq, a corrente do saldo), do mais novo para o mais antigo. Paginado (p_limite, padrão 500; p_antes_seq = seq da última linha da página anterior); `total` em cada linha diz quantos movimentos casam o filtro.';

do $$ begin perform interno.aplicar_grants(); end $$;
