-- BD-09 · limite de tentativas de senha (autorizar, abrir_caixa) e trava do colaborador_entrar
-- requer: public.autorizar(text, uuid, text, text), public.abrir_caixa(uuid, text, numeric), public.colaborador_entrar(text, text, text),
--         public.tentativas_senha, interno.senha_tentar(uuid, uuid, text, text)   (migrações 1000 e 1050)
--
-- Dados: BD-08 (PNZ, Terminal 01 de arthur, supervisores bruno e gerente, admin.teste). Tudo some no rollback.
-- Relógio: app.agora fixo e deslocado a cada cenário, para um cenário não contar as falhas do outro (janela de 15 minutos).
-- A concorrência real (várias conexões ao mesmo tempo) fica em BD-09-senha-concorrente.ts.
select plan(38);

set local app.agora = '2026-12-03 10:00:00-03';

-- ───────── preâmbulo comum (cada arquivo é autossuficiente) ─────────
create temp table ctx (k text primary key, v text);
create function pg_temp.c(chave text) returns text language sql stable as $$ select v from ctx where k = chave $$;
create function pg_temp.como(p_login text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = p_login), 'role', 'authenticated')::text, true)
$$;
create function pg_temp.uid(p_login text) returns uuid language sql stable as $$ select id from public.usuarios where login = p_login $$;
-- autorizar como o wrapper vê: 'null' (senha errada), 'token' (certa) ou 'mensagem [código]' (recusa)
create function pg_temp.tentar(p_sol text, p_alvo text, p_senha text, p_acao text default 'venda.cancelar_finalizada') returns text language plpgsql as $$
declare tok uuid; m text; h text;
begin
  perform pg_temp.como(p_sol);
  tok := public.autorizar(p_acao, pg_temp.uid(p_alvo), p_senha, 'BD-09');
  return case when tok is null then 'null' else 'token' end;
exception when others then
  get stacked diagnostics m = message_text, h = pg_exception_hint;
  return m || coalesce(' [' || nullif(h, '') || ']', '');
end $$;
-- n tentativas seguidas
create function pg_temp.rodar(p_n int, p_sol text, p_alvo text, p_senha text) returns text[] language plpgsql as $$
declare r text[] := '{}';
begin
  for i in 1..p_n loop r := r || pg_temp.tentar(p_sol, p_alvo, p_senha); end loop;
  return r;
end $$;
create function pg_temp.tentar_abrir(p_sol text, p_terminal uuid, p_senha text) returns text language plpgsql as $$
declare cid uuid; m text; h text;
begin
  perform pg_temp.como(p_sol);
  cid := public.abrir_caixa(p_terminal, p_senha, 100);
  return case when cid is null then 'null' else 'caixa' end;
exception when others then
  get stacked diagnostics m = message_text, h = pg_exception_hint;
  return m || coalesce(' [' || nullif(h, '') || ']', '');
end $$;
create function pg_temp.erradas(p_sol text, p_alvo text) returns bigint language sql stable as $$
  select count(*) from public.tentativas_senha t where t.solicitante_id = pg_temp.uid(p_sol) and t.alvo_id = pg_temp.uid(p_alvo) and not t.ok
$$;
create function pg_temp.todas(p_sol text) returns bigint language sql stable as $$
  select count(*) from public.tentativas_senha t where t.solicitante_id = pg_temp.uid(p_sol)
$$;
-- roda o SQL como `authenticated` (papel da API) e devolve 'ok' ou a mensagem do erro
create function pg_temp.tenta_auth(p_sql text) returns text language plpgsql as $$
declare m text;
begin
  set local role authenticated;
  begin execute p_sql; m := 'ok'; exception when others then m := sqlerrm; end;
  reset role;
  return m;
end $$;
-- a trava (advisory lock) com essa chave está segurada por esta transação?
create function pg_temp.trava(p_chave text) returns boolean language sql stable as $$
  select exists (select 1 from pg_locks l where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.granted and l.objsubid = 1
    and l.classid::bigint = ((hashtextextended(p_chave, 0) >> 32) & 4294967295) and l.objid::bigint = (hashtextextended(p_chave, 0) & 4294967295))
