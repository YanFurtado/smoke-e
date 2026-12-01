-- 0953 · Chamados: o que só a tela barrava passa a ser barrado no servidor.
--  * abrir_chamado: destino ativo e diferente do autor (usuário: destino_proprio; perfil: precisa ter outro usuário ativo, senão
--    destino_invalido) e loja conferida com exigir_loja quando p_loja_id vem na chamada.
--  * atualizar_chamado: confere chamados.usar; não sobrescreve resposta (cada resposta vai para chamado_eventos e chamados.resposta não é
--    mais regravada); chamado concluído não volta a aberto nem a em andamento (chamado_concluido) e concluir de novo não troca quem concluiu.
--  * meus_chamados: `resposta` passa a ser a última resposta do histórico (cai em chamados.resposta nos chamados antigos).

create or replace function public.abrir_chamado(p_categoria text, p_titulo text, p_descricao text default null, p_para_usuario uuid default null,
                                                p_para_perfil uuid default null, p_loja_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  origem text;
  destino text;
  rid uuid;
begin
  perform interno.exigir_permissao(u.id, 'chamados.usar');
  if p_loja_id is not null then perform interno.exigir_loja(u.id, p_loja_id); end if;
  if nullif(trim(coalesce(p_titulo, '')), '') is null then perform interno.erro('titulo_obrigatorio', 'Informe o assunto'); end if;
  if nullif(trim(coalesce(p_categoria, '')), '') is null then perform interno.erro('categoria_obrigatoria', 'Escolha a categoria'); end if;
  if p_para_usuario is null and p_para_perfil is null then perform interno.erro('destino_obrigatorio', 'Escolha para quem é o chamado'); end if;

  select pf.codigo into origem from public.perfis pf where pf.id = u.perfil_id;
  if p_para_usuario is not null then
    if p_para_usuario = u.id then perform interno.erro('destino_proprio', 'Escolha outra pessoa: o chamado não pode ser para você mesmo'); end if;
    select pf.codigo into destino from public.usuarios d join public.perfis pf on pf.id = d.perfil_id where d.id = p_para_usuario and d.ativo;
    if destino is null then perform interno.erro('destino_invalido', 'Usuário de destino não encontrado'); end if;
    if not interno.chamado_destino_permitido(origem, destino) then
      perform interno.erro('destino_nao_permitido', case origem when 'operador_caixa' then 'Vendedor só abre chamado para o supervisor'
                                                                else 'Supervisor abre chamado para vendedor ou gerente' end);
    end if;
  end if;
  if p_para_perfil is not null then
    select pf.codigo into destino from public.perfis pf where pf.id = p_para_perfil;
    if destino is null then perform interno.erro('destino_invalido', 'Perfil de destino não encontrado'); end if;
    if not interno.chamado_destino_permitido(origem, destino) then
      perform interno.erro('destino_nao_permitido', case origem when 'operador_caixa' then 'Vendedor só abre chamado para o supervisor'
                                                                else 'Supervisor abre chamado para vendedor ou gerente' end);
    end if;
    if not exists (select 1 from public.usuarios d where d.perfil_id = p_para_perfil and d.ativo and d.id <> u.id) then
      perform interno.erro('destino_invalido', 'Não há outro usuário ativo nesse perfil');
    end if;
  end if;

  insert into public.chamados (loja_id, aberto_por, para_usuario, para_perfil, categoria, titulo, descricao)
  values (coalesce(p_loja_id, u.loja_id), u.id, p_para_usuario, p_para_perfil, trim(p_categoria), trim(p_titulo), p_descricao) returning id into rid;
  insert into public.chamado_eventos (chamado_id, usuario_id, tipo, texto) values (rid, u.id, 'abertura', nullif(trim(coalesce(p_descricao, '')), ''));
  return rid;
end
$$;
comment on function public.abrir_chamado(text, text, text, uuid, uuid, uuid) is 'area=retaguarda; telas=H20,D11; situacao=pronta; Abre chamado para um usuário ou perfil. Direção conferida no servidor pelo perfil de quem abre: vendedor (operador de caixa) → só supervisor; supervisor → vendedor ou gerente; os demais → qualquer um. Destino ativo e diferente de quem abre (destino_proprio, destino_invalido, destino_nao_permitido); loja conferida (sem_acesso_loja). Grava a abertura no histórico.';

create or replace function public.atualizar_chamado(p_chamado_id uuid, p_situacao text, p_resposta text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  c public.chamados;
  resp text := nullif(trim(coalesce(p_resposta, '')), '');
  tipo text;
begin
  perform interno.exigir_permissao(u.id, 'chamados.usar');
  select * into c from public.chamados where id = p_chamado_id for update;
  if not found or not (c.aberto_por = u.id or c.para_usuario = u.id or (c.para_usuario is null and c.para_perfil = u.perfil_id)) then
    perform interno.erro('chamado_inexistente', 'Chamado não encontrado');
  end if;
  if p_situacao is null or p_situacao not in ('aberto', 'em_andamento', 'concluido') then perform interno.erro('situacao_invalida', 'Situação inválida'); end if;
  if resp is not null and length(resp) > 2000 then perform interno.erro('resposta_longa', 'A resposta passa de 2000 caracteres'); end if;
  if c.situacao = 'concluido' and p_situacao <> 'concluido' then
    perform interno.erro('chamado_concluido', 'Chamado concluído não volta a abrir: abra um chamado novo');
  end if;

  -- concluir de novo (só para acrescentar uma resposta) não troca quem concluiu nem a hora
  update public.chamados set situacao = p_situacao,
    concluido_em = case when p_situacao = 'concluido' then coalesce(c.concluido_em, public.agora()) end,
    concluido_por = case when p_situacao = 'concluido' then coalesce(c.concluido_por, u.id) end
  where id = c.id;
  -- a resposta não sobrescreve nada: vai para o histórico
  tipo := case when p_situacao <> c.situacao then (case p_situacao when 'concluido' then 'concluido' when 'em_andamento' then 'em_andamento' else 'reaberto' end)
               when resp is not null then 'resposta' end;
  if tipo is not null then
    insert into public.chamado_eventos (chamado_id, usuario_id, tipo, texto) values (c.id, u.id, tipo, resp);
  end if;
end
$$;
comment on function public.atualizar_chamado(uuid, text, text) is 'area=retaguarda; telas=H20; situacao=pronta; Em andamento ou concluído, com resposta. Exige chamados.usar e ser de quem abriu ou recebeu. A resposta e cada mudança de situação entram no histórico (chamado_eventos), sem sobrescrever. Concluído não volta (chamado_concluido); concluir grava quem concluiu.';

create or replace function public.meus_chamados(p_aba text default 'abertos', p_de date default null, p_ate date default null)
returns table (id uuid, categoria text, titulo text, descricao text, situacao text, aberto_por text, para text, criado_em timestamptz, concluido_em timestamptz,
               resposta text, concluido_por text, eventos jsonb)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  return query
  select c.id, c.categoria, c.titulo, c.descricao, c.situacao, ua.nome, coalesce(up.nome, pf.nome), c.criado_em, c.concluido_em,
         coalesce((select e.texto from public.chamado_eventos e where e.chamado_id = c.id and e.tipo <> 'abertura' and e.texto is not null
                   order by e.ordem desc limit 1), c.resposta),
         uc.nome,
         (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'tipo', e.tipo, 'texto', e.texto, 'usuario_id', e.usuario_id, 'usuario', ue.nome, 'em', e.criado_em)
                                    order by e.ordem), '[]'::jsonb)
          from public.chamado_eventos e join public.usuarios ue on ue.id = e.usuario_id where e.chamado_id = c.id)
  from public.chamados c join public.usuarios ua on ua.id = c.aberto_por
  left join public.usuarios up on up.id = c.para_usuario left join public.perfis pf on pf.id = c.para_perfil
  left join public.usuarios uc on uc.id = c.concluido_por
  where (c.aberto_por = u.id or c.para_usuario = u.id or (c.para_usuario is null and c.para_perfil = u.perfil_id))
    and case when p_aba = 'concluidos' then c.situacao = 'concluido'
               and (p_de is null or interno.data_local(c.concluido_em) >= p_de) and (p_ate is null or interno.data_local(c.concluido_em) <= p_ate)
             else c.situacao <> 'concluido' end
  order by c.criado_em desc;
end
$$;
comment on function public.meus_chamados(text, date, date) is 'area=retaguarda; telas=H20,H01; situacao=pronta; retorno=Chamado; Cada usuário vê só os chamados dele (abertos e em andamento, ou concluídos no período), com a última resposta, quem concluiu (concluido_por) e o histórico (eventos: quem, quando e o quê).';

do $$ begin perform interno.aplicar_grants(); end $$;
