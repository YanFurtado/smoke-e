-- XX-00 · título do cartão (copie este arquivo para tests/rpc/<área>/<ID>-<assunto>.sql)
-- requer: public.funcao_que_o_teste_chama(uuid, int), public.tabela_que_o_teste_le
--
-- Regras (o executor recusa o arquivo se quebrar alguma):
--   * nada de begin/commit/rollback/end: o executor já abre a transação e desfaz no fim;
--     para esperar um erro e seguir, use savepoint / rollback to savepoint, ou throws_ok do pgTAP
--   * nada de \c, \i, \!, \gexec, dblink: tudo tem que ficar nesta conexão e nesta transação
--   * nextval() não volta no rollback: RPC que usa sequence gasta número de verdade (avise o orquestrador)
--   * cada teste com o ID do cartão no nome, um por linha "Aceite"
-- Arquivos que começam com _ não rodam.

select plan(2);

-- relógio do servidor (public.agora()) num momento fixo, no fuso da loja (-03)
set local app.agora = '2026-12-01 23:59:00-03';

-- quem está chamando (RLS): papel e claims do usuário de teste do BD-08
-- set local role authenticated;
-- set local request.jwt.claims = '{"sub": "<uuid do usuário de teste>", "role": "authenticated"}';

select ok(true, 'XX-00 · primeira linha do Aceite, com valor concreto');

select throws_ok(
  $$ select 1/0 $$,
  '22012',
  null,
  'XX-00 · segunda linha do Aceite (erro esperado, com código e mensagem)'
);

select * from finish();