$$;
-- ───────── fim do preâmbulo ─────────

do $$
declare t1 uuid := (select id from public.terminais where loja_id = (select id from public.lojas where codigo = 'PNZ') and numero = 1);
begin
  assert t1 is not null, 'dados de teste (BD-08) ausentes: rode scripts/db/semear.sh';
  -- sem conta no Auth a senha conferida é a local (senha_hash): fixa 111111 só nesta transação
  update public.usuarios set auth_id = gen_random_uuid(), senha_hash = extensions.crypt('111111', extensions.gen_salt('bf'))
   where login in ('arthur', 'ana', 'beatriz', 'diego', 'faturista', 'bruno', 'sofia', 'gerente', 'admin.teste');
  update public.colaboradores set pin_hash = extensions.crypt('1357', extensions.gen_salt('bf'))
   where slug = 'carla' and loja_id = (select id from public.lojas where codigo = 'PNZ');
  insert into ctx values ('t1', t1);
end $$;

-- ───────── A · 5 erros do par bloqueiam; o bloqueio não confere a senha; é só do par; passa em 15 minutos ─────────
select is(pg_temp.rodar(5, 'arthur', 'bruno', '000000'), array['null', 'null', 'null', 'null', 'null'],
  'BD-09 · autorizar com senha errada não lança exceção: devolve null (cinco vezes)');
select is(pg_temp.erradas('arthur', 'bruno'), 5::bigint, 'BD-09 · as 5 tentativas erradas ficaram gravadas (a recusa não desfez o registro)');
select is(pg_temp.tentar('arthur', 'bruno', '111111'), 'Muitas tentativas. Aguarde 15 minutos [muitas_tentativas]',
  'BD-09 · a 6ª tentativa, mesmo com a senha CERTA, é bloqueada: "Muitas tentativas. Aguarde 15 minutos"');
select is(pg_temp.todas('arthur'), 5::bigint, 'BD-09 · o bloqueio não confere a senha nem grava tentativa nova (nenhum acerto registrado)');
select is(pg_temp.tentar('ana', 'bruno', '111111'), 'token',
  'BD-09 · outro operador autoriza com o mesmo supervisor: o bloqueio é do par (solicitante, alvo), não do supervisor');
select is(pg_temp.tentar('arthur', 'gerente', '111111'), 'token',
  'BD-09 · o operador bloqueado num supervisor ainda autoriza com outro (5 erros < 10 do solicitante)');
set local app.agora = '2026-12-03 10:15:01-03';
select is(pg_temp.tentar('arthur', 'bruno', '111111'), 'token', 'BD-09 · passados 15 minutos das tentativas erradas, volta a conferir a senha');

-- ───────── B · o acerto zera só o par ─────────
set local app.agora = '2026-12-03 11:00:00-03';
select is(pg_temp.rodar(4, 'ana', 'gerente', '000000'), array['null', 'null', 'null', 'null'], 'BD-09 · 4 erros: ainda não bloqueia');
select is(pg_temp.tentar('ana', 'gerente', '111111'), 'token', 'BD-09 · o acerto depois de 4 erros devolve o token');
select is(pg_temp.rodar(4, 'ana', 'gerente', '000000'), array['null', 'null', 'null', 'null'], 'BD-09 · depois do acerto o par recomeça do zero: mais 4 erros passam');
select is(pg_temp.tentar('ana', 'gerente', '111111'), 'token',
  'BD-09 · 8 erros no total, só 4 desde o acerto: a senha certa ainda passa (o acerto zerou o par)');

-- ───────── C · espalhar entre alvos não adianta: 10 erros bloqueiam o solicitante em qualquer alvo ─────────
set local app.agora = '2026-12-03 12:00:00-03';
select is(pg_temp.rodar(5, 'beatriz', 'bruno', '000000') || pg_temp.rodar(5, 'beatriz', 'sofia', '000000'),
  array['null', 'null', 'null', 'null', 'null', 'null', 'null', 'null', 'null', 'null'], 'BD-09 · 5 erros em cada um de dois supervisores (10 no total) passam gravando');
