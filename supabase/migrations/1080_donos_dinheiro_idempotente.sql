-- 1080 · Dinheiro do painel dos donos: pagar_conta, salvar_conta_pagar e pagar_comissoes aceitam p_uuid_local (idempotência, padrão da 1010);
-- pagar_comissoes ganha p_total_esperado (recusa total_mudou).
-- Resposta perdida + nova tentativa com o mesmo uuid devolve o que já foi feito em vez de pagar/criar de novo (conta paga duas vezes sai duas
-- vezes do Caixa geral; conta a pagar criada duas vezes é despesa em dobro).
-- Ordem em cada RPC: o registro e a loja (e a permissão) → repetição (devolve o que já existe) → regras. A repetição vem antes das regras porque
-- depois da primeira tentativa a conta já está paga, a comissão já foi quitada e o total já é outro.
-- O uuid fica em lancamentos.uuid_local (pagar_conta), contas_pagar.uuid_local (salvar_conta_pagar) e comissao_pagamentos.uuid_local
-- (pagar_comissoes), cada um com índice único parcial. Mesmo uuid com outros dados é recusado com uuid_local_em_uso. Duas tentativas ao mesmo
-- tempo com o mesmo uuid são serializadas por trava (advisory lock) da transação, e o índice único é a última barreira.
-- As assinaturas mudam (novo parâmetro opcional no fim): as antigas saem para não ficar sobrecarga ambígua. Chamadas por nome seguem valendo.
--
-- pagar_comissoes:
--  * p_total_esperado: o total que o dono viu na tela. Se vier e for diferente do total a receber no momento (lido com as linhas travadas),
--    recusa total_mudou e não paga nada (uma comissão criada entre a tela e o clique deixava de ser vista e era paga junto). O erro traz o
--    total de agora no detalhe. Sem o parâmetro, o comportamento é o de antes.
--  * as linhas a receber são travadas (for update, em ordem de id) e só elas são quitadas: comissão que entra durante a chamada fica a receber.
--  * cada pagamento que quita alguma comissão grava uma linha em comissao_pagamentos (colaborador, total, quantidade, quem e quando) e liga as
--    comissões a ela (comissoes.pagamento_id). Com p_uuid_local, mesmo pagamento de total zero fica gravado, para a repetição devolver zero.
--  * NÃO cria lançamento no Caixa geral: se a comissão paga sai do caixa é decisão do dono (pendente).
-- pagar_conta: o uuid vai no lançamento de saída. Repetição com p_valor nulo vale quando a conta já está paga (quem pagou "o que falta" não
-- consegue repetir com outro valor); com p_valor, o valor tem de ser o mesmo do lançamento.
-- salvar_conta_pagar: o uuid só vale na criação (p_id nulo); na edição é ignorado (editar duas vezes com os mesmos dados dá no mesmo).
-- Base: 1070 (pagar_conta, salvar_conta_pagar, pagar_comissoes).
--
-- Reverter: restaurar as funções da 1070 (drop das novas assinaturas antes) e
--   alter table public.comissoes drop column pagamento_id; drop table public.comissao_pagamentos;
--   drop index contas_pagar_uuid_local, lancamentos_uuid_local; alter table public.contas_pagar drop column uuid_local; alter table public.lancamentos drop column uuid_local;

alter table public.lancamentos add column if not exists uuid_local uuid;
create unique index if not exists lancamentos_uuid_local on public.lancamentos (uuid_local) where uuid_local is not null;
alter table public.contas_pagar add column if not exists uuid_local uuid;
create unique index if not exists contas_pagar_uuid_local on public.contas_pagar (uuid_local) where uuid_local is not null;

