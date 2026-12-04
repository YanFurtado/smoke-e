-- 0998 · Senha de no mínimo 6 dígitos para todos (decisão do Jean em 03/12/2026; a especificação pedia 4).
-- Vale igual para Abrir caixa, Senha do supervisor e Entrar no HOST (o Auth já exigia 6).
-- Senhas já gravadas não mudam: a regra vale na próxima troca.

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
  if length(coalesce(p_senha, '')) < 6 then
    perform interno.erro('senha_curta', 'A senha precisa ter no mínimo 6 dígitos');
  end if;
  update public.usuarios set senha_hash = extensions.crypt(p_senha, extensions.gen_salt('bf')) where id = p_usuario_id;
end
$$;
comment on function public.definir_senha_usuario(uuid, text, uuid) is 'area=acesso; telas=H19; situacao=pronta; Senha local (bcrypt, mínimo 6 dígitos) para Abrir caixa e Senha do supervisor. A conta para entrar (Auth) é criada pela função de borda usuarios-admin (criar_conta, mínimo 6 do GoTrue).';
