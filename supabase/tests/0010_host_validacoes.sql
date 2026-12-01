-- 0954, 0105 e 0230: salvar_integracao, fazer_backup, salvar_configuracoes (equipamentos) e salvar_fornecedor validam no banco o que antes só a tela barrava.
-- Precisa dos dados de teste. Roda e desfaz: begin … rollback.
-- DB_NAME=pdv_teste scripts/db/sql.sh supabase/tests/0010_host_validacoes.sql
begin;
set local client_min_messages = notice;
set local app.agora = '2026-11-30 10:00:00-03';

create function pg_temp.como(p_login text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = p_login), 'role', 'authenticated')::text, true)
$$;
-- tenta salvar a integração: devolve 'ok' ou o código do erro
create function pg_temp.integ(p_loja uuid, p_tipo text, p_cfg jsonb) returns text language plpgsql as $$
declare h text;
begin
  perform public.salvar_integracao(p_loja, p_tipo, p_cfg);
  return 'ok';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return coalesce(h, sqlerrm);
end $$;
create function pg_temp.forn(p_dados jsonb) returns text language plpgsql as $$
declare h text;
begin
  perform public.salvar_fornecedor(null, p_dados);
  return 'ok';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return coalesce(h, sqlerrm);
end $$;
create function pg_temp.conf(p_loja uuid, p_cfg jsonb) returns text language plpgsql as $$
declare h text;
begin
  perform public.salvar_configuracoes(p_loja, p_cfg);
  return 'ok';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return coalesce(h, sqlerrm);
end $$;

do $$
declare
  pnz uuid := (select id from public.lojas where codigo = 'PNZ');
  lem uuid := (select id from public.lojas where codigo = 'LEM');
  conta_pnz uuid; conta_lem uuid; conta_inativa uuid; c jsonb; h text;
