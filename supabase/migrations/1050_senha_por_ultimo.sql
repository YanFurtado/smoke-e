-- 1050 · A senha é a última conferência de autorizar e abrir_caixa (base: 1000).
-- Antes, com a senha certa, "sem_direito" ou "caixa_ja_aberto" vinham depois da conferência: o erro denunciava a senha certa e a
-- exceção desfazia o registro da tentativa. Agora tudo o que pode recusar vem antes, sem gastar tentativa.
-- Reverter: recriar as duas funções da 1000.

create or replace function public.autorizar(p_acao text, p_autorizador_id uuid, p_senha text, p_motivo text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  a public.usuarios;
  pa public.perfis;
  perm public.permissoes;
  tok uuid;
begin
  select * into perm from public.permissoes where chave = p_acao;
  if not found then perform interno.erro('acao_invalida', 'Ação de autorização desconhecida', p_acao); end if;

  select * into a from public.usuarios where id = p_autorizador_id;
  if not found then perform interno.erro('autorizador_inexistente', 'Escolha quem autoriza'); end if;
  if not a.ativo then perform interno.erro('usuario_inativo', 'Usuário inativo'); end if;

  select * into pa from public.perfis where id = a.perfil_id;
  if perm.tipo_senha = 'administrador' and not (a.principal or pa.eh_administrador) then
    perform interno.erro('sem_direito', 'Só o administrador pode autorizar esta função');
  end if;
  if perm.tipo_senha = 'supervisor' and not (a.principal or pa.eh_administrador or pa.autoriza_caixa) then
    perform interno.erro('sem_direito', 'Só Administrador, Gerente ou Supervisor de caixa podem autorizar');
  end if;
  if not interno.tem_permissao(a.id, p_acao) then
    perform interno.erro('sem_direito', 'Quem autoriza não tem permissão para esta função');
  end if;

  -- por último: depois da senha certa nada mais recusa, então o erro não denuncia que a senha estava certa
  if not interno.senha_tentar(u.id, a.id, p_senha, 'autorizar') then
    return null;  -- exceção desfaria o registro da tentativa; o wrapper vira ErroRpc('senha_incorreta')
  end if;

  insert into public.autorizacao_tokens (acao, solicitante_id, autorizador_id, motivo, expira_em)
  values (p_acao, u.id, a.id, p_motivo, public.agora() + interval '2 minutes')
  returning id into tok;
  return tok;
end
$$;

create or replace function public.abrir_caixa(p_terminal_id uuid, p_senha text, p_fundo_troco numeric default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  t public.terminais;
  fixo public.usuarios;
  cid uuid;
  fundo numeric;
begin
  select * into t from public.terminais where id = p_terminal_id for update;
  if not found or not t.ativo then perform interno.erro('terminal_inexistente', 'Terminal não encontrado'); end if;
  perform interno.exigir_loja(u.id, t.loja_id);
  if t.usuario_fixo_id is null then perform interno.erro('sem_usuario_fixo', 'Este terminal não tem usuário fixo (HOST › Usuários)'); end if;
  select * into fixo from public.usuarios where id = t.usuario_fixo_id;
  if not fixo.ativo then perform interno.erro('usuario_inativo', 'Usuário inativo'); end if;
  if not interno.tem_permissao(fixo.id, 'caixa.abrir') then perform interno.erro('sem_permissao', 'Este usuário não pode abrir caixa'); end if;
  if exists (select 1 from public.caixas where terminal_id = t.id and fechado_em is null) then
    perform interno.erro('caixa_ja_aberto', 'O caixa deste terminal já está aberto');
  end if;
  fundo := coalesce(p_fundo_troco, (select fundo_troco_sugerido from public.configuracoes where loja_id = t.loja_id), 0);
  if fundo < 0 then perform interno.erro('valor_invalido', 'O fundo de troco não pode ser negativo'); end if;
  -- por último: depois da senha certa nada mais recusa, então o erro não denuncia que a senha estava certa
  if not interno.senha_tentar(u.id, fixo.id, p_senha, 'abrir_caixa') then
    return null;  -- exceção desfaria o registro da tentativa; o wrapper vira ErroRpc('senha_incorreta')
  end if;
  insert into public.caixas (loja_id, terminal_id, usuario_id, aberto_por, fundo_troco)
  values (t.loja_id, t.id, fixo.id, u.id, round(fundo, 2)) returning id into cid;
  -- vendas que ficaram abertas no terminal (ex.: fechamento da meia-noite) passam para o caixa novo
  update public.vendas set caixa_id = cid where terminal_id = t.id and situacao = 'aberta';
  return cid;
end
$$;

do $$ begin perform interno.aplicar_grants(); end $$;
