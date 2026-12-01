-- 0952: abrir_chamado valida a direção pelo perfil de quem abre; chamado_eventos guarda o histórico; meus_chamados devolve quem concluiu.
-- Precisa dos dados de teste (arthur e ana = operador, bruno e sofia = supervisor, gerente, admin.teste, faturista). Roda e desfaz.
-- DB_NAME=pdv_teste scripts/db/sql.sh supabase/tests/0009_chamados_direcao_historico.sql
begin;
set local client_min_messages = notice;
set local app.agora = '2026-11-30 10:00:00-03';

-- loga como o usuário de teste (JWT simulado)
create function pg_temp.como(p_login text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = p_login), 'role', 'authenticated')::text, true)
$$;
create function pg_temp.uid(p_login text) returns uuid language sql as $$ select id from public.usuarios where login = p_login $$;
create function pg_temp.perfil(p_codigo text) returns uuid language sql as $$ select id from public.perfis where codigo = p_codigo $$;
-- tenta abrir o chamado: devolve 'ok' ou o código estável do erro
create function pg_temp.tenta(p_quem text, p_para_usuario uuid, p_para_perfil uuid default null) returns text language plpgsql as $$
declare h text;
begin
  perform pg_temp.como(p_quem);
  perform public.abrir_chamado('Outros', 'Teste de direção', null, p_para_usuario, p_para_perfil);
  return 'ok';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return coalesce(h, sqlerrm);
end $$;

