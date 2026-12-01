-- 0853 · Segredos fiscais: conferir sem efeito colateral e registrar a autorização junto com a gravação.
--  * interno.autorizacao_usuario: o mesmo de interno.autorizacao, para quem roda como service_role e sabe de quem é a ação (p_usuario).
--  * fiscal_conferir_segredos(p_loja_id, p_acao, p_token): confere, com o JWT de quem está logado, se pode trocar o segredo
--    (fiscal.configurar direto ou token de uso único válido) SEM gastar o token e SEM gravar nada. A função de borda chama antes de cifrar.
--  * fiscal_gravar_segredos ganha p_usuario_id, p_acao e p_token: grava a autorização (autorizacoes) e o segredo numa transação só.
--    A antiga (uuid, jsonb) sai e a nova aceita as mesmas duas primeiras entradas. fiscal_autorizar_segredos continua para quem já usa.

create or replace function interno.autorizacao_usuario(
  p_usuario uuid,
  p_acao text,
  p_token uuid,
  p_registro_tabela text default null,
  p_registro_id uuid default null,
  p_detalhes jsonb default null,
  p_loja uuid default null,
  p_motivo text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios;
  t public.autorizacao_tokens;
  perm public.permissoes;
  id_aut uuid;
begin
  select * into u from public.usuarios where id = p_usuario and ativo;
  if not found then perform interno.erro('sem_cadastro', 'Usuário sem cadastro ativo no sistema'); end if;
  select * into perm from public.permissoes where chave = p_acao;
  if not found then
    perform interno.erro('acao_invalida', 'Ação de autorização desconhecida', p_acao);
  end if;

  if p_token is not null then
    select * into t from public.autorizacao_tokens where id = p_token for update;
    if not found or t.acao <> p_acao or t.solicitante_id <> u.id then
      perform interno.erro('token_invalido', 'Autorização inválida. Peça a senha de novo');
    end if;
    if t.usado_em is not null then
      perform interno.erro('token_usado', 'Esta autorização já foi usada. Peça a senha de novo');
    end if;
    if t.expira_em < public.agora() then
      perform interno.erro('token_expirado', 'A autorização expirou. Peça a senha de novo');
    end if;
    update public.autorizacao_tokens set usado_em = public.agora() where id = t.id;
    insert into public.autorizacoes (acao, usuario_id, autorizador_id, direto, token_id, loja_id, registro_tabela, registro_id, motivo, detalhes)
    values (p_acao, u.id, t.autorizador_id, false, t.id, p_loja, p_registro_tabela, p_registro_id, coalesce(p_motivo, t.motivo), p_detalhes)
    returning id into id_aut;
    return id_aut;
  end if;

  if interno.tem_permissao(u.id, p_acao) then
    insert into public.autorizacoes (acao, usuario_id, autorizador_id, direto, loja_id, registro_tabela, registro_id, motivo, detalhes)
    values (p_acao, u.id, u.id, true, p_loja, p_registro_tabela, p_registro_id, p_motivo, p_detalhes)
    returning id into id_aut;
    return id_aut;
  end if;

  if perm.tipo_senha = 'administrador' then
    perform interno.erro('senha_administrador', 'Esta função pede a senha do administrador', p_acao);
  else
    perform interno.erro('senha_supervisor', 'Esta função pede a senha do supervisor', p_acao);
  end if;
  return null;
end
$$;

create or replace function public.fiscal_conferir_segredos(p_loja_id uuid, p_acao text, p_token uuid default null)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  t public.autorizacao_tokens;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  if p_acao is null or p_acao not in ('csc', 'certificado') then perform interno.erro('acao_invalida', 'Ação desconhecida'); end if;
  if p_token is not null then
    select * into t from public.autorizacao_tokens where id = p_token;
    if not found or t.acao <> 'fiscal.configurar' or t.solicitante_id <> u.id then
      perform interno.erro('token_invalido', 'Autorização inválida. Peça a senha de novo');
    end if;
    if t.usado_em is not null then perform interno.erro('token_usado', 'Esta autorização já foi usada. Peça a senha de novo'); end if;
    if t.expira_em < public.agora() then perform interno.erro('token_expirado', 'A autorização expirou. Peça a senha de novo'); end if;
    return jsonb_build_object('ok', true, 'via', 'token', 'usuario_id', u.id, 'loja_id', p_loja_id, 'acao', p_acao);
  end if;
  if interno.tem_permissao(u.id, 'fiscal.configurar') then
    return jsonb_build_object('ok', true, 'via', 'permissao', 'usuario_id', u.id, 'loja_id', p_loja_id, 'acao', p_acao);
  end if;
  perform interno.erro('senha_administrador', 'Esta função pede a senha do administrador', 'fiscal.configurar');
  return null;
end
$$;
comment on function public.fiscal_conferir_segredos(uuid, text, uuid) is 'area=fiscal; telas=H25,fiscal-segredos; situacao=pronta; Confere (sem gastar o token e sem gravar) se quem está logado pode trocar o CSC ou o certificado: fiscal.configurar direto ou token válido. Devolve {ok, via, usuario_id} para a função de borda repassar a fiscal_gravar_segredos.';

drop function if exists public.fiscal_gravar_segredos(uuid, jsonb);
create or replace function public.fiscal_gravar_segredos(p_loja_id uuid, p_dados jsonb, p_usuario_id uuid default null, p_acao text default null, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- a autorização (quem trocou, qual segredo) é gravada junto com a troca, na mesma transação: se a gravação falhar, o token não se perde;
  -- se o usuário não pode (sem fiscal.configurar nem token válido), nada é gravado
  if p_usuario_id is not null then
    if p_acao is null or p_acao not in ('csc', 'certificado') then perform interno.erro('acao_invalida', 'Ação desconhecida'); end if;
    perform interno.autorizacao_usuario(p_usuario_id, 'fiscal.configurar', p_token, 'fiscal_segredos', null,
      jsonb_build_object('acao', p_acao), p_loja_id, 'Troca de ' || p_acao);
  end if;
  if (p_dados ? 'csc' and p_dados ->> 'csc' not like 'v1:%') or (p_dados ? 'certificado_senha' and p_dados ->> 'certificado_senha' not like 'v1:%') then
    perform interno.erro('segredo_nao_cifrado', 'CSC e senha do certificado só cifrados pelo nfe-service (v1:)');
  end if;
  insert into public.fiscal_segredos (loja_id) values (p_loja_id) on conflict (loja_id) do nothing;
  update public.fiscal_segredos set
    certificado_path  = coalesce(p_dados ->> 'certificado_path', certificado_path),
    certificado_senha = coalesce(p_dados ->> 'certificado_senha', certificado_senha),
    csc    = coalesce(p_dados ->> 'csc', csc),
    csc_id = coalesce(p_dados ->> 'csc_id', csc_id),
    atualizado_em = public.agora()
  where loja_id = p_loja_id;
  update public.fiscal_config set
    certificado_validade = coalesce((p_dados ->> 'certificado_validade')::date, certificado_validade),
    certificado_titular  = coalesce(p_dados ->> 'certificado_titular', certificado_titular),
    csc_id = coalesce(p_dados ->> 'csc_id', csc_id)
  where loja_id = p_loja_id;
end
$$;
comment on function public.fiscal_gravar_segredos(uuid, jsonb, uuid, text, uuid) is 'area=fiscal; telas=H25,servico-fiscal; situacao=pronta; Só service_role: grava certificado e CSC já cifrados (v1:); validade e titular do certificado vão para fiscal_config. Com p_usuario_id, p_acao (csc ou certificado) e p_token, registra a autorização de quem trocou na mesma transação da gravação (sem permissão nem token válido, não grava nada); sem p_usuario_id segue como antes.';

do $$ begin perform interno.aplicar_grants(); end $$;
