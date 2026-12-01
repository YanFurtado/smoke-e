-- 0997 · Senhas de usuário (pedido do H19).
--  * definir_senha_usuario: senha local (bcrypt), mínimo 4 dígitos. Vale para Abrir caixa e Senha do supervisor enquanto
--    o usuário não tem conta no Auth (0996). Não escreve em auth.users.
--  * usuarios_admin_preparar: a função de borda usuarios-admin chama com o JWT de quem está logado; confere usuarios.gerenciar
--    (ou o token) e devolve o que ela precisa. Depois, com a service role, ela cria/atualiza a conta no Auth e chama
--    usuarios_admin_ligar_conta (só service_role) para gravar auth_id e e-mail.
--  * usuarios_senhas: tem conta no Auth / tem senha local, sem expor hash.

create or replace function public.definir_senha_usuario(p_usuario_id uuid, p_senha text, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform interno.autorizacao('usuarios.gerenciar', p_token, 'usuarios', p_usuario_id);
  if not exists (select 1 from public.usuarios where id = p_usuario_id) then
    perform interno.erro('usuario_inexistente', 'Usuário não encontrado');
  end if;
  if length(coalesce(p_senha, '')) < 4 then
    perform interno.erro('senha_curta', 'A senha precisa ter no mínimo 4 dígitos');
  end if;
  update public.usuarios set senha_hash = extensions.crypt(p_senha, extensions.gen_salt('bf')) where id = p_usuario_id;
end
$$;
comment on function public.definir_senha_usuario(uuid, text, uuid) is 'area=acesso; telas=H19; situacao=pronta; Senha local (bcrypt, mínimo 4 dígitos) para Abrir caixa e Senha do supervisor. A conta para entrar (Auth) é criada pela função de borda usuarios-admin (criar_conta, mínimo 6 do GoTrue).';

create or replace function public.usuarios_admin_preparar(p_acao text, p_usuario_id uuid, p_email text default null, p_senha text default null, p_token uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  alvo public.usuarios;
  v_email text := lower(trim(coalesce(p_email, '')));
begin
  if p_acao not in ('criar_conta', 'trocar_senha_auth') then perform interno.erro('acao_invalida', 'Ação desconhecida'); end if;
  perform interno.autorizacao('usuarios.gerenciar', p_token, 'usuarios', p_usuario_id, jsonb_build_object('acao', p_acao));
  select * into alvo from public.usuarios where id = p_usuario_id;
  if not found then perform interno.erro('usuario_inexistente', 'Usuário não encontrado'); end if;
  if length(coalesce(p_senha, '')) < 6 then
    perform interno.erro('senha_curta', 'Para entrar no sistema a senha precisa ter no mínimo 6 caracteres');
  end if;
  if p_acao = 'criar_conta' then
    if alvo.auth_id is not null and exists (select 1 from auth.users au where au.id = alvo.auth_id) then
      perform interno.erro('ja_tem_conta', 'Este usuário já tem conta para entrar');
    end if;
    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then perform interno.erro('email_invalido', 'E-mail inválido'); end if;
    if exists (select 1 from public.usuarios x where lower(x.email) = v_email and x.id <> alvo.id)
       or exists (select 1 from auth.users au where lower(au.email) = v_email) then
      perform interno.erro('email_repetido', 'Este e-mail já é usado por outra conta');
    end if;
    return jsonb_build_object('usuario_id', alvo.id, 'email', v_email, 'nome', alvo.nome);
  end if;
  if alvo.auth_id is null or not exists (select 1 from auth.users au where au.id = alvo.auth_id) then
    perform interno.erro('sem_conta', 'Este usuário ainda não tem conta para entrar: crie a conta');
  end if;
  return jsonb_build_object('usuario_id', alvo.id, 'auth_id', alvo.auth_id);
end
$$;
comment on function public.usuarios_admin_preparar(text, uuid, text, text, uuid) is 'area=acesso; telas=H19,usuarios-admin; situacao=pronta; Chamada pela função de borda usuarios-admin com o JWT de quem está logado: confere usuarios.gerenciar (ou token), usuário, e-mail e senha (mínimo 6 do GoTrue).';

create or replace function public.usuarios_admin_ligar_conta(p_usuario_id uuid, p_auth_id uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.usuarios set auth_id = p_auth_id, email = lower(trim(p_email)) where id = p_usuario_id;
  if not found then perform interno.erro('usuario_inexistente', 'Usuário não encontrado'); end if;
end
$$;
comment on function public.usuarios_admin_ligar_conta(uuid, uuid, text) is 'area=acesso; telas=usuarios-admin; situacao=pronta; Só service_role: liga a conta criada no Auth ao usuário (auth_id e e-mail).';

create or replace function public.usuarios_senhas()
returns table (usuario_id uuid, tem_conta boolean, tem_senha boolean)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_permissao(u.id, 'usuarios.gerenciar');
  return query
  select x.id, exists (select 1 from auth.users au where au.id = x.auth_id),
         x.senha_hash is not null or exists (select 1 from auth.users au where au.id = x.auth_id and coalesce(au.encrypted_password, '') <> '')
  from public.usuarios x;
end
$$;
comment on function public.usuarios_senhas() is 'area=acesso; telas=H19; situacao=pronta; Por usuário: tem conta no Auth (entra no sistema) e tem senha (Abrir caixa/autorizar). Sem expor hash.';

insert into interno.rpc_acesso (nome, nivel) values ('usuarios_admin_ligar_conta', 'servico')
on conflict (nome) do update set nivel = excluded.nivel;

do $$ begin perform interno.aplicar_grants(); end $$;
