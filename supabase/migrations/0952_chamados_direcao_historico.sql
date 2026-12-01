-- 0952 · Chamados (H20): direção validada no servidor e histórico de respostas.
--  * abrir_chamado confere o perfil de quem abre contra o destino (usuário e/ou perfil), em vez de confiar na tela:
--      vendedor (Operador de caixa)  → só Supervisor de caixa;
--      Supervisor de caixa           → Operador de caixa (vendedor) ou Gerente;
--      os demais perfis (Administrador, Gerente, Faturista) → qualquer destino.
--    Recusa com destino_nao_permitido; destino que não existe ou usuário inativo, com destino_invalido.
--  * chamado_eventos: histórico simples (quem, quando e o quê): abertura, resposta, em_andamento, concluido, reaberto.
--    atualizar_chamado grava um evento a cada mudança de situação ou resposta; chamados.resposta continua com a última resposta.
--  * meus_chamados devolve quem concluiu (concluido_por, nome) e o histórico (eventos). O retorno muda: a função antiga sai e a nova entra.

create table public.chamado_eventos (
  id         uuid primary key default gen_random_uuid(),
  ordem      bigint generated always as identity,   -- ordem de gravação (desempata eventos na mesma hora)
  chamado_id uuid not null references public.chamados(id) on delete cascade,
  usuario_id uuid not null references public.usuarios(id),
  tipo       text not null check (tipo in ('abertura', 'resposta', 'em_andamento', 'concluido', 'reaberto')),
  texto      text,
  criado_em  timestamptz not null default public.agora()
);
create index chamado_eventos_chamado on public.chamado_eventos (chamado_id, ordem);

-- Os chamados que já existem ganham o começo do histórico (abertura e, nos concluídos, a conclusão).
insert into public.chamado_eventos (chamado_id, usuario_id, tipo, texto, criado_em)
select c.id, c.aberto_por, 'abertura', c.descricao, c.criado_em from public.chamados c;
insert into public.chamado_eventos (chamado_id, usuario_id, tipo, texto, criado_em)
select c.id, c.concluido_por, 'concluido', c.resposta, coalesce(c.concluido_em, c.atualizado_em)
from public.chamados c where c.situacao = 'concluido' and c.concluido_por is not null;

alter table public.chamado_eventos enable row level security;
-- vê o histórico quem vê o chamado (a política de chamados filtra o exists)
create policy chamado_eventos_ler on public.chamado_eventos for select to authenticated
  using (exists (select 1 from public.chamados c where c.id = chamado_id));

-- Direção permitida: perfil de quem abre × perfil do destino (códigos de public.perfis).
create or replace function interno.chamado_destino_permitido(p_origem text, p_destino text)
returns boolean
language sql immutable
set search_path = ''
as $$
  select case p_origem
    when 'operador_caixa' then p_destino = 'supervisor_caixa'
    when 'supervisor_caixa' then p_destino in ('operador_caixa', 'gerente')
    else true end
$$;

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
  if nullif(trim(coalesce(p_titulo, '')), '') is null then perform interno.erro('titulo_obrigatorio', 'Informe o assunto'); end if;
  if nullif(trim(coalesce(p_categoria, '')), '') is null then perform interno.erro('categoria_obrigatoria', 'Escolha a categoria'); end if;
  if p_para_usuario is null and p_para_perfil is null then perform interno.erro('destino_obrigatorio', 'Escolha para quem é o chamado'); end if;

  select pf.codigo into origem from public.perfis pf where pf.id = u.perfil_id;
  if p_para_usuario is not null then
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
  end if;

  insert into public.chamados (loja_id, aberto_por, para_usuario, para_perfil, categoria, titulo, descricao)
  values (coalesce(p_loja_id, u.loja_id), u.id, p_para_usuario, p_para_perfil, trim(p_categoria), trim(p_titulo), p_descricao) returning id into rid;
  insert into public.chamado_eventos (chamado_id, usuario_id, tipo, texto) values (rid, u.id, 'abertura', nullif(trim(coalesce(p_descricao, '')), ''));
  return rid;
end
$$;
comment on function public.abrir_chamado(text, text, text, uuid, uuid, uuid) is 'area=retaguarda; telas=H20,D11; situacao=pronta; Abre chamado para um usuário ou perfil. Direção conferida no servidor pelo perfil de quem abre: vendedor (operador de caixa) → só supervisor; supervisor → vendedor ou gerente; os demais → qualquer um (destino_nao_permitido / destino_invalido). Grava a abertura no histórico.';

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
  select * into c from public.chamados where id = p_chamado_id for update;
  if not found or not (c.aberto_por = u.id or c.para_usuario = u.id or (c.para_usuario is null and c.para_perfil = u.perfil_id)) then
    perform interno.erro('chamado_inexistente', 'Chamado não encontrado');
  end if;
  if p_situacao not in ('aberto', 'em_andamento', 'concluido') then perform interno.erro('situacao_invalida', 'Situação inválida'); end if;
  update public.chamados set situacao = p_situacao, resposta = coalesce(resp, resposta),
    concluido_em = case when p_situacao = 'concluido' then public.agora() end, concluido_por = case when p_situacao = 'concluido' then u.id end
  where id = c.id;
  -- histórico: mudança de situação ou resposta nova (sem nenhuma das duas, não há o que registrar)
  tipo := case when p_situacao <> c.situacao then (case p_situacao when 'concluido' then 'concluido' when 'em_andamento' then 'em_andamento' else 'reaberto' end)
               when resp is not null then 'resposta' end;
  if tipo is not null then
    insert into public.chamado_eventos (chamado_id, usuario_id, tipo, texto) values (c.id, u.id, tipo, resp);
  end if;
end
$$;
comment on function public.atualizar_chamado(uuid, text, text) is 'area=retaguarda; telas=H20; situacao=pronta; Em andamento ou concluído, com resposta. Cada mudança de situação ou resposta nova entra no histórico (chamado_eventos); concluir grava quem concluiu.';

drop function if exists public.meus_chamados(text, date, date);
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
  select c.id, c.categoria, c.titulo, c.descricao, c.situacao, ua.nome, coalesce(up.nome, pf.nome), c.criado_em, c.concluido_em, c.resposta, uc.nome,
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
comment on function public.meus_chamados(text, date, date) is 'area=retaguarda; telas=H20,H01; situacao=pronta; retorno=Chamado; Cada usuário vê só os chamados dele (abertos e em andamento, ou concluídos no período), com quem concluiu (concluido_por) e o histórico (eventos: quem, quando e o quê).';

do $$ begin perform interno.aplicar_grants(); end $$;
