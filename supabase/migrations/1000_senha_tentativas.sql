-- 1000 · Senha: limite de tentativas em autorizar e abrir_caixa, e trava em colaborador_entrar.
--
-- Problema: autorizar (senha de quem autoriza) e abrir_caixa (senha do usuário fixo do terminal) conferem a senha pelo
-- interno.senha_confere, inclusive a do Auth, sem limite. Um operador logado podia testar senhas por script. A recusa era uma
-- exceção (raise), e a exceção desfaz a transação inteira: uma tentativa gravada antes da recusa sumiria junto.
--
-- Desenho:
--  * Senha errada NÃO lança exceção: a RPC grava a tentativa e devolve NULL (uuid nulo). O wrapper de src/lib/rpc converte
--    NULL em ErroRpc('senha_incorreta', ...) com o texto de sempre ("Senha incorreta" / "Senha do administrador incorreta"), e as
--    telas não mudam. Quem chamar a RPC direto e passar o NULL adiante recebe "pede a senha do supervisor" (falha fechada).
--  * Bloqueio ('muitas_tentativas', "Muitas tentativas. Aguarde 15 minutos") SIM é exceção: nada precisa ser gravado nesse caso, e a
--    resposta durante o bloqueio não confere a senha (não serve de oráculo nem gasta bcrypt).
--  * Três contadores na janela deslizante de 15 minutos (interno.senha_tentar):
--      1. par (solicitante, alvo): 5 erros desde o último acerto do par. O acerto zera só o par. Zerar o contador do solicitante
--         inteiro permitiria driblar o limite alternando acerto (de quem ele conhece a senha, ou a própria) e erro;
--      2. solicitante: 10 erros em qualquer alvo, o acerto não zera. É o que impede espalhar tentativas entre alvos;
--      3. teto por alvo: 30 erros somados de todos os solicitantes. Com o teto estourado, ficam bloqueados só os solicitantes que
--         já erraram contra esse alvo na janela; quem não errou segue normal. Assim um operador (ou vários) não bloqueia o
--         administrador para os outros, e o total de palpites contra um alvo fica em 30 + (número de contas) a cada 15 minutos.
--    Bloqueio por alvo puro (5 erros de qualquer um) foi descartado: qualquer operador logado tiraria o administrador do ar.
--  * Trava por advisory lock (solicitante, depois alvo, sempre nessa ordem: sem espera circular), segurada até o fim da transação:
--    tentativas simultâneas contam uma por vez e não furam o limite. A ordem dos acertos usa o id da tentativa (gerado dentro da
--    trava), não a hora (agora() é a hora de início da transação).
--  * Senha em branco não é tentativa (a tela não deixa enviar; não vale gastar o limite).
--  * Acerto só zera o par se a RPC termina bem: se ela recusar depois (sem_direito, caixa_ja_aberto, ...), a transação desfaz o
--    registro do acerto. É o lado seguro: o contador não zera por acaso.
--  * interno.senha_confere continua sendo só a conferência; o único chamador de RPC é interno.senha_tentar.
--
-- Locais que chamavam senha_confere (todos passam pelo limite agora): public.autorizar (0100), public.abrir_caixa (0400).
-- (supabase/tests/0004 chama senha_confere direto, só para checar a senha local.) colaborador_entrar usa PIN e tem tabela própria.
--
-- Reverter: restaurar autorizar (0100), abrir_caixa (0400) e colaborador_entrar (0900) e depois
--   drop function interno.senha_tentar(uuid, uuid, text, text); drop table public.tentativas_senha;
--   delete from interno.tabelas_privadas where tabela = 'tentativas_senha';

create table public.tentativas_senha (
  id             bigint generated always as identity primary key,
  solicitante_id uuid not null references public.usuarios(id) on delete cascade,
  alvo_id        uuid not null references public.usuarios(id) on delete cascade,
  ok             boolean not null,
  origem         text not null check (origem in ('autorizar', 'abrir_caixa')),
  criado_em      timestamptz not null default public.agora()
);
create index tentativas_senha_solicitante on public.tentativas_senha (solicitante_id, criado_em desc);
create index tentativas_senha_alvo on public.tentativas_senha (alvo_id, criado_em desc);
comment on table public.tentativas_senha is 'Tentativas de senha de outro usuário (autorizar e abrir_caixa), com o resultado. Privada: sem política, só as funções do banco leem e gravam.';
alter table public.tentativas_senha enable row level security; -- sem política: ninguém lê pelo cliente
insert into interno.tabelas_privadas values ('tentativas_senha') on conflict do nothing;

