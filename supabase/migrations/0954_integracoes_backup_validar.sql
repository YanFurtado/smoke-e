-- 0954 · Integrações e backup: o que só a tela validava passa a ser validado no servidor.
--  * salvar_integracao: lista de chaves permitidas por tipo (as que a H22 manda); valida cada valor; mescla com o que já está gravado
--    (as chaves não enviadas ficam) e só guarda chaves permitidas; recusa o tipo `mde` (ainda não existe) e qualquer campo com cara de
--    segredo (senha, token, chave de API, certificado, CSC...), porque segredos nunca ficam em integracoes.configuracao.
--      central_fornecedor: email_pedidos (e-mail), pedido_automatico_minimo (sim/não)
--      central_cliente:    mostra_compras, mostra_credito (sim/não)
--      pix:                tipo_chave (cnpj, cpf, email, telefone, aleatoria), chave (formato do tipo; telefone em E.164 "+5587999990000"),
--                          conta_id (conta ATIVA desta loja)
--      contabilidade:      email, dia (1 a 28)
--      backup_nuvem:       horario (HH:MM), copias (1 a 30)
--    Códigos: integracao_inexistente, integracao_indisponivel (mde), configuracao_invalida, campo_secreto, chave_nao_permitida, valor_invalido,
--    email_invalido, chave_pix_invalida, conta_invalida, dia_invalido, horario_invalido, copias_invalidas, configuracao_incompleta.
--  * fazer_backup passa a pedir p_token e conferir backup.fazer (senha do administrador); segue nao_implementado enquanto não houver
--    como gerar o arquivo sem as senhas.

