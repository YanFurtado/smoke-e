-- 0996 · Senha: vale a do Auth quando o usuário tem conta no Auth com senha; senão, a senha local.
-- (Usuário de teste ou recém-criado pode ter auth_id reservado antes de a conta existir no Auth.)

create or replace function interno.senha_confere(p_usuario uuid, p_senha text)
returns boolean
language sql stable
security definer
set search_path = ''
as $$
  select case
    when p_senha is null or p_senha = '' then false
    when au.id is not null and coalesce(au.encrypted_password, '') <> '' then au.encrypted_password = extensions.crypt(p_senha, au.encrypted_password)
    when u.senha_hash is not null then u.senha_hash = extensions.crypt(p_senha, u.senha_hash)
    else false
  end
  from public.usuarios u left join auth.users au on au.id = u.auth_id
  where u.id = p_usuario
$$;

do $$ begin perform interno.aplicar_grants(); end $$;
