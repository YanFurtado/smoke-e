-- QA-01 · relógio do servidor controlável pelos testes (contrato public.agora() do pdv-banco)
-- requer: public.agora()
-- Enquanto public.agora() não existir no banco, o executor marca este arquivo como "não testável".
select plan(6);

select is(public.agora(), now(),
  'QA-01 · sem app.agora, agora() devolve now()');

set local app.agora = '2026-12-01 23:59:00-03';
select is(public.agora(), '2026-12-01 23:59:00-03'::timestamptz,
  'QA-01 · com app.agora, agora() devolve a hora marcada');
select is((public.agora() at time zone 'America/Recife')::date, '2026-12-01'::date,
  'QA-01 · 23:59 de Recife ainda é 01/12');

set local app.agora = '2026-12-02 00:00:00-03';
select is((public.agora() at time zone 'America/Recife')::date, '2026-12-02'::date,
  'QA-01 · meia-noite de Recife já é 02/12');

-- Conexão reaproveitada (PostgREST, pool): depois de um set local desfeito o valor fica '' e não NULL
set local app.agora = '';
select is(public.agora(), now(),
  'QA-01 · app.agora vazio volta para now() sem erro');

select is(pg_typeof(public.agora())::text, 'timestamp with time zone',
  'QA-01 · agora() devolve timestamptz');

select * from finish();