do $$
declare n_antes integer := (select count(*) from public.chamados); h text;
begin
  -- vendedor (operador de caixa): só para o supervisor
  assert pg_temp.tenta('arthur', pg_temp.uid('bruno')) = 'ok', 'vendedor → supervisor (usuário)';
  assert pg_temp.tenta('arthur', null, pg_temp.perfil('supervisor_caixa')) = 'ok', 'vendedor → supervisor (perfil)';
  assert pg_temp.tenta('arthur', pg_temp.uid('gerente')) = 'destino_nao_permitido', 'vendedor → gerente recusado';
  assert pg_temp.tenta('arthur', pg_temp.uid('admin.teste')) = 'destino_nao_permitido', 'vendedor → administrador recusado';
  assert pg_temp.tenta('arthur', pg_temp.uid('ana')) = 'destino_nao_permitido', 'vendedor → outro vendedor recusado';
  assert pg_temp.tenta('arthur', pg_temp.uid('faturista')) = 'destino_nao_permitido', 'vendedor → faturista recusado';
  assert pg_temp.tenta('arthur', null, pg_temp.perfil('gerente')) = 'destino_nao_permitido', 'vendedor → perfil gerente recusado';
  assert pg_temp.tenta('arthur', null, pg_temp.perfil('operador_caixa')) = 'destino_nao_permitido', 'vendedor → perfil vendedor recusado';
  -- usuário e perfil juntos: os dois precisam valer
  assert pg_temp.tenta('arthur', pg_temp.uid('bruno'), pg_temp.perfil('gerente')) = 'destino_nao_permitido', 'vendedor → supervisor + perfil gerente recusado';
  assert (select count(*) from public.chamados) = n_antes + 2, 'só os dois chamados válidos foram gravados';
  raise notice 'ok vendedor só abre para o supervisor (usuário ou perfil); gerente, administrador, outro vendedor e faturista recusados';

  -- supervisor: vendedor ou gerente
  assert pg_temp.tenta('bruno', pg_temp.uid('arthur')) = 'ok', 'supervisor → vendedor';
  assert pg_temp.tenta('bruno', pg_temp.uid('gerente')) = 'ok', 'supervisor → gerente';
  assert pg_temp.tenta('bruno', null, pg_temp.perfil('gerente')) = 'ok', 'supervisor → perfil gerente';
  assert pg_temp.tenta('bruno', null, pg_temp.perfil('operador_caixa')) = 'ok', 'supervisor → perfil vendedor';
  assert pg_temp.tenta('bruno', pg_temp.uid('sofia')) = 'destino_nao_permitido', 'supervisor → outro supervisor recusado';
  assert pg_temp.tenta('bruno', pg_temp.uid('admin.teste')) = 'destino_nao_permitido', 'supervisor → administrador recusado';
  assert pg_temp.tenta('bruno', pg_temp.uid('faturista')) = 'destino_nao_permitido', 'supervisor → faturista recusado';
  assert pg_temp.tenta('bruno', null, pg_temp.perfil('administrador')) = 'destino_nao_permitido', 'supervisor → perfil administrador recusado';
  raise notice 'ok supervisor abre para vendedor ou gerente; supervisor, administrador e faturista recusados';

  -- os demais perfis: qualquer destino
  assert pg_temp.tenta('gerente', pg_temp.uid('arthur')) = 'ok' and pg_temp.tenta('gerente', pg_temp.uid('bruno')) = 'ok'
     and pg_temp.tenta('gerente', pg_temp.uid('admin.teste')) = 'ok' and pg_temp.tenta('gerente', null, pg_temp.perfil('faturista')) = 'ok', 'gerente → qualquer';
  assert pg_temp.tenta('admin.teste', pg_temp.uid('arthur')) = 'ok' and pg_temp.tenta('admin.teste', pg_temp.uid('gerente')) = 'ok'
     and pg_temp.tenta('admin.teste', null, pg_temp.perfil('supervisor_caixa')) = 'ok', 'administrador → qualquer';
  assert pg_temp.tenta('faturista', pg_temp.uid('arthur')) = 'ok' and pg_temp.tenta('faturista', pg_temp.uid('gerente')) = 'ok'
     and pg_temp.tenta('faturista', null, pg_temp.perfil('administrador')) = 'ok', 'faturista → qualquer';
  raise notice 'ok gerente, administrador e faturista abrem para qualquer um';

  -- destino que não existe ou usuário inativo
  assert pg_temp.tenta('gerente', gen_random_uuid()) = 'destino_invalido', 'usuário inexistente';
  assert pg_temp.tenta('gerente', null, gen_random_uuid()) = 'destino_invalido', 'perfil inexistente';
  update public.usuarios set ativo = false where login = 'ana';
  assert pg_temp.tenta('bruno', pg_temp.uid('ana')) = 'destino_invalido', 'usuário inativo';
  update public.usuarios set ativo = true where login = 'ana';
  assert pg_temp.tenta('gerente', null, null) = 'destino_obrigatorio', 'sem destino';
  raise notice 'ok destino inexistente, inativo ou ausente recusado (destino_invalido, destino_obrigatorio)';

  -- destino diferente do autor; perfil precisa ter outro usuário ativo
  assert pg_temp.tenta('gerente', pg_temp.uid('gerente')) = 'destino_proprio', 'chamado para si mesmo';
  assert pg_temp.tenta('admin.teste', pg_temp.uid('admin.teste')) = 'destino_proprio', 'administrador para si mesmo';
  assert pg_temp.tenta('gerente', null, pg_temp.perfil('gerente')) = 'destino_invalido', 'perfil em que só o autor está ativo';
  assert pg_temp.tenta('bruno', null, pg_temp.perfil('gerente')) = 'ok', 'o mesmo perfil vale para outro autor';
  update public.usuarios set ativo = false where perfil_id = pg_temp.perfil('faturista');
  assert pg_temp.tenta('gerente', null, pg_temp.perfil('faturista')) = 'destino_invalido', 'perfil sem ninguém ativo';
  update public.usuarios set ativo = true where perfil_id = pg_temp.perfil('faturista');
  raise notice 'ok destino ativo e diferente do autor (destino_proprio, perfil sem ninguém ativo)';

  -- loja: quem é da PNZ não abre chamado em nome da LEM
  perform pg_temp.como('arthur');
  begin
    perform public.abrir_chamado('Outros', 'Loja alheia', null, pg_temp.uid('bruno'), null, (select id from public.lojas where codigo = 'LEM'));
    raise exception 'devia recusar a loja alheia';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'sem_acesso_loja', coalesce(h, sqlerrm);
  end;
  perform public.abrir_chamado('Outros', 'Loja própria', null, pg_temp.uid('bruno'), null, (select id from public.lojas where codigo = 'PNZ'));
  raise notice 'ok loja conferida (sem_acesso_loja); a própria loja passa';

  -- chamados.usar: sem a permissão, nem abre nem atualiza
  insert into public.usuario_permissoes (usuario_id, chave, permitido) values (pg_temp.uid('arthur'), 'chamados.usar', false);
  assert pg_temp.tenta('arthur', pg_temp.uid('bruno')) = 'sem_permissao', 'sem chamados.usar não abre';
  perform pg_temp.como('arthur');
  begin
    perform public.atualizar_chamado((select id from public.chamados where aberto_por = pg_temp.uid('arthur') limit 1), 'em_andamento');
    raise exception 'sem chamados.usar devia recusar';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'sem_permissao', coalesce(h, sqlerrm);
  end;
  delete from public.usuario_permissoes where usuario_id = pg_temp.uid('arthur') and chave = 'chamados.usar';
  raise notice 'ok sem chamados.usar: abrir e atualizar recusados';