create table if not exists public.comissao_pagamentos (
  id             uuid primary key default gen_random_uuid(),
  loja_id        uuid not null references public.lojas(id),
  colaborador_id uuid not null references public.colaboradores(id) on delete cascade,
  total          numeric(12,2) not null check (total >= 0),
  qtd            integer not null check (qtd >= 0),
  uuid_local     uuid,
  pago_por       uuid references public.usuarios(id),
  pago_em        timestamptz not null default public.agora()
);
create unique index if not exists comissao_pagamentos_uuid_local on public.comissao_pagamentos (uuid_local) where uuid_local is not null;
create index if not exists comissao_pagamentos_colaborador on public.comissao_pagamentos (colaborador_id, pago_em desc);
alter table public.comissao_pagamentos enable row level security;
drop policy if exists comissao_pagamentos_ler on public.comissao_pagamentos;
create policy comissao_pagamentos_ler on public.comissao_pagamentos for select to authenticated
  using ((select interno.rls_tem_permissao('loja.equipe')) and loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
select interno.marcar_tabela_teste('public.comissao_pagamentos');

alter table public.comissoes add column if not exists pagamento_id uuid references public.comissao_pagamentos(id) on delete set null;

drop function if exists public.pagar_conta(uuid, uuid, numeric);
drop function if exists public.salvar_conta_pagar(uuid, uuid, jsonb);
drop function if exists public.pagar_comissoes(uuid);

-- Base: 1070.
create or replace function public.pagar_conta(p_conta_pagar_id uuid, p_conta_id uuid, p_valor numeric default null, p_uuid_local uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  cp public.contas_pagar;
  ct public.contas;
  ex public.lancamentos;
  v numeric;
begin
  select * into cp from public.contas_pagar where id = p_conta_pagar_id for update;
  if not found then perform interno.erro('conta_invalida', 'Conta não encontrada ou já paga'); end if;
  perform interno.exigir_loja(u.id, cp.loja_id);
  if not (interno.tem_permissao(u.id, 'financeiro.pagar') or interno.tem_permissao(u.id, 'loja.painel')) then
    perform interno.erro('sem_permissao', 'Você não tem permissão para esta função');
  end if;
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('conta_pagar_pagamento:' || p_uuid_local::text, 0));
    select * into ex from public.lancamentos l where l.uuid_local = p_uuid_local;
    if found then
      if ex.origem_tabela is distinct from 'contas_pagar' or ex.origem_id is distinct from cp.id or ex.conta_id is distinct from p_conta_id
         or (p_valor is not null and ex.valor is distinct from round(p_valor, 2)) or (p_valor is null and cp.situacao <> 'paga') then
        perform interno.erro('uuid_local_em_uso', 'Este pagamento já foi registrado com outros dados');
      end if;
      return;
    end if;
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
  insert into public.lancamentos (loja_id, conta_id, tipo, categoria, descricao, valor, data, origem_tabela, origem_id, usuario_id, uuid_local)
  values (cp.loja_id, p_conta_id, 'saida', cp.categoria, cp.descricao, v, public.hoje(), 'contas_pagar', cp.id, u.id, p_uuid_local);
end
$$;
comment on function public.pagar_conta(uuid, uuid, numeric, uuid) is 'area=financeiro; telas=O03,H23; situacao=pronta; Paga (ou paga parte de) uma conta a pagar, saindo da conta escolhida (existente, ativa e da mesma loja da conta a pagar), na data de hoje. Idempotente por p_uuid_local: repetir o mesmo uuid não paga de novo; o uuid com outros dados é recusado (uuid_local_em_uso).';

-- Base: 1070.
create or replace function public.salvar_conta_pagar(p_id uuid, p_loja_id uuid, p_dados jsonb, p_uuid_local uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  cp public.contas_pagar;
  ex public.contas_pagar;
  rid uuid;
  v_forn uuid;
  v_valor numeric;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  if not (interno.tem_permissao(u.id, 'financeiro.pagar') or interno.tem_permissao(u.id, 'loja.painel')) then
    perform interno.erro('sem_permissao', 'Você não tem permissão para esta função');
  end if;
  if p_id is null and p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('conta_pagar_nova:' || p_uuid_local::text, 0));
    select * into ex from public.contas_pagar c where c.uuid_local = p_uuid_local;
    if found then
      if ex.loja_id <> p_loja_id or ex.descricao is distinct from trim(p_dados ->> 'descricao')
         or ex.categoria is distinct from coalesce(nullif(p_dados ->> 'categoria', ''), 'Outros') or ex.documento is distinct from (p_dados ->> 'documento')
         or ex.valor is distinct from round((p_dados ->> 'valor')::numeric, 2) or ex.vencimento is distinct from (p_dados ->> 'vencimento')::date
         or ex.fornecedor_id is distinct from nullif(p_dados ->> 'fornecedor_id', '')::uuid then
        perform interno.erro('uuid_local_em_uso', 'Esta conta a pagar já foi lançada com outros dados');
      end if;
      return ex.id;
    end if;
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
    insert into public.contas_pagar (loja_id, fornecedor_id, descricao, categoria, documento, valor, vencimento, criado_por, uuid_local)
    values (p_loja_id, v_forn, trim(p_dados ->> 'descricao'), coalesce(nullif(p_dados ->> 'categoria', ''), 'Outros'),
            p_dados ->> 'documento', v_valor, (p_dados ->> 'vencimento')::date, u.id, p_uuid_local)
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
comment on function public.salvar_conta_pagar(uuid, uuid, jsonb, uuid) is 'area=financeiro; telas=O03,H23; situacao=pronta; Nova conta a pagar ou edição (descrição, categoria, fornecedor, documento, valor, vencimento). Fornecedor precisa existir; o valor não pode ficar abaixo do já pago (igual ao pago fecha a conta). Idempotente na criação por p_uuid_local: repetir o mesmo uuid devolve a conta já criada; o uuid com outros dados é recusado (uuid_local_em_uso). Na edição o uuid é ignorado.';

-- Base: 1070.
create or replace function public.pagar_comissoes(p_colaborador_id uuid, p_total_esperado numeric default null, p_uuid_local uuid default null)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  c public.colaboradores;
  ex public.comissao_pagamentos;
  ids uuid[];
  total numeric;
  pid uuid;
begin
  perform interno.exigir_permissao(u.id, 'loja.equipe');
  select * into c from public.colaboradores where id = p_colaborador_id;
  if not found then perform interno.erro('colaborador_inexistente', 'Colaborador não encontrado'); end if;
  perform interno.exigir_loja(u.id, c.loja_id);
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('comissao_pagamento:' || p_uuid_local::text, 0));
    select * into ex from public.comissao_pagamentos p where p.uuid_local = p_uuid_local;
    if found then
      if ex.colaborador_id <> c.id or (p_total_esperado is not null and ex.total is distinct from round(p_total_esperado, 2)) then
        perform interno.erro('uuid_local_em_uso', 'Este pagamento de comissões já foi registrado com outros dados');
      end if;
      return ex.total;
    end if;
  end if;
  -- trava as comissões a receber (em ordem de id, sem espera circular) e soma o que está a receber agora
  select coalesce(array_agg(x.id), '{}'), coalesce(sum(x.valor), 0) into ids, total
  from (select cm.id, cm.valor from public.comissoes cm where cm.colaborador_id = c.id and cm.situacao = 'a_receber' order by cm.id for update) x;
  if p_total_esperado is not null and round(p_total_esperado, 2) <> total then
    perform interno.erro('total_mudou', 'O total a pagar mudou: agora são ' || interno.reais(total) || '. Confira e tente de novo', total::text);
  end if;
  if cardinality(ids) > 0 or p_uuid_local is not null then
    insert into public.comissao_pagamentos (loja_id, colaborador_id, total, qtd, uuid_local, pago_por)
    values (c.loja_id, c.id, total, cardinality(ids), p_uuid_local, u.id) returning id into pid;
    update public.comissoes set situacao = 'paga', pago_em = public.agora(), pago_por = u.id, pagamento_id = pid where id = any (ids);
  end if;
  return total;
end
$$;
comment on function public.pagar_comissoes(uuid, numeric, uuid) is 'area=loja; telas=O06,O03; situacao=pronta; Marca como pagas as comissões a receber do colaborador e devolve o total. p_total_esperado (o total que o dono viu): se vier e for diferente do total a receber no momento, recusa total_mudou (detalhe = o total de agora) e não paga. Idempotente por p_uuid_local: repetir o mesmo uuid devolve o total já pago; o uuid com outros dados é recusado (uuid_local_em_uso). Não cria lançamento no Caixa geral.';

do $$ begin perform interno.aplicar_grants(); end $$;
