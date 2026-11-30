-- QA-01 · o executor roda cada arquivo numa transação desfeita no fim
-- Não depende de nada do esquema: confere o próprio executor e documenta o contrato de public.agora().
select plan(6);

-- set local só vale dentro de uma transação: se o executor não abrisse uma, o valor não ficaria guardado
set local app.agora = '2026-12-01 23:59:00-03';
select is(current_setting('app.agora', true), '2026-12-01 23:59:00-03',
  'QA-01 · set local app.agora vale dentro do arquivo de teste');

-- now() é a hora do início da transação: igual em todos os comandos do arquivo
create temp table qa01_instante on commit drop as select now() as inicio;
select pg_sleep(0.02);
select is((select inicio from qa01_instante), now(),
  'QA-01 · o arquivo inteiro roda numa transação só');

-- Referência do contrato combinado com o pdv-banco. public.agora() deve se comportar igual.
-- Atenção ao nullif: depois de um set local desfeito, current_setting('app.agora', true) devolve '' e não NULL.
create function pg_temp.agora_referencia() returns timestamptz language sql stable as
  $$ select coalesce(nullif(current_setting('app.agora', true), '')::timestamptz, now()) $$;

select is(pg_temp.agora_referencia(), '2026-12-01 23:59:00-03'::timestamptz,
  'QA-01 · referência de agora(): com app.agora devolve a hora marcada');

-- O servidor está em UTC: a data da loja sai de "at time zone 'America/Recife'", nunca de ::date direto
select is((pg_temp.agora_referencia() at time zone 'America/Recife')::date, '2026-12-01'::date,
  'QA-01 · referência de agora(): 23:59 de Recife ainda é 01/12 no fuso da loja');

set local app.agora = '2026-12-02 00:00:00-03';
select is((pg_temp.agora_referencia() at time zone 'America/Recife')::date, '2026-12-02'::date,
  'QA-01 · referência de agora(): meia-noite de Recife já é 02/12');

set local app.agora = '';
select is(pg_temp.agora_referencia(), now(),
  'QA-01 · referência de agora(): app.agora vazio volta para now()');

select * from finish();
