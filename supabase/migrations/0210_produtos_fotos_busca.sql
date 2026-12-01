-- 0210 · Produtos: busca também pela marca (D03) e fotos no Storage (bucket "produtos": leitura pública, escrita com produtos.editar).

create or replace function interno.produto_busca()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.busca := interno.normalizar(new.descricao || ' ' || coalesce(new.referencia, '') || ' '
               || coalesce((select m.nome from public.marcas m where m.id = new.marca_id), ''));
  return new;
end
$$;
drop trigger if exists produtos_busca on public.produtos;
create trigger produtos_busca before insert or update of descricao, referencia, marca_id on public.produtos
  for each row execute function interno.produto_busca();

-- Renomear a marca atualiza a busca dos produtos dela.
create or replace function interno.marca_renomeada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.produtos set marca_id = marca_id where marca_id = new.id;
  return new;
end
$$;
drop trigger if exists marcas_busca on public.marcas;
create trigger marcas_busca after update of nome on public.marcas for each row execute function interno.marca_renomeada();

update public.produtos set marca_id = marca_id;  -- recalcula a busca dos existentes

-- Fotos: caminho em produtos.foto_path (ex.: '<produto_id>/foto.webp'); URL pública por src/lib/supabase/fotos.ts.
-- Só onde há Storage (o pdv_teste não tem o esquema storage).
do $do$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    execute $s$insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('produtos', 'produtos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types$s$;
    execute $s$drop policy if exists produtos_fotos_ler on storage.objects$s$;
    execute $s$drop policy if exists produtos_fotos_inserir on storage.objects$s$;
    execute $s$drop policy if exists produtos_fotos_alterar on storage.objects$s$;
    execute $s$drop policy if exists produtos_fotos_apagar on storage.objects$s$;
    -- leitura pela API (o upsert do Trocar foto precisa); a URL pública não passa por política
    execute $s$create policy produtos_fotos_ler on storage.objects for select to anon, authenticated using (bucket_id = 'produtos')$s$;
    execute $s$create policy produtos_fotos_inserir on storage.objects for insert to authenticated
  with check (bucket_id = 'produtos' and (select interno.rls_tem_permissao('produtos.editar')))$s$;
    execute $s$create policy produtos_fotos_alterar on storage.objects for update to authenticated
  using (bucket_id = 'produtos' and (select interno.rls_tem_permissao('produtos.editar')))
  with check (bucket_id = 'produtos' and (select interno.rls_tem_permissao('produtos.editar')))$s$;
    execute $s$create policy produtos_fotos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'produtos' and (select interno.rls_tem_permissao('produtos.editar')))$s$;
  end if;
end
$do$;

do $$ begin perform interno.aplicar_grants(); end $$;