select is(pg_temp.tentar('beatriz', 'gerente', '111111'), 'Muitas tentativas. Aguarde 15 minutos [muitas_tentativas]',
  'BD-09 · o 11º, num terceiro alvo e com a senha certa, é bloqueado: o limite também conta por solicitante');
select is(pg_temp.todas('beatriz'), 10::bigint, 'BD-09 · o bloqueio por solicitante não gravou nada');
select is(pg_temp.tentar('diego', 'gerente', '111111'), 'token', 'BD-09 · o bloqueio de um operador não atinge os outros');

-- ───────── D · teto por alvo: o administrador não sai do ar para quem não errou ─────────
set local app.agora = '2026-12-03 14:00:00-03';
insert into public.tentativas_senha (solicitante_id, alvo_id, ok, origem)
select pg_temp.uid(x.login), pg_temp.uid('admin.teste'), false, 'autorizar'
from (values ('arthur', 5), ('ana', 5), ('bruno', 5), ('beatriz', 5), ('diego', 5), ('faturista', 4)) x(login, n), generate_series(1, 5) g
where g <= x.n;
select is((select count(*) from public.tentativas_senha t where t.alvo_id = pg_temp.uid('admin.teste') and not t.ok), 29::bigint,
  'BD-09 · preparo do teto por alvo: 29 erros de vários operadores contra o administrador');
select is(pg_temp.tentar('sofia', 'admin.teste', '000000'), 'null', 'BD-09 · o 30º erro contra o administrador (de quem ainda não tinha errado) é gravado');
select is(pg_temp.tentar('sofia', 'admin.teste', '111111'), 'Muitas tentativas. Aguarde 15 minutos [muitas_tentativas]',
  'BD-09 · com o teto de 30 estourado, quem já errou contra o administrador (1 erro) fica bloqueado');
select is(pg_temp.tentar('faturista', 'admin.teste', '111111'), 'Muitas tentativas. Aguarde 15 minutos [muitas_tentativas]',
  'BD-09 · idem para quem errou 4 vezes (abaixo do limite do par)');
select is(pg_temp.tentar('gerente', 'admin.teste', '111111'), 'token',
  'BD-09 · quem não errou contra o administrador segue autorizando com ele: ninguém tira o administrador do ar para todos');
set local app.agora = '2026-12-03 14:15:01-03';
select is(pg_temp.tentar('faturista', 'admin.teste', '111111'), 'token', 'BD-09 · passados 15 minutos, o bloqueio do teto some');

-- ───────── E · abrir_caixa e autorizar somam no mesmo contador ─────────
set local app.agora = '2026-12-03 16:00:00-03';
-- terminal novo, de um supervisor (o alvo precisa poder abrir caixa E autorizar; o Terminal 01 pode estar com o caixa aberto)
with novo as (
  insert into public.terminais (loja_id, numero, serie_nfce, usuario_fixo_id)
  select id, 97, 97, pg_temp.uid('gerente') from public.lojas where codigo = 'PNZ' returning id
) insert into ctx select 't97', id from novo;
select is((select array_agg(pg_temp.tentar_abrir('admin.teste', pg_temp.c('t97')::uuid, '000000')) from generate_series(1, 3)),
  array['null', 'null', 'null'], 'BD-09 · abrir_caixa com senha errada devolve null (não lança exceção)');
select is(pg_temp.rodar(2, 'admin.teste', 'gerente', '000000'), array['null', 'null'], 'BD-09 · autorizar contra o mesmo usuário soma no mesmo contador (3 + 2)');
select is(pg_temp.tentar_abrir('admin.teste', pg_temp.c('t97')::uuid, '111111'), 'Muitas tentativas. Aguarde 15 minutos [muitas_tentativas]',
  'BD-09 · o 6º no abrir_caixa, com a senha certa, é bloqueado');
