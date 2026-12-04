-- 1070 · Painel dos donos e financeiro: segurança entre lojas e "update que não acha linha".
-- Auditoria das RPCs de escrita da 0700 e da 0900 (e das leituras do painel). O que faltava:
--   pagar_conta           p_conta_id (de onde sai o dinheiro) não era conferido: conta de outra loja, inativa ou nula passava e o lançamento
--                         do Caixa geral ia para a loja errada. Agora exige conta existente, ativa e da MESMA loja da conta a pagar
--                         (conta_invalida, texto próprio). A conferência de loja e permissão passa a vir antes de "já paga".
--   salvar_conta_pagar    fornecedor_id inexistente ou excluído estourava como violação de chave; agora fornecedor_invalido.
--                         Edição que baixava o valor para menos do que já foi pago deixava a conta aberta com "falta" negativa: recusada
--                         (valor_invalido); valor igual ao já pago fecha a conta (paga). A conta é travada na edição.
--   salvar_colaborador    na edição só se conferia a loja de DESTINO: quem via só a LEM mexia em colaborador da PNZ e o mandava para a LEM.
--                         Agora confere também a loja ATUAL. usuario_id informado precisa existir e ser da loja (ou ver as duas).
--                         "loja" com sigla desconhecida caía em silêncio na loja atual; agora loja_inexistente.
--   pagar_comissoes       colaborador inexistente virava "sem acesso à loja"; agora colaborador_inexistente. (A trava e o total conferido
--                         vêm na 1080.)
--   salvar_tarefa         colaborador de outra loja, edição e exclusão de tarefa de outra loja, e id que não existe (devolvia null ou o
--                         próprio id sem ter feito nada). Agora confere a loja do colaborador dono da tarefa e recusa o que não existe
--                         (colaborador_inexistente, tarefa_inexistente).
--   salvar_evento_agenda, excluir_evento_agenda
--                         sem nenhuma conferência de loja: quem via só a PNZ criava, mexia e apagava compromisso da LEM e das duas lojas.
--                         Compromisso de uma loja exige ver a loja; compromisso das duas ("ALL") exige ver as duas
--                         (interno.pode_ver_todas_lojas). Id que não existe: evento_inexistente. Na edição, sem a chave "loja" o
--                         compromisso mantém a loja (antes virava "as duas" em silêncio).
--   salvar_bairro_entrega edição de id que não existe (ou de outra loja) devolvia null; agora bairro_inexistente. Nome repetido na loja:
--                         bairro_repetido (antes, violação de chave crua).
--   salvar_ajustes_loja   loja sem linha em loja_config gravava nada e dizia que gravou; agora config_inexistente.
--   salvar_forma_pagamento conta_id vinha do JSON sem conferir a loja: forma da PNZ apontando para a conta da LEM. Agora a conta tem de
--                         ser da loja (e ativa, se for uma troca de conta).
--   donos_financeiro, donos_visao_geral, donos_agenda
--                         despesas, contas a pagar, comissões, pedidos abertos, "por loja" e compromissos não filtravam pelas lojas que o
--                         usuário vê (só a receita filtrava): quem via só uma loja lia números da outra. Agora todos filtram.
--   RLS de comissoes, tarefas e agenda_eventos
--                         a política só exigia a permissão, sem olhar a loja: leitura direta da tabela mostrava as duas lojas. Agora
--                         comissões e tarefas só das lojas do colaborador que o usuário vê; agenda só da loja dele e das "duas".
-- Nenhuma assinatura muda. Conferido e sem falha: salvar_forma_pagamento (loja do id e senha), atualizar_pedido, donos_pedido, donos_pedidos,
-- donos_equipe (leitura), contas_pagar_lista, caixa_geral, colaborador_assumir_pedido/avancar_pedido/tarefa (olham a loja e o dono da sessão).
--
-- Reverter: recriar as funções da 0700/0900 e as três políticas (comissoes_ler, tarefas_ler, agenda_eventos_ler) como na 0900;
--   drop function interno.pode_ver_todas_lojas(uuid), interno.exigir_loja_agenda(uuid, uuid).

-- Quem vê todas as lojas (principal, loja_id nulo ou lojas.todas). Compromisso "das duas lojas" só é mexido por quem passa aqui.
create or replace function interno.pode_ver_todas_lojas(p_usuario uuid)
returns boolean
language sql stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.lojas l where not interno.pode_ver_loja(p_usuario, l.id))
$$;

-- Loja do compromisso: uma loja (precisa vê-la) ou nula = as duas (precisa ver as duas).
create or replace function interno.exigir_loja_agenda(p_usuario uuid, p_loja uuid)
returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if p_loja is null then
    if not interno.pode_ver_todas_lojas(p_usuario) then
      perform interno.erro('sem_acesso_loja', 'Compromisso das duas lojas: só quem vê as duas lojas pode mexer nele');
    end if;
  else
    perform interno.exigir_loja(p_usuario, p_loja);
  end if;
