-- 0990 · Tempo real entre terminais (cartão BD-07): vendas abertas, itens, reservas, caixas e saldos no Realtime.
-- O Realtime respeita a RLS: cada terminal só recebe as linhas da loja que pode ver.
-- Canal por loja (ver src/lib/rpc/README.md): supabase.channel('loja:<loja_id>') com filtro loja_id=eq.<loja_id>.

alter table public.vendas replica identity full;
alter table public.venda_itens replica identity full;
alter table public.reservas replica identity full;
alter table public.caixas replica identity full;
alter table public.estoque_saldos replica identity full;
alter table public.pedidos_site replica identity full;

do $do$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['vendas', 'venda_itens', 'reservas', 'caixas', 'estoque_saldos', 'pedidos_site'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$do$;
