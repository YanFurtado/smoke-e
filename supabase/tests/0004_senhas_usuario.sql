-- definir_senha_usuario (senha local) e usuarios_admin_preparar (função de borda usuarios-admin). Precisa dos dados de teste. Roda e desfaz.
begin;
set local client_min_messages = notice;
do $$
declare
  alvo uuid := (select id from public.usuarios where login = 'ana');
  r jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = 'arthur'))::text, true);
  begin
    perform public.definir_senha_usuario(alvo, '432165');
    raise exception 'operador não devia poder';
  exception when others then
    assert sqlerrm = 'Esta função pede a senha do administrador', sqlerrm;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = 'admin.teste'))::text, true);
  begin
    perform public.definir_senha_usuario(alvo, '12345');
    raise exception 'devia recusar curta';
  exception when others then
    assert sqlerrm = 'A senha precisa ter no mínimo 6 dígitos', sqlerrm;
  end;
  perform public.definir_senha_usuario(alvo, '432165');
  assert interno.senha_confere(alvo, '432165'), 'senha local nova';
  assert (select tem_senha from public.usuarios_senhas() where usuario_id = alvo), 'tem_senha';
  r := public.usuarios_admin_preparar('criar_conta', alvo, 'Ana.Nova@Loja.com', '123456');
  assert r ->> 'email' = 'ana.nova@loja.com', r::text;
  begin
    perform public.usuarios_admin_preparar('criar_conta', alvo, 'invalido', '123456');
    raise exception 'devia recusar e-mail';
  exception when others then
    assert sqlerrm = 'E-mail inválido', sqlerrm;
  end;
  begin
    perform public.usuarios_admin_preparar('trocar_senha_auth', alvo, null, '123456');
    raise exception 'devia recusar sem conta';
  exception when others then
    assert sqlerrm like 'Este usuário ainda não tem conta%', sqlerrm;
  end;
  raise notice 'ok definir_senha_usuario (permissão, mínimo 6, senha confere) e usuarios_admin_preparar (e-mail, sem conta)';
end $$;
rollback;
