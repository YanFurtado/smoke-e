-- FS-01 · o CPF na nota acompanha a troca de cliente na NFC-e (1060) e o que o operador digitou não se perde
-- requer: public.definir_cliente_venda(uuid, uuid), public.definir_cpf_nota(uuid, text)
--
-- Dados: BD-08 (PNZ, Terminal 01, arthur). Tudo some no rollback.
select plan(9);

set local app.agora = '2026-12-03 10:00:00-03';

create temp table ctx (k text primary key, v text);
create function pg_temp.c(chave text) returns text language sql stable as $$ select v from ctx where k = chave $$;
create function pg_temp.como(p_login text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = p_login), 'role', 'authenticated')::text, true)
$$;
create function pg_temp.cpf() returns text language sql stable as $$ select cpf_na_nota from public.vendas where id = pg_temp.c('v')::uuid $$;

do $$
declare
  t1 uuid := (select id from public.terminais where loja_id = (select id from public.lojas where codigo = 'PNZ') and numero = 1);
  a uuid; b uuid; s uuid;
begin
  update public.usuarios set auth_id = gen_random_uuid(), senha_hash = extensions.crypt('111111', extensions.gen_salt('bf')) where login = 'arthur';
  update public.caixas set fechado_em = greatest(public.agora(), aberto_em) where terminal_id = t1 and fechado_em is null;
  perform pg_temp.como('arthur');
  perform public.abrir_caixa(t1, '111111', 100);
  update public.clientes set documento = null where documento in ('52998224725', '11144477735', '39053344705');
  insert into public.clientes (nome, documento) values ('FS-01 A', '52998224725') returning id into a;
  insert into public.clientes (nome, documento) values ('FS-01 B', '11144477735') returning id into b;
  insert into public.clientes (nome, telefone) values ('FS-01 sem documento', '87999990000') returning id into s;
  insert into ctx values ('a', a), ('b', b), ('s', s), ('v', public.abrir_venda(t1, 'nfce')), ('dav', null);
end $$;

select public.definir_cliente_venda(pg_temp.c('v')::uuid, pg_temp.c('a')::uuid);
select is(pg_temp.cpf(), '52998224725', 'FS-01 · F1: o documento do cadastro vai para a nota');
select public.definir_cliente_venda(pg_temp.c('v')::uuid, pg_temp.c('b')::uuid);
select is(pg_temp.cpf(), '11144477735', 'FS-01 · trocou o cliente: a nota leva o documento do segundo, não o do primeiro');
select public.definir_cliente_venda(pg_temp.c('v')::uuid, pg_temp.c('s')::uuid);
select is(pg_temp.cpf(), null, 'FS-01 · trocou por cliente sem documento: a nota fica sem documento');
select public.definir_cliente_venda(pg_temp.c('v')::uuid, pg_temp.c('a')::uuid);
select public.definir_cliente_venda(pg_temp.c('v')::uuid, null);
select is(pg_temp.cpf(), null, 'FS-01 · tirou o cliente: o documento dele sai da nota');
select public.definir_cpf_nota(pg_temp.c('v')::uuid, '390.533.447-05');
select is(pg_temp.cpf(), '39053344705', 'FS-01 · CPF digitado sem cliente');
select public.definir_cliente_venda(pg_temp.c('v')::uuid, pg_temp.c('a')::uuid);
select is(pg_temp.cpf(), '39053344705', 'FS-01 · identificou o cliente depois: o CPF digitado continua na nota');
select public.definir_cliente_venda(pg_temp.c('v')::uuid, pg_temp.c('b')::uuid);
select is(pg_temp.cpf(), '39053344705', 'FS-01 · trocou o cliente: o CPF digitado continua');
select public.definir_cpf_nota(pg_temp.c('v')::uuid, '');
select is(pg_temp.cpf(), null, 'FS-01 · "Tirar da nota" limpa o documento');
select is((select cliente_id from public.vendas where id = pg_temp.c('v')::uuid), pg_temp.c('b')::uuid, 'FS-01 · e o cliente da venda continua');

select * from finish();