begin
  perform pg_temp.como('admin.teste');
  select id into conta_pnz from public.contas where loja_id = pnz and ativa order by nome limit 1;
  select id into conta_lem from public.contas where loja_id = lem and ativa order by nome limit 1;
  insert into public.contas (loja_id, nome, tipo, ativa) values (pnz, 'Conta inativa (teste)', 'banco', false) returning id into conta_inativa;

  -- ------------------------------------------------------------ salvar_integracao
  assert pg_temp.integ(pnz, 'mde', '{}') = 'integracao_indisponivel', 'mde recusado';
  assert pg_temp.integ(pnz, 'mde', '{"qualquer": 1}') = 'integracao_indisponivel', 'mde recusado com opções';
  assert pg_temp.integ(pnz, 'nao_existe', '{}') = 'integracao_inexistente', 'tipo desconhecido';
  assert pg_temp.integ(pnz, 'pix', '[]') = 'configuracao_invalida' and pg_temp.integ(pnz, 'pix', '"x"') = 'configuracao_invalida', 'configuração que não é objeto';

  -- segredo nunca entra, com qualquer nome parecido
  assert pg_temp.integ(pnz, 'pix', '{"senha": "123"}') = 'campo_secreto', 'senha';
  assert pg_temp.integ(pnz, 'contabilidade', '{"api_key": "abc"}') = 'campo_secreto', 'api_key';
  assert pg_temp.integ(pnz, 'backup_nuvem', '{"token_acesso": "abc"}') = 'campo_secreto', 'token';
  assert pg_temp.integ(pnz, 'pix', '{"certificado_pfx": "abc"}') = 'campo_secreto', 'certificado';
  assert pg_temp.integ(pnz, 'central_cliente', '{"chave_api": "abc"}') = 'campo_secreto', 'chave_api';
  assert pg_temp.integ(pnz, 'central_fornecedor', '{"CSC": "abc"}') = 'campo_secreto', 'csc em maiúsculas';
  -- chave fora da lista do tipo
  assert pg_temp.integ(pnz, 'pix', '{"email": "a@b.co"}') = 'chave_nao_permitida', 'email não é do pix';
  assert pg_temp.integ(pnz, 'backup_nuvem', '{"outra": 1}') = 'chave_nao_permitida', 'chave fora da lista';
  assert (select situacao from public.integracoes where loja_id = pnz and tipo = 'pix') = 'nao_configurada', 'as recusas não mexeram na integração';

  -- central do fornecedor e do cliente
  assert pg_temp.integ(pnz, 'central_fornecedor', '{"email_pedidos": "sem-arroba"}') = 'email_invalido', 'e-mail inválido';
  assert pg_temp.integ(pnz, 'central_fornecedor', '{"email_pedidos": "Pedidos@Loja.com", "pedido_automatico_minimo": "sim"}') = 'valor_invalido', 'booleano com texto';
  assert pg_temp.integ(pnz, 'central_fornecedor', '{"pedido_automatico_minimo": true}') = 'configuracao_incompleta', 'falta o e-mail dos pedidos';
  assert pg_temp.integ(pnz, 'central_fornecedor', '{"email_pedidos": "Pedidos@Loja.com", "pedido_automatico_minimo": true}') = 'ok', 'central do fornecedor';
  assert (select configuracao from public.integracoes where loja_id = pnz and tipo = 'central_fornecedor') = '{"email_pedidos": "pedidos@loja.com", "pedido_automatico_minimo": true}'::jsonb, 'e-mail em minúsculas';
  assert pg_temp.integ(pnz, 'central_cliente', '{"mostra_compras": "x"}') = 'valor_invalido', 'booleano inválido';
  assert pg_temp.integ(pnz, 'central_cliente', '{"mostra_compras": true, "mostra_credito": false}') = 'ok', 'central do cliente';

  -- mescla: o que não vem fica; o que vem troca
  assert pg_temp.integ(pnz, 'central_fornecedor', '{"pedido_automatico_minimo": false}') = 'ok', 'mescla';
  assert (select configuracao from public.integracoes where loja_id = pnz and tipo = 'central_fornecedor') = '{"email_pedidos": "pedidos@loja.com", "pedido_automatico_minimo": false}'::jsonb,
    'o e-mail ficou e a opção trocou';
  -- lixo antigo (chave que não é da lista) sai na primeira gravação
  update public.integracoes set configuracao = configuracao || '{"senha_antiga": "x"}' where loja_id = pnz and tipo = 'central_fornecedor';
  assert pg_temp.integ(pnz, 'central_fornecedor', '{"pedido_automatico_minimo": true}') = 'ok';
  assert not (select configuracao ? 'senha_antiga' from public.integracoes where loja_id = pnz and tipo = 'central_fornecedor'), 'só as chaves permitidas ficam gravadas';

  -- PIX: formato por tipo, telefone em E.164, conta ativa da loja
  assert pg_temp.integ(pnz, 'pix', jsonb_build_object('tipo_chave', 'cnpj', 'chave', '11.444.777/0001-61', 'conta_id', conta_pnz)) = 'ok', 'cnpj com máscara';
  assert (select configuracao ->> 'chave' from public.integracoes where loja_id = pnz and tipo = 'pix') = '11444777000161', 'cnpj gravado só com dígitos';
  assert (select situacao from public.integracoes where loja_id = pnz and tipo = 'pix') = 'configurada', 'pix configurada';
  assert pg_temp.integ(pnz, 'pix', jsonb_build_object('tipo_chave', 'cnpj', 'chave', '11444777000162', 'conta_id', conta_pnz)) = 'chave_pix_invalida', 'cnpj com dígito errado';
  assert pg_temp.integ(pnz, 'pix', '{"tipo_chave": "cpf", "chave": "529.982.247-25"}') = 'ok', 'cpf válido (a conta já estava gravada)';
  assert pg_temp.integ(pnz, 'pix', '{"tipo_chave": "cpf", "chave": "111.111.111-11"}') = 'chave_pix_invalida', 'cpf repetido';
  assert pg_temp.integ(pnz, 'pix', '{"tipo_chave": "email", "chave": "Pix@Loja.com"}') = 'ok', 'e-mail';
  assert (select configuracao ->> 'chave' from public.integracoes where loja_id = pnz and tipo = 'pix') = 'pix@loja.com', 'e-mail do pix em minúsculas';
  assert pg_temp.integ(pnz, 'pix', '{"tipo_chave": "email", "chave": "sem-arroba"}') = 'chave_pix_invalida', 'e-mail inválido';
  assert pg_temp.integ(pnz, 'pix', '{"tipo_chave": "telefone", "chave": "+5587999990000"}') = 'ok', 'telefone E.164';
  assert pg_temp.integ(pnz, 'pix', '{"tipo_chave": "telefone", "chave": "(87) 99999-0000"}') = 'chave_pix_invalida', 'telefone fora do E.164';
  assert pg_temp.integ(pnz, 'pix', '{"tipo_chave": "telefone", "chave": "87999990000"}') = 'chave_pix_invalida', 'telefone sem +55';
  assert pg_temp.integ(pnz, 'pix', '{"tipo_chave": "aleatoria", "chave": "123e4567-e89b-42d3-a456-426614174000"}') = 'ok', 'chave aleatória';
  assert pg_temp.integ(pnz, 'pix', '{"tipo_chave": "aleatoria", "chave": "isso-nao-e-uuid"}') = 'chave_pix_invalida', 'aleatória inválida';
  assert pg_temp.integ(pnz, 'pix', '{"tipo_chave": "inventado", "chave": "x"}') = 'chave_pix_invalida', 'tipo de chave desconhecido';
  -- trocar só o tipo reconfere a chave já gravada (aleatória não é e-mail)
  assert pg_temp.integ(pnz, 'pix', '{"tipo_chave": "email"}') = 'chave_pix_invalida', 'tipo novo com a chave antiga';
  -- conta: da loja e ativa
  assert pg_temp.integ(pnz, 'pix', jsonb_build_object('conta_id', conta_lem)) = 'conta_invalida', 'conta de outra loja';
  assert pg_temp.integ(pnz, 'pix', jsonb_build_object('conta_id', conta_inativa)) = 'conta_invalida', 'conta inativa';
  assert pg_temp.integ(pnz, 'pix', '{"conta_id": "nao-e-uuid"}') = 'conta_invalida' and pg_temp.integ(pnz, 'pix', jsonb_build_object('conta_id', gen_random_uuid())) = 'conta_invalida', 'conta inexistente';
  assert pg_temp.integ(pnz, 'pix', '{"conta_id": 5}') = 'conta_invalida', 'conta que não é texto';
  -- PIX novo na LEM, sem nada gravado: precisa de tudo
  assert pg_temp.integ(lem, 'pix', '{"tipo_chave": "cnpj", "chave": "11444777000161"}') = 'configuracao_incompleta', 'falta a conta';
  assert pg_temp.integ(lem, 'pix', jsonb_build_object('tipo_chave', 'cnpj', 'chave', '11444777000161', 'conta_id', conta_lem)) = 'ok', 'pix da LEM';
  raise notice 'ok salvar_integracao: mde, segredos, chaves fora da lista, mescla, PIX por tipo (E.164 no telefone) e conta ativa da loja';

  -- contabilidade e backup
  assert pg_temp.integ(pnz, 'contabilidade', '{"email": "contador@x.com.br", "dia": 0}') = 'dia_invalido', 'dia 0';
  assert pg_temp.integ(pnz, 'contabilidade', '{"email": "contador@x.com.br", "dia": 29}') = 'dia_invalido', 'dia 29';
  assert pg_temp.integ(pnz, 'contabilidade', '{"email": "contador@x.com.br", "dia": 5.5}') = 'dia_invalido', 'dia fracionado';
  assert pg_temp.integ(pnz, 'contabilidade', '{"email": "contador@x.com.br", "dia": "abc"}') = 'dia_invalido', 'dia texto';
  assert pg_temp.integ(pnz, 'contabilidade', '{"email": "contador", "dia": 5}') = 'email_invalido', 'e-mail do contador';
  assert pg_temp.integ(pnz, 'contabilidade', '{"email": "contador@x.com.br"}') = 'configuracao_incompleta', 'falta o dia';
  assert pg_temp.integ(pnz, 'contabilidade', '{"email": "Contador@X.com.br", "dia": 28}') = 'ok' and pg_temp.integ(pnz, 'contabilidade', '{"dia": "1"}') = 'ok', 'dias 28 e 1';
  assert (select configuracao from public.integracoes where loja_id = pnz and tipo = 'contabilidade') = '{"email": "contador@x.com.br", "dia": 1}'::jsonb, 'mesclou e guardou o dia como número';
  assert pg_temp.integ(pnz, 'backup_nuvem', '{"horario": "24:00", "copias": 7}') = 'horario_invalido', 'horário 24:00';
  assert pg_temp.integ(pnz, 'backup_nuvem', '{"horario": "3:00", "copias": 7}') = 'horario_invalido', 'horário sem zero';
  assert pg_temp.integ(pnz, 'backup_nuvem', '{"horario": "03:60", "copias": 7}') = 'horario_invalido', 'minuto 60';
  assert pg_temp.integ(pnz, 'backup_nuvem', '{"horario": "03:00", "copias": 0}') = 'copias_invalidas', '0 cópias';
  assert pg_temp.integ(pnz, 'backup_nuvem', '{"horario": "03:00", "copias": 31}') = 'copias_invalidas', '31 cópias';
  assert pg_temp.integ(pnz, 'backup_nuvem', '{"horario": "03:00", "copias": 7}') = 'ok' and pg_temp.integ(pnz, 'backup_nuvem', '{"copias": 30}') = 'ok', '1 a 30 cópias';
  assert (select configuracao from public.integracoes where loja_id = pnz and tipo = 'backup_nuvem') = '{"horario": "03:00", "copias": 30}'::jsonb, 'backup mesclado';
  -- loja que o usuário não vê
  perform pg_temp.como('arthur');
  assert pg_temp.integ(lem, 'central_cliente', '{"mostra_compras": true}') = 'sem_acesso_loja', 'outra loja';
  perform pg_temp.como('admin.teste');
  raise notice 'ok contabilidade (e-mail, dia 1 a 28) e backup na nuvem (horário, 1 a 30 cópias) validados e mesclados';

  -- ------------------------------------------------------------ fazer_backup
  perform pg_temp.como('gerente');
  begin
    perform public.fazer_backup();
    raise exception 'gerente devia pedir a senha do administrador';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'senha_administrador', coalesce(h, sqlerrm);
  end;
  perform pg_temp.como('admin.teste');
  begin
    perform public.fazer_backup();
    raise exception 'devia seguir nao_implementado';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'nao_implementado', coalesce(h, sqlerrm);
  end;
  raise notice 'ok fazer_backup confere backup.fazer (senha do administrador) e segue nao_implementado';

  -- ------------------------------------------------------------ salvar_configuracoes (equipamentos)
  assert pg_temp.conf(pnz, '{"gaveta": "pino9"}') = 'gaveta_invalida' and pg_temp.conf(pnz, '{"gaveta": "Pino2"}') = 'gaveta_invalida' and pg_temp.conf(pnz, '{"gaveta": 2}') = 'gaveta_invalida', 'gaveta fora da lista';
  assert pg_temp.conf(pnz, '{"gaveta": "pino5"}') = 'ok', 'pino5';
  assert (select gaveta from public.configuracoes where loja_id = pnz) = 'pino5', 'pino5';
  assert pg_temp.conf(pnz, '{"gaveta": "nenhuma"}') = 'ok' and pg_temp.conf(pnz, '{"gaveta": "pino2"}') = 'ok', 'nenhuma e pino2';
  assert pg_temp.conf(pnz, '{"gaveta": null}') = 'ok', 'gaveta vazia = padrão';
  assert (select gaveta from public.configuracoes where loja_id = pnz) is null, 'gaveta vazia = padrão';
  -- impressoras: só os formatos
  assert pg_temp.conf(pnz, '{"impressora_cupom": "rede:192.168.0.50"}') = 'ok', 'rede sem porta';
  assert (select impressora_cupom from public.configuracoes where loja_id = pnz) = 'rede:192.168.0.50', 'rede sem porta';
  assert pg_temp.conf(pnz, '{"impressora_cupom": "rede:192.168.0.50:9100"}') = 'ok', 'rede com porta';
  assert pg_temp.conf(pnz, '{"impressora_cupom": "rede:192.168.0.300"}') = 'impressora_invalida', 'IP inválido';
  assert pg_temp.conf(pnz, '{"impressora_cupom": "rede:192.168.0.50:70000"}') = 'impressora_invalida', 'porta fora do limite';
  assert pg_temp.conf(pnz, '{"impressora_cupom": "rede:impressora.local"}') = 'impressora_invalida', 'nome de rede em vez de IP';
  assert pg_temp.conf(pnz, '{"impressora_cupom": "serial:COM3"}') = 'ok' and pg_temp.conf(pnz, '{"impressora_cupom": "serial:com4@9600"}') = 'ok', 'serial';
  assert (select impressora_cupom from public.configuracoes where loja_id = pnz) = 'serial:COM4@9600', 'COM em maiúsculas';
  assert pg_temp.conf(pnz, '{"impressora_cupom": "serial:/dev/ttyUSB0"}') = 'impressora_invalida' and pg_temp.conf(pnz, '{"impressora_cupom": "serial:COM0"}') = 'impressora_invalida', 'serial inválida';
  assert pg_temp.conf(pnz, '{"impressora_danfe": "windows:EPSON TM-T20"}') = 'ok', 'windows:';
  assert (select impressora_danfe from public.configuracoes where loja_id = pnz) = 'windows:EPSON TM-T20', 'windows:';
  assert pg_temp.conf(pnz, '{"impressora_danfe": "windows:"}') = 'impressora_invalida', 'windows: sem nome';
  assert pg_temp.conf(pnz, '{"impressora_cupom": "EPSON TM-T20"}') = 'ok', 'nome solto vira windows:NOME';
  assert (select impressora_cupom from public.configuracoes where loja_id = pnz) = 'windows:EPSON TM-T20', 'nome solto vira windows:NOME';
  assert pg_temp.conf(pnz, '{"impressora_cupom": "sistema"}') = 'ok', 'sistema';
  assert (select impressora_cupom from public.configuracoes where loja_id = pnz) = 'sistema', 'sistema';
  assert pg_temp.conf(pnz, '{"impressora_cupom": "ftp:10.0.0.1"}') = 'impressora_invalida', 'prefixo desconhecido';
  assert pg_temp.conf(pnz, E'{"impressora_cupom": "ruim\\u0007nome"}') = 'impressora_invalida', 'caractere de controle';
  assert pg_temp.conf(pnz, '{"impressora_cupom": "", "impressora_danfe": null}') = 'ok', 'vazio = sem configuração';
  assert (select impressora_cupom is null and impressora_danfe is null from public.configuracoes where loja_id = pnz), 'vazio = sem configuração';
  assert (select gaveta is null from public.configuracoes where loja_id = pnz), 'os outros campos não mudaram';
  -- o check da coluna barra o que viesse por outro caminho
  begin
    update public.configuracoes set gaveta = 'qualquer' where loja_id = pnz;
    raise exception 'check da gaveta devia barrar';
  exception when check_violation then null;
  end;
  begin
    update public.configuracoes set impressora_cupom = 'qualquer coisa:solta' where loja_id = pnz;
    raise exception 'check da impressora devia barrar';
  exception when check_violation then null;
  end;
  update public.configuracoes set impressora_cupom = 'windows:Nome\\Compartilhada', impressora_danfe = 'rede:10.0.0.9:9100', gaveta = 'pino5' where loja_id = pnz;
  raise notice 'ok salvar_configuracoes: gaveta pino2/pino5/nenhuma; impressoras windows:/rede:/serial:/sistema (nome solto vira windows:); check na coluna';

  -- ------------------------------------------------------------ salvar_fornecedor
  assert pg_temp.forn('{"razao_social": "F Teste 1", "telefone": "(87) 3862-14"}') = 'telefone_invalido', 'telefone curto';
  assert pg_temp.forn('{"razao_social": "F Teste 1", "telefone": "558738621450"}') = 'telefone_invalido', 'telefone com 12 dígitos';
  assert pg_temp.forn('{"razao_social": "F Teste 1", "telefone": "(07) 99999-0000"}') = 'telefone_invalido', 'DDD 07';
  assert pg_temp.forn('{"razao_social": "F Teste 1", "telefone": "(87) 89999-0000"}') = 'telefone_invalido', 'celular de 11 dígitos que não começa com 9';
  assert pg_temp.forn('{"razao_social": "F Teste 1", "telefone": "(87) 3862-1450", "email": "a@b.co", "uf": "PE"}') = 'ok', 'fixo com DDD';
  assert pg_temp.forn('{"razao_social": "F Teste 2", "telefone": "87999990000", "email": "Vendas@Fornecedor.com", "uf": "pe"}') = 'ok', 'celular, e-mail e UF em minúsculas';
  assert (select (email, uf) = ('vendas@fornecedor.com', 'PE') from public.fornecedores where razao_social = 'F Teste 2'), 'e-mail minúsculo e UF maiúscula';
  assert pg_temp.forn('{"razao_social": "F Teste 3", "email": "sem-arroba"}') = 'email_invalido', 'e-mail sem arroba';
  assert pg_temp.forn('{"razao_social": "F Teste 3", "email": "a b@c.com"}') = 'email_invalido', 'e-mail com espaço';
  assert pg_temp.forn('{"razao_social": "F Teste 3", "uf": "XX"}') = 'uf_invalida' and pg_temp.forn('{"razao_social": "F Teste 3", "uf": "PEE"}') = 'uf_invalida', 'UF inexistente';
  assert pg_temp.forn('{"razao_social": "F Teste 4"}') = 'ok' and pg_temp.forn('{"razao_social": "F Teste 5", "telefone": "", "email": "", "uf": ""}') = 'ok', 'sem telefone, e-mail e UF';
  assert (select count(*) from public.fornecedores where razao_social like 'F Teste 3%') = 0, 'recusados não gravaram';
  -- as 27 UFs passam
  assert (select count(*) from unnest(array['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO']) u
          where pg_temp.forn(jsonb_build_object('razao_social', 'F UF ' || u, 'uf', u)) = 'ok') = 27, 'as 27 UFs';
  raise notice 'ok salvar_fornecedor: telefone (10 ou 11 dígitos, DDD, celular com 9), e-mail e UF validados; as 27 UFs passam';
end $$;
rollback;