select is(pg_temp.tentar('admin.teste', 'gerente', '111111'), 'Muitas tentativas. Aguarde 15 minutos [muitas_tentativas]', 'BD-09 · e o autorizar do mesmo par também');

-- ───────── E2 · a recusa vem antes da senha (1050): não denuncia a senha certa e não gasta tentativa ─────────
set local app.agora = '2026-12-03 17:00:00-03';
select is(pg_temp.tentar('diego', 'arthur', '111111'), pg_temp.tentar('diego', 'arthur', '000000'),
  'BD-09 · alvo sem direito de autorizar: a resposta é a mesma com a senha certa e com a errada');
select is(pg_temp.erradas('diego', 'arthur'), 0::bigint, 'BD-09 · e a senha errada contra esse alvo não gravou tentativa');
select is(pg_temp.tentar_abrir('ana', pg_temp.c('t97')::uuid, '111111'), 'caixa', 'BD-09 · o caixa do terminal novo abre com a senha certa');
select is(pg_temp.tentar_abrir('ana', pg_temp.c('t97')::uuid, '111111'), pg_temp.tentar_abrir('ana', pg_temp.c('t97')::uuid, '000000'),
  'BD-09 · caixa já aberto: a resposta é a mesma com a senha certa e com a errada');
select is(pg_temp.erradas('ana', 'gerente'), 8::bigint, 'BD-09 · e o caixa já aberto não gravou erro novo (seguem os 8 do cenário B)');

-- ───────── F · senha em branco não é tentativa ─────────
set local app.agora = '2026-12-03 18:00:00-03';
select is(array[pg_temp.tentar('diego', 'bruno', ''), pg_temp.tentar('diego', 'bruno', null)], array['null', 'null'],
  'BD-09 · senha em branco ou nula devolve null (senha incorreta) sem exceção');
select is(pg_temp.erradas('diego', 'bruno'), 0::bigint, 'BD-09 · senha em branco não gasta o limite');

-- ───────── G · a tabela e a função são privadas ─────────
select is(pg_temp.tenta_auth('select count(*) from public.tentativas_senha'), 'permission denied for table tentativas_senha',
  'BD-09 · o cliente (authenticated) não lê tentativas_senha');
select is(pg_temp.tenta_auth(format('select interno.senha_tentar(%L, %L, ''x'', ''autorizar'')', pg_temp.uid('ana'), pg_temp.uid('bruno'))),
  'permission denied for function senha_tentar', 'BD-09 · o cliente não chama interno.senha_tentar');

-- ───────── H · colaborador_entrar: trava por colaborador antes de contar as falhas ─────────
set local app.agora = '2026-12-03 20:00:00-03';
select is((select array_agg(erro) from (select (public.colaborador_entrar('PNZ', 'carla', '0000')).erro from generate_series(1, 5)) x),
  array['PIN incorreto', 'PIN incorreto', 'PIN incorreto', 'PIN incorreto', 'PIN incorreto'], 'BD-09 · colaborador_entrar: 5 PINs errados seguem respondendo "PIN incorreto"');
select is((public.colaborador_entrar('PNZ', 'carla', '1357')).erro, 'Muitas tentativas. Aguarde 15 minutos',
  'BD-09 · colaborador_entrar: o 6º, com o PIN certo, é bloqueado');
select ok(pg_temp.trava('colaborador_entrar:' || (select id::text from public.colaboradores where slug = 'carla' and loja_id = (select id from public.lojas where codigo = 'PNZ'))),
  'BD-09 · colaborador_entrar segura a trava do colaborador até o fim da transação (tentativas simultâneas contam uma por vez)');
set local app.agora = '2026-12-03 20:15:01-03';
select ok((public.colaborador_entrar('PNZ', 'carla', '1357')).sessao is not null, 'BD-09 · colaborador_entrar: passados 15 minutos, o PIN certo entra');

select * from finish();