end $$;

-- Histórico: abertura, resposta, andamento, conclusão e reabertura; quem concluiu em meus_chamados
do $$
declare
  cid uuid; c record; eventos jsonb; n integer; h text;
begin
  perform pg_temp.como('arthur');
  cid := public.abrir_chamado('Estoque', 'Repor sedas', 'Acabou no balcão', pg_temp.uid('bruno'));
  assert (select count(*) from public.chamado_eventos where chamado_id = cid) = 1
     and (select tipo || ':' || texto from public.chamado_eventos where chamado_id = cid) = 'abertura:Acabou no balcão', 'abertura no histórico';

  perform pg_temp.como('bruno');
  perform public.atualizar_chamado(cid, 'em_andamento', 'Vou separar agora');
  perform public.atualizar_chamado(cid, 'em_andamento');                       -- nada mudou: não grava evento
  perform public.atualizar_chamado(cid, 'em_andamento', 'Faltam 2 caixas');     -- só resposta
  perform public.atualizar_chamado(cid, 'concluido', 'Reposto');
  select * into c from public.meus_chamados('concluidos') m where m.id = cid;
  assert c.id is not null, 'o supervisor vê o chamado concluído';
  assert c.concluido_por = (select nome from public.usuarios where login = 'bruno'), 'quem concluiu: ' || coalesce(c.concluido_por, 'nulo');
  assert c.resposta = 'Reposto' and c.concluido_em = '2026-11-30 10:00:00-03'::timestamptz, 'resposta e hora do servidor';
  eventos := c.eventos;
  assert jsonb_array_length(eventos) = 4, 'quatro eventos: ' || eventos::text;
  assert (select string_agg(e ->> 'tipo', ',' order by o) from jsonb_array_elements(eventos) with ordinality t(e, o)) = 'abertura,em_andamento,resposta,concluido', 'ordem dos eventos';
  assert (eventos -> 0 ->> 'usuario') = (select nome from public.usuarios where login = 'arthur')
     and (eventos -> 3 ->> 'usuario') = (select nome from public.usuarios where login = 'bruno') and (eventos -> 3 ->> 'texto') = 'Reposto', 'quem e o quê';
  assert (eventos -> 3 ->> 'em')::timestamptz = '2026-11-30 10:00:00-03'::timestamptz, 'quando (hora do servidor)';

  -- quem abriu também vê, com o mesmo histórico
  perform pg_temp.como('arthur');
  select * into c from public.meus_chamados('concluidos') m where m.id = cid;
  assert jsonb_array_length(c.eventos) = 4 and c.concluido_por = (select nome from public.usuarios where login = 'bruno'), 'quem abriu vê histórico e quem concluiu';
  assert not exists (select 1 from public.meus_chamados('abertos') m where m.id = cid), 'concluído sai da aba abertos';

  -- outro vendedor não vê nem mexe
  perform pg_temp.como('ana');
  assert not exists (select 1 from public.meus_chamados('concluidos') m where m.id = cid), 'outro usuário não vê o chamado';
  begin
    perform public.atualizar_chamado(cid, 'aberto', 'Intrometido');
    raise exception 'devia recusar';
  exception when others then
    assert sqlerrm = 'Chamado não encontrado', sqlerrm;
  end;

  -- concluído não volta: nem a aberto, nem a em andamento; concluir de novo não troca quem concluiu
  perform pg_temp.como('arthur');
  begin
    perform public.atualizar_chamado(cid, 'aberto', 'Acabou de novo');
    raise exception 'concluído devia ficar concluído';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'chamado_concluido', coalesce(h, sqlerrm);
  end;
  begin
    perform public.atualizar_chamado(cid, 'em_andamento');
    raise exception 'concluído devia ficar concluído (andamento)';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'chamado_concluido', coalesce(h, sqlerrm);
  end;
  perform public.atualizar_chamado(cid, 'concluido', 'Obrigado!');
  select * into c from public.meus_chamados('concluidos') m where m.id = cid;
  assert c.concluido_por = (select nome from public.usuarios where login = 'bruno'), 'quem concluiu não mudou: ' || c.concluido_por;
  assert c.concluido_em = '2026-11-30 10:00:00-03'::timestamptz and c.resposta = 'Obrigado!', 'última resposta';
  assert jsonb_array_length(c.eventos) = 5 and (c.eventos -> 4 ->> 'tipo') = 'resposta' and (c.eventos -> 4 ->> 'usuario') = (select nome from public.usuarios where login = 'arthur'), 'resposta acrescentada';

  -- a resposta não sobrescreve: as anteriores continuam no histórico e a coluna antiga não é mais regravada
  assert (select resposta from public.chamados where id = cid) is null, 'chamados.resposta não é mais regravada';
  assert (select count(*) from jsonb_array_elements(c.eventos) e where e ->> 'texto' in ('Vou separar agora', 'Faltam 2 caixas', 'Reposto', 'Obrigado!')) = 4, 'as quatro respostas estão no histórico';
  raise notice 'ok histórico (abertura, em_andamento, resposta, concluido), resposta sem sobrescrever, concluído não volta, quem concluiu e visibilidade só de quem participa';