-- Confere a senha do alvo respeitando o limite. true = certa; false = errada ou em branco (a tentativa fica gravada); exceção
-- 'muitas_tentativas' = bloqueado (sem conferir a senha).
create or replace function interno.senha_tentar(p_solicitante uuid, p_alvo uuid, p_senha text, p_origem text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  agora timestamptz := public.agora();
  janela timestamptz := agora - interval '15 minutes';
  ult_acerto bigint;
  falhas_par integer;
  falhas_solicitante integer;
  falhas_alvo integer;
  falhas_minhas_no_alvo integer;
  certa boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('senha:solicitante:' || p_solicitante::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('senha:alvo:' || p_alvo::text, 0));

  select coalesce(max(t.id), 0) into ult_acerto
  from public.tentativas_senha t where t.solicitante_id = p_solicitante and t.alvo_id = p_alvo and t.ok;
  select count(*) into falhas_par
  from public.tentativas_senha t
  where t.solicitante_id = p_solicitante and t.alvo_id = p_alvo and not t.ok and t.id > ult_acerto and t.criado_em > janela;
  select count(*) into falhas_solicitante
  from public.tentativas_senha t where t.solicitante_id = p_solicitante and not t.ok and t.criado_em > janela;
  select count(*), count(*) filter (where t.solicitante_id = p_solicitante) into falhas_alvo, falhas_minhas_no_alvo
  from public.tentativas_senha t where t.alvo_id = p_alvo and not t.ok and t.criado_em > janela;

  if falhas_par >= 5 or falhas_solicitante >= 10 or (falhas_alvo >= 30 and falhas_minhas_no_alvo > 0) then
    perform interno.erro('muitas_tentativas', 'Muitas tentativas. Aguarde 15 minutos');
  end if;

  if nullif(p_senha, '') is null then return false; end if;

  certa := coalesce(interno.senha_confere(p_alvo, p_senha), false);
  insert into public.tentativas_senha (solicitante_id, alvo_id, ok, origem) values (p_solicitante, p_alvo, certa, p_origem);
  delete from public.tentativas_senha t where t.solicitante_id = p_solicitante and t.criado_em < agora - interval '90 days';
  return certa;
end
$$;

-- autorizar: senha errada devolve null (a tentativa fica gravada). O resto é igual ao da 0100.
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

  if not interno.senha_tentar(u.id, a.id, p_senha, 'autorizar') then
    return null;  -- exceção desfaria o registro da tentativa; o wrapper vira ErroRpc('senha_incorreta')
  end if;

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

  insert into public.autorizacao_tokens (acao, solicitante_id, autorizador_id, motivo, expira_em)
  values (p_acao, u.id, a.id, p_motivo, public.agora() + interval '2 minutes')
  returning id into tok;
  return tok;
end
$$;
comment on function public.autorizar(text, uuid, text, text) is 'area=acesso; telas=D09,D12,D17,D21,H03,H05,H10,H15,N06; situacao=pronta; Confere a senha de quem autoriza e devolve um token de uso único válido por 2 minutos. Senha errada devolve null e grava a tentativa (o wrapper vira ErroRpc senha_incorreta). 5 erros em 15 min por par solicitante e autorizador, 10 por solicitante ou o teto por autorizador bloqueiam com muitas_tentativas (sem conferir a senha).';

-- abrir_caixa: senha errada devolve null (a tentativa fica gravada). O resto é igual ao da 0400.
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
  if not interno.senha_tentar(u.id, fixo.id, p_senha, 'abrir_caixa') then
    return null;  -- exceção desfaria o registro da tentativa; o wrapper vira ErroRpc('senha_incorreta')
  end if;
  if not interno.tem_permissao(fixo.id, 'caixa.abrir') then perform interno.erro('sem_permissao', 'Este usuário não pode abrir caixa'); end if;
  if exists (select 1 from public.caixas where terminal_id = t.id and fechado_em is null) then
    perform interno.erro('caixa_ja_aberto', 'O caixa deste terminal já está aberto');
  end if;
  fundo := coalesce(p_fundo_troco, (select fundo_troco_sugerido from public.configuracoes where loja_id = t.loja_id), 0);
  if fundo < 0 then perform interno.erro('valor_invalido', 'O fundo de troco não pode ser negativo'); end if;
  insert into public.caixas (loja_id, terminal_id, usuario_id, aberto_por, fundo_troco)
  values (t.loja_id, t.id, fixo.id, u.id, round(fundo, 2)) returning id into cid;
  -- vendas que ficaram abertas no terminal (ex.: fechamento da meia-noite) passam para o caixa novo
  update public.vendas set caixa_id = cid where terminal_id = t.id and situacao = 'aberta';
  return cid;
end
$$;
comment on function public.abrir_caixa(uuid, text, numeric) is 'area=caixa; telas=D01,D23; situacao=pronta; Abre o caixa do usuário fixo do terminal conferindo a senha dele ("Usuário inativo"). Senha errada devolve null e grava a tentativa (o wrapper vira ErroRpc senha_incorreta, "Senha incorreta"). Mesmo limite de tentativas do autorizar (muitas_tentativas). Fundo de troco: o informado ou o sugerido em Regras do caixa.';

-- colaborador_entrar: trava por colaborador antes de contar as falhas (tentativas simultâneas furavam o limite de 5).
-- O resto é igual ao da 0900: o erro vem no campo erro (não em exceção) para a tentativa ficar gravada.
create or replace function public.colaborador_entrar(p_loja text, p_colaborador text, p_pin text)
returns table (sessao uuid, expira_em timestamptz, colaborador_id uuid, nome text, loja text, slug text, erro text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  lid uuid := interno.loja_por_codigo(p_loja);
  c public.colaboradores;
  falhas integer;
  sid uuid;
  exp timestamptz := public.agora() + interval '12 hours';
begin
  select * into c from public.colaboradores co where co.loja_id = lid and co.slug = lower(trim(coalesce(p_colaborador, ''))) and co.ativo;
  if c.id is null then
    return query select null::uuid, null::timestamptz, null::uuid, null::text, null::text, null::text, 'PIN incorreto'::text; return;
  end if;
  -- uma tentativa por vez por colaborador, até o fim da transação: quem espera enxerga as falhas já gravadas pela anterior
  perform pg_advisory_xact_lock(hashtextextended('colaborador_entrar:' || c.id::text, 0));
  select count(*) into falhas from public.colaborador_tentativas t
  where t.colaborador_id = c.id and not t.ok and t.criado_em > public.agora() - interval '15 minutes'
    and t.criado_em > coalesce((select max(t2.criado_em) from public.colaborador_tentativas t2 where t2.colaborador_id = c.id and t2.ok), '-infinity');
  if falhas >= 5 then
    return query select null::uuid, null::timestamptz, null::uuid, null::text, null::text, null::text, 'Muitas tentativas. Aguarde 15 minutos'::text; return;
  end if;
  if c.pin_hash <> extensions.crypt(coalesce(p_pin, ''), c.pin_hash) then
    insert into public.colaborador_tentativas (colaborador_id, ok) values (c.id, false);
    return query select null::uuid, null::timestamptz, null::uuid, null::text, null::text, null::text, 'PIN incorreto'::text; return;
  end if;
  insert into public.colaborador_tentativas (colaborador_id, ok) values (c.id, true);
  insert into public.colaborador_sessoes (colaborador_id, expira_em) values (c.id, exp) returning id into sid;
  return query select sid, exp, c.id, c.nome, upper(p_loja), c.slug, null::text;
end
$$;
comment on function public.colaborador_entrar(text, text, text) is 'area=loja; telas=C01; situacao=pronta; Público (anon): PIN do colaborador → sessão de 12 h. Erro vem no campo erro (não em exceção) para a tentativa ficar gravada; 5 erros em 15 min bloqueiam, contados com trava por colaborador (tentativas simultâneas não furam o limite).';

do $$ begin perform interno.aplicar_grants(); end $$;