end
$$;

-- Financeiro ------------------------------------------------------------------------------------------------------------------

-- Base: 0700 + 0710 (a de 0700). Mudança: conta de onde sai o pagamento conferida; loja e permissão antes de "já paga".
create or replace function public.pagar_conta(p_conta_pagar_id uuid, p_conta_id uuid, p_valor numeric default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  cp public.contas_pagar;
  ct public.contas;
  v numeric;
begin
  select * into cp from public.contas_pagar where id = p_conta_pagar_id for update;
  if not found then perform interno.erro('conta_invalida', 'Conta não encontrada ou já paga'); end if;
  perform interno.exigir_loja(u.id, cp.loja_id);
  if not (interno.tem_permissao(u.id, 'financeiro.pagar') or interno.tem_permissao(u.id, 'loja.painel')) then
    perform interno.erro('sem_permissao', 'Você não tem permissão para esta função');
  end if;
  if cp.situacao <> 'aberta' then perform interno.erro('conta_invalida', 'Conta não encontrada ou já paga'); end if;
  select * into ct from public.contas where id = p_conta_id;
  if not found or not ct.ativa or ct.loja_id <> cp.loja_id then
    perform interno.erro('conta_invalida', 'Escolha uma conta ativa desta loja para o pagamento');
  end if;
  v := round(coalesce(p_valor, cp.valor - cp.pago_valor), 2);
  if v <= 0 or v > cp.valor - cp.pago_valor then perform interno.erro('valor_invalido', 'Valor maior que o que falta pagar'); end if;
  update public.contas_pagar set pago_valor = pago_valor + v, pago_conta_id = p_conta_id,
    situacao = case when pago_valor + v >= valor then 'paga' else 'aberta' end,
    pago_em = case when pago_valor + v >= valor then public.agora() else pago_em end
  where id = cp.id;
  insert into public.lancamentos (loja_id, conta_id, tipo, categoria, descricao, valor, data, origem_tabela, origem_id, usuario_id)
  values (cp.loja_id, p_conta_id, 'saida', cp.categoria, cp.descricao, v, public.hoje(), 'contas_pagar', cp.id, u.id);
end
$$;
comment on function public.pagar_conta(uuid, uuid, numeric) is 'area=financeiro; telas=O03,H23; situacao=pronta; Paga (ou paga parte de) uma conta a pagar, saindo da conta escolhida (existente, ativa e da mesma loja da conta a pagar), na data de hoje.';

-- Base: 0700. Mudança: fornecedor conferido, conta travada na edição, valor não fica abaixo do já pago.
create or replace function public.salvar_conta_pagar(p_id uuid, p_loja_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  cp public.contas_pagar;
  rid uuid;
  v_forn uuid;
  v_valor numeric;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  if not (interno.tem_permissao(u.id, 'financeiro.pagar') or interno.tem_permissao(u.id, 'loja.painel')) then
    perform interno.erro('sem_permissao', 'Você não tem permissão para esta função');
  end if;
  if nullif(trim(coalesce(p_dados ->> 'descricao', '')), '') is null then perform interno.erro('descricao_obrigatoria', 'Informe a descrição'); end if;
  v_valor := round(coalesce((p_dados ->> 'valor')::numeric, 0), 2);
  if v_valor <= 0 then perform interno.erro('valor_invalido', 'Informe um valor maior que zero'); end if;
  if (p_dados ->> 'vencimento') is null then perform interno.erro('vencimento_obrigatorio', 'Informe o vencimento'); end if;
  v_forn := nullif(p_dados ->> 'fornecedor_id', '')::uuid;
  if v_forn is not null and not exists (select 1 from public.fornecedores f where f.id = v_forn and f.excluido_em is null) then
    perform interno.erro('fornecedor_invalido', 'Fornecedor não encontrado');
  end if;
  if p_id is null then
    insert into public.contas_pagar (loja_id, fornecedor_id, descricao, categoria, documento, valor, vencimento, criado_por)
    values (p_loja_id, v_forn, trim(p_dados ->> 'descricao'), coalesce(nullif(p_dados ->> 'categoria', ''), 'Outros'),
            p_dados ->> 'documento', v_valor, (p_dados ->> 'vencimento')::date, u.id)
    returning id into rid;
  else
    select * into cp from public.contas_pagar where id = p_id and loja_id = p_loja_id and situacao = 'aberta' for update;
    if not found then perform interno.erro('conta_invalida', 'Conta não encontrada ou já paga'); end if;
    if v_valor < cp.pago_valor then
      perform interno.erro('valor_invalido', 'O valor não pode ficar abaixo do que já foi pago (' || interno.reais(cp.pago_valor) || ')');
    end if;
    update public.contas_pagar set fornecedor_id = v_forn, descricao = trim(p_dados ->> 'descricao'),
      categoria = coalesce(nullif(p_dados ->> 'categoria', ''), categoria), documento = p_dados ->> 'documento',
      valor = v_valor, vencimento = (p_dados ->> 'vencimento')::date,
      situacao = case when v_valor <= pago_valor then 'paga' else 'aberta' end,
      pago_em = case when v_valor <= pago_valor then coalesce(pago_em, public.agora()) else pago_em end
    where id = cp.id returning id into rid;
  end if;
  return rid;
end
$$;
comment on function public.salvar_conta_pagar(uuid, uuid, jsonb) is 'area=financeiro; telas=O03,H23; situacao=pronta; Nova conta a pagar ou edição (descrição, categoria, fornecedor, documento, valor, vencimento). Fornecedor precisa existir; o valor não pode ficar abaixo do já pago (igual ao pago fecha a conta).';

-- Base: 0700. Mudança: conta_id da forma tem de ser da loja (e ativa, quando é troca de conta).
create or replace function public.salvar_forma_pagamento(p_id uuid, p_loja_id uuid, p_dados jsonb, p_token uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  f public.formas_pagamento;
  rid uuid;
  conta_atual uuid;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.autorizacao('config.formas_pagamento', p_token, 'formas_pagamento', p_id, p_dados, p_loja_id);
  if p_id is not null then
    select * into f from public.formas_pagamento where id = p_id and loja_id = p_loja_id for update;
    if not found then perform interno.erro('forma_inexistente', 'Forma de pagamento não encontrada'); end if;
    conta_atual := f.conta_id;
  else
    f.tipo := 'outro'; f.taxa_pct := 0; f.recebe_em_dias := 0; f.aceita_troco := false; f.permite_parcelar := false; f.max_parcelas := 1;
    f.ativa := true; f.fixa := false; f.ordem := 50;
  end if;
  if f.fixa then
    -- PRAZO e Crédito do cliente: só liga e desliga
    update public.formas_pagamento set ativa = coalesce((p_dados ->> 'ativa')::boolean, ativa) where id = p_id;
    return p_id;
  end if;
  f := jsonb_populate_record(f, p_dados - array['id', 'loja_id', 'fixa', 'criado_em']);
  f.nome := trim(coalesce(f.nome, ''));
  if f.tipo not in ('credito', 'debito', 'pix', 'dinheiro', 'vale', 'outro') then
    perform interno.erro('tipo_invalido', 'Tipo: Crédito, Débito, PIX, Dinheiro, Vale ou Outro (boleto e carnê não existem)');
  end if;
  if f.nome = '' then perform interno.erro('nome_obrigatorio', 'Informe o nome no caixa'); end if;
  if f.conta_id is not null and not exists (select 1 from public.contas ct where ct.id = f.conta_id and ct.loja_id = p_loja_id
                                            and (ct.ativa or ct.id is not distinct from conta_atual)) then
    perform interno.erro('conta_invalida', 'Escolha uma conta ativa desta loja');
  end if;
  if f.tipo in ('credito', 'debito', 'pix') and f.conta_id is null and nullif(trim(coalesce(f.maquininha, '')), '') is null then
    perform interno.erro('conta_obrigatoria', 'Crédito, Débito e PIX pedem a maquininha ou a conta');
  end if;
  if f.taxa_pct is null or f.taxa_pct < 0 or f.taxa_pct > 30 then perform interno.erro('taxa_invalida', 'Taxa entre 0 e 30%'); end if;
  if exists (select 1 from public.formas_pagamento x where x.loja_id = p_loja_id and lower(x.nome) = lower(f.nome)
             and coalesce(x.conta_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(f.conta_id, '00000000-0000-0000-0000-000000000000'::uuid)
             and x.id is distinct from p_id) then
    perform interno.erro('forma_repetida', 'Já existe forma com esse nome e conta');
  end if;
  if p_id is null then
    insert into public.formas_pagamento (loja_id, tipo, nome, maquininha, conta_id, taxa_pct, recebe_em_dias, aceita_troco, permite_parcelar, max_parcelas, ativa, ordem)
    values (p_loja_id, f.tipo, f.nome, f.maquininha, f.conta_id, f.taxa_pct, f.recebe_em_dias, f.aceita_troco, f.permite_parcelar,
            case when f.permite_parcelar then greatest(f.max_parcelas, 1) else 1 end, f.ativa, f.ordem)
    returning id into rid;
  else
    update public.formas_pagamento set tipo = f.tipo, nome = f.nome, maquininha = f.maquininha, conta_id = f.conta_id, taxa_pct = f.taxa_pct,
      recebe_em_dias = f.recebe_em_dias, aceita_troco = f.aceita_troco, permite_parcelar = f.permite_parcelar,
      max_parcelas = case when f.permite_parcelar then greatest(f.max_parcelas, 1) else 1 end, ativa = f.ativa, ordem = f.ordem
    where id = p_id returning id into rid;
  end if;
  return rid;
end
$$;
comment on function public.salvar_forma_pagamento(uuid, uuid, jsonb, uuid) is 'area=financeiro; telas=H17; situacao=pronta; Tipo (credito, debito, pix, dinheiro, vale, outro), nome no caixa, maquininha ou conta (da mesma loja, ativa; obrigatória em crédito/débito/PIX), taxa 0-30%, recebe em, troco, parcelamento, ativa. Nome + conta sem repetir. PRAZO e Crédito do cliente só ligam/desligam.';

-- Painel dos donos -------------------------------------------------------------------------------------------------------------

-- Base: 0900. Mudança: colaborador inexistente tem erro próprio; a loja vem do colaborador lido (a trava e o total conferido vêm na 1080).
create or replace function public.pagar_comissoes(p_colaborador_id uuid)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  c public.colaboradores;
  total numeric;
begin
  perform interno.exigir_permissao(u.id, 'loja.equipe');
  select * into c from public.colaboradores where id = p_colaborador_id;
  if not found then perform interno.erro('colaborador_inexistente', 'Colaborador não encontrado'); end if;
  perform interno.exigir_loja(u.id, c.loja_id);
  select coalesce(sum(valor), 0) into total from public.comissoes where colaborador_id = p_colaborador_id and situacao = 'a_receber';
  update public.comissoes set situacao = 'paga', pago_em = public.agora(), pago_por = u.id where colaborador_id = p_colaborador_id and situacao = 'a_receber';
  return total;
end
$$;
comment on function public.pagar_comissoes(uuid) is 'area=loja; telas=O06,O03; situacao=pronta; Marca como pagas as comissões a receber do colaborador e devolve o total.';

-- Base: 0900. Mudança: loja ATUAL do colaborador conferida na edição; usuário do PDV e loja conferidos.
create or replace function public.salvar_colaborador(p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  atual public.colaboradores;
  usu public.usuarios;
  v_loja uuid;
  v_codigo text := nullif(trim(coalesce(p_dados ->> 'loja', '')), '');
  v_usuario uuid;
  v_nome text := trim(coalesce(p_dados ->> 'nome', ''));
  v_slug text := lower(trim(coalesce(p_dados ->> 'slug', '')));
  v_pin text := p_dados ->> 'pin';
  rid uuid;
begin
  perform interno.exigir_permissao(u.id, 'loja.equipe');
  if p_id is not null then
    select * into atual from public.colaboradores where id = p_id for update;
    if not found then perform interno.erro('colaborador_inexistente', 'Colaborador não encontrado'); end if;
    perform interno.exigir_loja(u.id, atual.loja_id);
  end if;
  if v_codigo is not null then
    select id into v_loja from public.lojas where codigo = upper(v_codigo);
    if v_loja is null then perform interno.erro('loja_inexistente', 'Loja não encontrada'); end if;
  else
    v_loja := coalesce(nullif(p_dados ->> 'loja_id', '')::uuid, atual.loja_id);
  end if;
  perform interno.exigir_loja(u.id, v_loja);
  if not exists (select 1 from public.lojas where id = v_loja) then perform interno.erro('loja_inexistente', 'Loja não encontrada'); end if;
  v_usuario := case when p_dados ? 'usuario_id' then nullif(p_dados ->> 'usuario_id', '')::uuid else atual.usuario_id end;
  if v_usuario is not null and (p_id is null or v_usuario is distinct from atual.usuario_id or v_loja is distinct from atual.loja_id) then
    select * into usu from public.usuarios where id = v_usuario;
    if not found then perform interno.erro('usuario_invalido', 'Usuário do PDV não encontrado'); end if;
    if not (usu.principal or usu.loja_id is null or usu.loja_id = v_loja or interno.tem_permissao(usu.id, 'lojas.todas')) then
      perform interno.erro('usuario_invalido', 'Esse usuário do PDV é de outra loja');
    end if;
  end if;
  if v_nome = '' then perform interno.erro('nome_obrigatorio', 'Informe o nome'); end if;
  if v_slug = '' then v_slug := regexp_replace(interno.normalizar(v_nome), '[^a-z0-9]+', '-', 'g'); end if;
  if v_slug !~ '^[a-z0-9-]{2,30}$' then perform interno.erro('slug_invalido', 'Link com 2 a 30 letras, números ou traço'); end if;
  if exists (select 1 from public.colaboradores c where c.loja_id = v_loja and c.slug = v_slug and c.id is distinct from p_id) then
    perform interno.erro('slug_repetido', 'Já existe colaborador com esse link nesta loja');
  end if;
  if v_pin is not null and v_pin !~ '^\d{4,6}$' then perform interno.erro('pin_invalido', 'PIN com 4 a 6 números'); end if;
  if p_id is null then
    if v_pin is null then perform interno.erro('pin_obrigatorio', 'Informe o PIN'); end if;
    insert into public.colaboradores (loja_id, usuario_id, nome, slug, pin_hash, meta_mensal, comissao_pct, cor, ativo)
    values (v_loja, v_usuario, v_nome, v_slug, extensions.crypt(v_pin, extensions.gen_salt('bf')),
            coalesce((p_dados ->> 'meta_mensal')::numeric, 2500), (p_dados ->> 'comissao_pct')::numeric, p_dados ->> 'cor', coalesce((p_dados ->> 'ativo')::boolean, true))
    returning id into rid;
  else
    update public.colaboradores set loja_id = v_loja, usuario_id = v_usuario,
      nome = v_nome, slug = v_slug, pin_hash = case when v_pin is not null then extensions.crypt(v_pin, extensions.gen_salt('bf')) else pin_hash end,
      meta_mensal = coalesce((p_dados ->> 'meta_mensal')::numeric, meta_mensal),
      comissao_pct = case when p_dados ? 'comissao_pct' then (p_dados ->> 'comissao_pct')::numeric else comissao_pct end,
      cor = coalesce(p_dados ->> 'cor', cor), ativo = coalesce((p_dados ->> 'ativo')::boolean, ativo)
    where id = p_id returning id into rid;
  end if;
  return rid;
end
$$;
comment on function public.salvar_colaborador(uuid, jsonb) is 'area=loja; telas=O06,O08; situacao=pronta; Nome, loja (PNZ/LEM), link (slug), PIN 4-6 números (guardado com bcrypt), meta, comissão própria, cor, ativo, usuário do PDV (existente e da loja). Na edição exige acesso à loja atual e à de destino.';

-- Base: 0900. Mudança: leitura filtrada pelas lojas visíveis (pedidos abertos, por loja e próximos eventos). O resto é igual.
create or replace function public.donos_visao_geral(p_loja text default null, p_periodo text default 'mes')
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  lid uuid := case when nullif(p_loja, '') is null or upper(p_loja) = 'ALL' then null else interno.loja_por_codigo(p_loja) end;
  d1 date; d2 date;
begin
  perform interno.exigir_permissao(u.id, 'loja.painel');
  select de, ate into d1, d2 from interno.periodo(p_periodo);
  return (with v as (
      select v.* from public.vendas v
      where v.situacao in ('finalizada', 'importada') and v.origem_dav_id is null and v.numero is not null
        and (lid is null or v.loja_id = lid) and v.loja_id = any (interno.rls_lojas_visiveis())
        and interno.data_local(v.finalizada_em) between d1 and d2)
    select jsonb_build_object(
      'de', d1, 'ate', d2,
      'faturamento', (select coalesce(sum(total), 0) from v),
      'vendas', (select count(*) from v),
      'ticket_medio', (select coalesce(round(avg(total), 2), 0) from v),
      'por_loja', (select coalesce(jsonb_agg(x), '[]') from (select l.codigo, coalesce(sum(v.total), 0) as total, count(v.id) as vendas
                   from public.lojas l left join v on v.loja_id = l.id where (lid is null or l.id = lid) and l.id = any (interno.rls_lojas_visiveis())
                   group by l.codigo order by l.codigo) x),
      'por_origem', (select coalesce(jsonb_agg(x), '[]') from (select v.origem, v.tipo, sum(v.total) as total, count(*) as vendas from v group by 1, 2) x),
      'por_dia', (select coalesce(jsonb_agg(x order by x.dia), '[]') from (select interno.data_local(v.finalizada_em) as dia, l.codigo as loja, sum(v.total) as total
                  from v join public.lojas l on l.id = v.loja_id group by 1, 2) x),
      'top_produtos', (select coalesce(jsonb_agg(x), '[]') from (select i.descricao, sum(i.quantidade)::int as quantidade, sum(i.total) as total
                       from v join public.venda_itens i on i.venda_id = v.id and not i.cancelado group by i.descricao order by sum(i.total) desc limit 5) x),
      'pedidos_abertos', (select count(*) from public.pedidos_site p where (lid is null or p.loja_id = lid) and p.loja_id = any (interno.rls_lojas_visiveis())
                          and p.situacao not in ('concluido', 'cancelado')),
      'proximos_eventos', (select coalesce(jsonb_agg(x order by x.data, x.hora), '[]') from (select e.id, e.titulo, e.tipo, e.data, e.hora, e.responsavel
                           from public.agenda_eventos e where e.data >= public.hoje() and (lid is null or e.loja_id is null or e.loja_id = lid)
                           and (e.loja_id is null or e.loja_id = any (interno.rls_lojas_visiveis()))
                           order by e.data, e.hora limit 5) x)
    ) from (select 1) s);
end
$$;
comment on function public.donos_visao_geral(text, text) is 'area=loja; telas=O02; situacao=pronta; retorno=DonosVisaoGeral; Faturamento (PDV + site) por loja, origem e dia, ticket médio, top 5, pedidos abertos e próximos eventos. Período: hoje, semana, mes, ano. Loja: PNZ, LEM ou ALL. Só das lojas que o usuário vê.';

-- Base: 0900. Mudança: despesas, a pagar e comissões a pagar só das lojas que o usuário vê (a receita já filtrava). O resto é igual.
create or replace function public.donos_financeiro(p_loja text default null, p_periodo text default 'mes')
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  lid uuid := case when nullif(p_loja, '') is null or upper(p_loja) = 'ALL' then null else interno.loja_por_codigo(p_loja) end;
  d1 date; d2 date;
begin
  perform interno.exigir_permissao(u.id, 'loja.painel');
  select de, ate into d1, d2 from interno.periodo(p_periodo);
  return (with v as (
      select v.* from public.vendas v
      where v.situacao in ('finalizada', 'importada') and v.origem_dav_id is null and v.numero is not null
        and (lid is null or v.loja_id = lid) and v.loja_id = any (interno.rls_lojas_visiveis())
        and interno.data_local(v.finalizada_em) between d1 and d2)
    select jsonb_build_object(
      'de', d1, 'ate', d2,
      'receita_bruta', (select coalesce(sum(subtotal), 0) from v),
      'descontos', (select coalesce(sum(desconto_itens + desconto_valor), 0) from v),
      'receita', (select coalesce(sum(total), 0) from v),
      'custo_produtos', (select coalesce(sum(i.quantidade * coalesce(i.custo_unitario, 0)), 0) from v join public.venda_itens i on i.venda_id = v.id and not i.cancelado),
      'despesas', (select coalesce(sum(cp.valor), 0) from public.contas_pagar cp where cp.situacao <> 'cancelada' and (lid is null or cp.loja_id = lid)
                   and cp.loja_id = any (interno.rls_lojas_visiveis()) and cp.vencimento between d1 and d2),
      'despesas_por_categoria', (select coalesce(jsonb_agg(x), '[]') from (select cp.categoria, sum(cp.valor) as total from public.contas_pagar cp
                   where cp.situacao <> 'cancelada' and (lid is null or cp.loja_id = lid) and cp.loja_id = any (interno.rls_lojas_visiveis())
                   and cp.vencimento between d1 and d2 group by 1 order by 2 desc) x),
      'a_pagar', (select coalesce(jsonb_agg(x order by x.vencimento), '[]') from (select cp.id, cp.descricao, cp.categoria, l.codigo as loja,
                   cp.valor - cp.pago_valor as valor, cp.vencimento from public.contas_pagar cp join public.lojas l on l.id = cp.loja_id
                   where cp.situacao = 'aberta' and (lid is null or cp.loja_id = lid) and cp.loja_id = any (interno.rls_lojas_visiveis())
                   order by cp.vencimento limit 50) x),
      'comissoes_a_pagar', (select coalesce(sum(cm.valor), 0) from public.comissoes cm join public.colaboradores co on co.id = cm.colaborador_id
                            where cm.situacao = 'a_receber' and (lid is null or co.loja_id = lid) and co.loja_id = any (interno.rls_lojas_visiveis()))
    ) from (select 1) s);
end
$$;
comment on function public.donos_financeiro(text, text) is 'area=loja; telas=O03; situacao=pronta; retorno=DonosFinanceiro; Receita, descontos, custo real dos produtos, despesas (contas a pagar) por categoria, a pagar e comissões a pagar. Só das lojas que o usuário vê.';

-- Base: 0900. Mudança: só compromissos das lojas que o usuário vê (e das "duas").
create or replace function public.donos_agenda(p_de date, p_ate date, p_loja text default null)
returns table (id uuid, loja text, titulo text, tipo text, data date, hora time, responsavel text)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  lid uuid := case when nullif(p_loja, '') is null or upper(p_loja) = 'ALL' then null else interno.loja_por_codigo(p_loja) end;
begin
  perform interno.exigir_permissao(u.id, 'loja.painel');
  return query select e.id, coalesce(l.codigo, 'ALL'), e.titulo, e.tipo, e.data, e.hora, e.responsavel
  from public.agenda_eventos e left join public.lojas l on l.id = e.loja_id
  where e.data between p_de and p_ate and (lid is null or e.loja_id is null or e.loja_id = lid)
    and (e.loja_id is null or e.loja_id = any (interno.rls_lojas_visiveis()))
  order by e.data, e.hora nulls first;
end
$$;
comment on function public.donos_agenda(date, date, text) is 'area=loja; telas=O07,O02; situacao=pronta; Compromissos do período (tipos: captacao, reuniao, fornecedor, pagamento, campanha, folga). Só das lojas que o usuário vê (e dos compromissos das duas).';

-- Base: 0900. Mudança: compromisso conferido por loja (a atual e a de destino); id inexistente recusado; sem a chave "loja" na edição mantém a loja.
create or replace function public.salvar_evento_agenda(p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  ev public.agenda_eventos;
  rid uuid;
  lid uuid;
begin
  perform interno.exigir_permissao(u.id, 'loja.painel');
  if nullif(trim(coalesce(p_dados ->> 'titulo', '')), '') is null then perform interno.erro('titulo_obrigatorio', 'Informe o título'); end if;
  if (p_dados ->> 'data') is null then perform interno.erro('data_obrigatoria', 'Informe a data'); end if;
  if p_id is not null then
    select * into ev from public.agenda_eventos where id = p_id for update;
    if not found then perform interno.erro('evento_inexistente', 'Compromisso não encontrado'); end if;
    perform interno.exigir_loja_agenda(u.id, ev.loja_id);
  end if;
  if p_id is not null and not (p_dados ? 'loja') then
    lid := ev.loja_id;
  elsif nullif(p_dados ->> 'loja', '') is null or upper(p_dados ->> 'loja') = 'ALL' then
    lid := null;
  else
    lid := interno.loja_por_codigo(p_dados ->> 'loja');
  end if;
  perform interno.exigir_loja_agenda(u.id, lid);
  if p_id is null then
    insert into public.agenda_eventos (loja_id, titulo, tipo, data, hora, responsavel, criado_por)
    values (lid, trim(p_dados ->> 'titulo'), coalesce(p_dados ->> 'tipo', 'reuniao'), (p_dados ->> 'data')::date, nullif(p_dados ->> 'hora', '')::time,
            nullif(trim(coalesce(p_dados ->> 'responsavel', '')), ''), u.id) returning id into rid;
  else
    update public.agenda_eventos set loja_id = lid, titulo = trim(p_dados ->> 'titulo'), tipo = coalesce(p_dados ->> 'tipo', tipo), data = (p_dados ->> 'data')::date,
      hora = nullif(p_dados ->> 'hora', '')::time, responsavel = nullif(trim(coalesce(p_dados ->> 'responsavel', '')), '')
    where id = p_id returning id into rid;
  end if;
  return rid;
end
$$;
comment on function public.salvar_evento_agenda(uuid, jsonb) is 'area=loja; telas=O07; situacao=pronta; Novo compromisso ou edição: titulo, tipo, data, hora, loja (PNZ, LEM, ALL), responsável. Compromisso de uma loja exige ver a loja; o das duas (ALL) exige ver as duas. Na edição, sem a chave loja mantém a loja.';

-- Base: 0900. Mudança: compromisso precisa existir e ser de loja que o usuário vê (o das duas exige ver as duas).
create or replace function public.excluir_evento_agenda(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  ev public.agenda_eventos;
begin
  perform interno.exigir_permissao(u.id, 'loja.painel');
  select * into ev from public.agenda_eventos where id = p_id for update;
  if not found then perform interno.erro('evento_inexistente', 'Compromisso não encontrado'); end if;
  perform interno.exigir_loja_agenda(u.id, ev.loja_id);
  delete from public.agenda_eventos where id = ev.id;
end
$$;
comment on function public.excluir_evento_agenda(uuid) is 'area=loja; telas=O07; situacao=pronta; Exclui o compromisso (precisa existir e ser de loja que o usuário vê; o das duas lojas exige ver as duas).';

-- Base: 0900. Mudança: colaborador e tarefa conferidos pela loja; id inexistente recusado (antes devolvia null ou o próprio id sem ter feito nada).
create or replace function public.salvar_tarefa(p_id uuid, p_colaborador_id uuid, p_texto text, p_excluir boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  t public.tarefas;
  c public.colaboradores;
  rid uuid;
begin
  perform interno.exigir_permissao(u.id, 'loja.equipe');
  if coalesce(p_excluir, false) or p_id is not null then
    -- exclusão e edição: a tarefa precisa existir (e, se o colaborador veio, ser dele) e a loja do dono precisa ser visível
    select * into t from public.tarefas where id = p_id and (p_colaborador_id is null or colaborador_id = p_colaborador_id) for update;
    if not found then perform interno.erro('tarefa_inexistente', 'Tarefa não encontrada'); end if;
    select * into c from public.colaboradores where id = t.colaborador_id;
    perform interno.exigir_loja(u.id, c.loja_id);
    if coalesce(p_excluir, false) then
      delete from public.tarefas where id = t.id;
      return t.id;
    end if;
  end if;
  if nullif(trim(coalesce(p_texto, '')), '') is null then perform interno.erro('texto_obrigatorio', 'Descreva a tarefa'); end if;
  if p_id is null then
    select * into c from public.colaboradores where id = p_colaborador_id;
    if not found then perform interno.erro('colaborador_inexistente', 'Colaborador não encontrado'); end if;
    perform interno.exigir_loja(u.id, c.loja_id);
    insert into public.tarefas (colaborador_id, texto, criado_por) values (c.id, trim(p_texto), u.id) returning id into rid;
  else
    update public.tarefas set texto = trim(p_texto) where id = t.id returning id into rid;
  end if;
  return rid;
end
$$;
comment on function public.salvar_tarefa(uuid, uuid, text, boolean) is 'area=loja; telas=O06; situacao=pronta; Nova tarefa para o colaborador, edição ou exclusão. O colaborador (ou o dono da tarefa) precisa ser de loja que o usuário vê; tarefa que não existe é recusada (tarefa_inexistente).';

-- Base: 0900. Mudança: loja sem linha em loja_config é recusada em vez de "gravar" nada.
create or replace function public.salvar_ajustes_loja(p_loja text, p_dados jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  lid uuid := interno.loja_por_codigo(p_loja);
begin
  perform interno.exigir_permissao(u.id, 'loja.painel');
  perform interno.exigir_loja(u.id, lid);
  begin
    update public.loja_config set comissao_pct = coalesce((p_dados ->> 'comissao_pct')::numeric, comissao_pct),
      margem_estimada_pct = coalesce((p_dados ->> 'margem_estimada_pct')::numeric, margem_estimada_pct),
      desconto_pix_pct = coalesce((p_dados ->> 'desconto_pix_pct')::numeric, desconto_pix_pct),
      promo_3por2 = coalesce((p_dados ->> 'promo_3por2')::boolean, promo_3por2),
      horarios = coalesce(p_dados -> 'horarios', horarios), eta = case when p_dados ? 'eta' then p_dados ->> 'eta' else eta end
    where loja_id = lid;
  exception when check_violation then
    perform interno.erro('valor_fora_do_limite', 'Valor fora do limite (comissão até 50%, Pix até 30%)');
  end;
  if not found then perform interno.erro('config_inexistente', 'A loja não tem ajustes cadastrados'); end if;
end
$$;
comment on function public.salvar_ajustes_loja(text, jsonb) is 'area=loja; telas=O08; situacao=pronta; Comissão %, margem estimada, desconto Pix, 3 por 2, horários e prazo de entrega da loja.';

-- Base: 0900. Mudança: edição de bairro que não existe (ou é de outra loja) é recusada; nome repetido na loja tem erro próprio.
create or replace function public.salvar_bairro_entrega(p_id uuid, p_loja text, p_nome text, p_taxa numeric, p_ativo boolean default true)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  lid uuid := interno.loja_por_codigo(p_loja);
  rid uuid;
begin
  perform interno.exigir_permissao(u.id, 'loja.painel');
  perform interno.exigir_loja(u.id, lid);
  if nullif(trim(coalesce(p_nome, '')), '') is null or coalesce(p_taxa, -1) < 0 then perform interno.erro('dados_invalidos', 'Informe o bairro e a taxa'); end if;
  if exists (select 1 from public.bairros_entrega b where b.loja_id = lid and b.nome = trim(p_nome) and b.id is distinct from p_id) then
    perform interno.erro('bairro_repetido', 'Já existe esse bairro nesta loja');
  end if;
  if p_id is null then
    insert into public.bairros_entrega (loja_id, nome, taxa, ativo) values (lid, trim(p_nome), round(p_taxa, 2), coalesce(p_ativo, true)) returning id into rid;
  else
    update public.bairros_entrega set nome = trim(p_nome), taxa = round(p_taxa, 2), ativo = coalesce(p_ativo, true) where id = p_id and loja_id = lid returning id into rid;
    if rid is null then perform interno.erro('bairro_inexistente', 'Bairro não encontrado nesta loja'); end if;
  end if;
  return rid;
end
$$;
comment on function public.salvar_bairro_entrega(uuid, text, text, numeric, boolean) is 'area=loja; telas=O08; situacao=pronta; Bairro atendido e taxa de entrega. Edição de bairro que não existe na loja é recusada (bairro_inexistente); nome repetido na loja, bairro_repetido.';

-- RLS: leitura direta só das lojas que o usuário vê ----------------------------------------------------------------------------

drop policy if exists comissoes_ler on public.comissoes;
create policy comissoes_ler on public.comissoes for select to authenticated
  using ((select interno.rls_tem_permissao('loja.equipe'))
         and exists (select 1 from public.colaboradores c where c.id = colaborador_id and c.loja_id = any ((select interno.rls_lojas_visiveis())::uuid[])));

drop policy if exists tarefas_ler on public.tarefas;
create policy tarefas_ler on public.tarefas for select to authenticated
  using ((select interno.rls_tem_permissao('loja.equipe'))
         and exists (select 1 from public.colaboradores c where c.id = colaborador_id and c.loja_id = any ((select interno.rls_lojas_visiveis())::uuid[])));

drop policy if exists agenda_eventos_ler on public.agenda_eventos;
create policy agenda_eventos_ler on public.agenda_eventos for select to authenticated
  using ((select interno.rls_tem_permissao('loja.painel'))
         and (loja_id is null or loja_id = any ((select interno.rls_lojas_visiveis())::uuid[])));

do $$ begin perform interno.aplicar_grants(); end $$;