end $$;

-- RLS: a leitura direta de chamado_eventos segue a visibilidade do chamado
create temp table cx (k text primary key, v text) on commit drop;
grant all on cx to authenticated;
do $$
declare cid uuid;
begin
  perform pg_temp.como('arthur');
  cid := public.abrir_chamado('Outros', 'Chamado para RLS', 'Texto', pg_temp.uid('bruno'));
  insert into cx values ('cid', cid::text);
end $$;
set local role authenticated;
do $$
declare cid uuid := (select v::uuid from cx where k = 'cid'); n integer;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = 'bruno'), 'role', 'authenticated')::text, true);
  select count(*) into n from public.chamado_eventos where chamado_id = cid;
  assert n = 1, 'o supervisor de destino lê o histórico: ' || n;
  perform set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = 'ana'), 'role', 'authenticated')::text, true);
  select count(*) into n from public.chamado_eventos where chamado_id = cid;
  assert n = 0, 'quem não participa não lê o histórico: ' || n;
  begin
    insert into public.chamado_eventos (chamado_id, usuario_id, tipo) values (cid, (select id from public.usuarios where login = 'ana'), 'resposta');
    raise exception 'escrita direta devia ser negada';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok RLS de chamado_eventos: só quem vê o chamado lê o histórico; escrita direta negada';
end $$;
reset role;
rollback;