create or replace function public.salvar_integracao(p_loja_id uuid, p_tipo text, p_configuracao jsonb, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  permitidas text[];
  obrigatorias text[];
  cfg jsonb := coalesce(p_configuracao, '{}'::jsonb);
  atual jsonb;
  novo jsonb := '{}'::jsonb;
  k text;
  v jsonb;
  s text;
  n numeric;
  tipo_chave text;
  chave text;
  conta uuid;
  total jsonb;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  if p_tipo is null or p_tipo not in ('central_fornecedor', 'central_cliente', 'pix', 'contabilidade', 'backup_nuvem', 'mde') then
    perform interno.erro('integracao_inexistente', 'Integração desconhecida');
  end if;
  if p_tipo = 'mde' then
    perform interno.erro('integracao_indisponivel', 'Notas fiscais (MD-e) ainda não estão disponíveis');
  end if;
  perform interno.autorizacao('integracoes.editar', p_token, 'integracoes', null, jsonb_build_object('tipo', p_tipo), p_loja_id);

  if jsonb_typeof(cfg) <> 'object' then perform interno.erro('configuracao_invalida', 'A configuração precisa ser um conjunto de opções'); end if;
  permitidas := case p_tipo
    when 'central_fornecedor' then array['email_pedidos', 'pedido_automatico_minimo']
    when 'central_cliente' then array['mostra_compras', 'mostra_credito']
    when 'pix' then array['tipo_chave', 'chave', 'conta_id']
    when 'contabilidade' then array['email', 'dia']
    when 'backup_nuvem' then array['horario', 'copias'] end;
  obrigatorias := case p_tipo
    when 'central_fornecedor' then array['email_pedidos']
    when 'pix' then array['tipo_chave', 'chave', 'conta_id']
    when 'contabilidade' then array['email', 'dia']
    when 'backup_nuvem' then array['horario', 'copias']
    else array[]::text[] end;

  -- segredo nunca entra, nem com nome diferente do esperado
  for k in select jsonb_object_keys(cfg) loop
    if lower(k) ~ '(senha|password|passwd|pwd|secret|segredo|token|api[_ -]?key|apikey|chave[_ -]?(api|privada|secreta|acesso)|certificado|certificate|cert[_ -]|pfx|p12|private|privada|csc|credencial|credential|bearer|authorization)' then
      perform interno.erro('campo_secreto', 'Senhas, chaves de API e certificados não são guardados aqui', k);
    end if;
    if k <> all (permitidas) then
      perform interno.erro('chave_nao_permitida', 'Opção desconhecida para esta integração', k);
    end if;
  end loop;

  select i.configuracao into atual from public.integracoes i where i.loja_id = p_loja_id and i.tipo = p_tipo for update;
  if not found then perform interno.erro('integracao_inexistente', 'Integração desconhecida'); end if;
  -- do que já estava gravado só ficam as chaves permitidas
  atual := coalesce((select jsonb_object_agg(e.key, e.value) from jsonb_each(coalesce(atual, '{}'::jsonb)) e where e.key = any (permitidas)), '{}'::jsonb);

  for k, v in select * from jsonb_each(cfg) loop
    if k in ('pedido_automatico_minimo', 'mostra_compras', 'mostra_credito') then
      if jsonb_typeof(v) <> 'boolean' then perform interno.erro('valor_invalido', 'Escolha sim ou não', k); end if;
      novo := novo || jsonb_build_object(k, v);
    elsif k in ('email_pedidos', 'email') then
      s := lower(trim(coalesce(v #>> '{}', '')));
      if jsonb_typeof(v) <> 'string' or s !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(s) > 254 then perform interno.erro('email_invalido', 'E-mail inválido', k); end if;
      novo := novo || jsonb_build_object(k, s);
    elsif k = 'tipo_chave' then
      s := lower(trim(coalesce(v #>> '{}', '')));
      if jsonb_typeof(v) <> 'string' or s not in ('cnpj', 'cpf', 'email', 'telefone', 'aleatoria') then
        perform interno.erro('chave_pix_invalida', 'Tipo de chave PIX inválido (cnpj, cpf, email, telefone ou aleatoria)');
      end if;
      novo := novo || jsonb_build_object(k, s);
    elsif k = 'chave' then
      if jsonb_typeof(v) <> 'string' then perform interno.erro('chave_pix_invalida', 'Chave PIX inválida'); end if;
      novo := novo || jsonb_build_object(k, trim(v #>> '{}'));   -- normalizada abaixo, com o tipo
    elsif k = 'conta_id' then
      begin
        conta := (v #>> '{}')::uuid;
      exception when others then
        conta := null;
      end;
      if jsonb_typeof(v) <> 'string' or conta is null
         or not exists (select 1 from public.contas c where c.id = conta and c.loja_id = p_loja_id and c.ativa) then
        perform interno.erro('conta_invalida', 'Escolha uma conta ativa desta loja');
      end if;
      novo := novo || jsonb_build_object(k, conta::text);
    elsif k in ('dia', 'copias') then
      n := null;
      if jsonb_typeof(v) = 'number' then n := (v #>> '{}')::numeric;
      elsif jsonb_typeof(v) = 'string' and trim(v #>> '{}') ~ '^\d{1,2}$' then n := trim(v #>> '{}')::numeric; end if;
      if n is null or n <> trunc(n) then
        perform interno.erro(case k when 'dia' then 'dia_invalido' else 'copias_invalidas' end, case k when 'dia' then 'Dia de 1 a 28' else 'De 1 a 30 cópias' end);
      end if;
      if k = 'dia' and n not between 1 and 28 then perform interno.erro('dia_invalido', 'Dia de 1 a 28'); end if;
      if k = 'copias' and n not between 1 and 30 then perform interno.erro('copias_invalidas', 'De 1 a 30 cópias'); end if;
      novo := novo || jsonb_build_object(k, n::int);
    elsif k = 'horario' then
      s := trim(coalesce(v #>> '{}', ''));
      if jsonb_typeof(v) <> 'string' or s !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then perform interno.erro('horario_invalido', 'Horário no formato 03:00'); end if;
      novo := novo || jsonb_build_object(k, s);
    end if;
  end loop;

  total := atual || novo;

  -- PIX: a chave tem de bater com o tipo (o enviado agora ou o já gravado); grava normalizada
  if p_tipo = 'pix' and (novo ? 'chave' or novo ? 'tipo_chave') then
    tipo_chave := total ->> 'tipo_chave';
    chave := total ->> 'chave';
    if tipo_chave is null or chave is null then perform interno.erro('configuracao_incompleta', 'Informe o tipo e a chave PIX'); end if;
    if tipo_chave = 'cnpj' and chave ~ '^[0-9./ -]+$' and interno.cnpj_valido(chave) then chave := interno.so_digitos(chave);
    elsif tipo_chave = 'cpf' and chave ~ '^[0-9./ -]+$' and interno.cpf_valido(chave) then chave := interno.so_digitos(chave);
    elsif tipo_chave = 'email' and lower(chave) ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' and length(chave) <= 77 then chave := lower(chave);
    elsif tipo_chave = 'telefone' and chave ~ '^\+[1-9][0-9]{7,14}$' then null;
    elsif tipo_chave = 'aleatoria' and lower(chave) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then chave := lower(chave);
    else
      perform interno.erro('chave_pix_invalida', case tipo_chave when 'telefone' then 'Chave PIX inválida: telefone no formato +5587999990000'
                                                                else 'Chave PIX inválida para o tipo escolhido' end);
    end if;
    total := total || jsonb_build_object('chave', chave);
  end if;

  if total <> '{}'::jsonb then
    foreach k in array obrigatorias loop
      if not total ? k then perform interno.erro('configuracao_incompleta', 'Falta informar: ' || k, k); end if;
    end loop;
  end if;

  update public.integracoes set configuracao = total, atualizado_por = u.id, atualizado_em = public.agora(),
    situacao = case when total = '{}'::jsonb then 'nao_configurada' else 'configurada' end
  where loja_id = p_loja_id and tipo = p_tipo;
end
$$;
comment on function public.salvar_integracao(uuid, text, jsonb, uuid) is 'area=retaguarda; telas=H22; situacao=pronta; Grava as opções do cartão (central_fornecedor, central_cliente, pix, contabilidade, backup_nuvem), só as chaves permitidas de cada tipo, validadas (e-mail, chave PIX por tipo com telefone em E.164, conta ativa da loja, horário, dia 1-28, cópias 1-30), mescladas com o que já estava gravado. Recusa mde e qualquer campo com cara de segredo (campo_secreto). A conexão real fica com cada integração.';

drop function if exists public.fazer_backup();
create or replace function public.fazer_backup(p_token uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.autorizacao('backup.fazer', p_token, 'backups', null, null, null, 'Fazer backup');
  perform interno.erro('nao_implementado', 'nao_implementado: fazer_backup (precisa de função de borda que gere o arquivo sem as senhas)');
  return null;
end
$$;
comment on function public.fazer_backup(uuid) is 'area=retaguarda; telas=H18; situacao=nao_implementada; Gera o arquivo de backup sem as senhas (função de borda). Já confere backup.fazer (senha do administrador): quem não pode recebe a recusa de senha antes do nao_implementado.';

do $$ begin perform interno.aplicar_grants(); end $$;
