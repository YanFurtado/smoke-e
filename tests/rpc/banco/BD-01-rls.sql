-- BD-01 · toda tabela com RLS ligada
-- Exemplo contra o esquema real. "Usuário de uma loja não lê a outra" entra quando o BD-08 tiver usuários de teste.
select plan(2);

select cmp_ok(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')),
  '>', 0,
  'BD-01 · o esquema public tem tabelas (o teste seguinte não passa no vazio)'
);

-- a lista das tabelas sem RLS aparece no "have" se falhar
select is(
  array(select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity order by 1),
  array[]::text[],
  'BD-01 · toda tabela do public tem RLS ligada'
);

select * from finish();
