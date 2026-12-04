-- 1010 · Caixa: sangria, suprimento e crédito lançado aceitam p_uuid_local (idempotência, no padrão de estoque_transferir).
-- Resposta perdida + nova tentativa com o mesmo uuid devolve o movimento já feito em vez de lançar de novo (sangria em dobro tira
-- dinheiro da gaveta duas vezes no papel; crédito em dobro dá saldo a mais ao cliente).
-- Ordem em cada RPC: caixa e loja → repetição (devolve o que já existe) → caixa fechado, valores e token → regras.
-- A repetição vem antes do token porque o token é de uso único: na nova tentativa ele já foi gasto pela primeira.
-- O uuid fica em movimentos_caixa.uuid_local (um índice único só para os três tipos). Mesmo uuid com outros dados (outro caixa, tipo,
-- valor, justificativa, destino, conta a pagar, cliente ou forma) é recusado com uuid_local_em_uso. Duas tentativas ao mesmo tempo
-- com o mesmo uuid são serializadas por trava (advisory lock) da transação, e o índice único é a última barreira.
-- As assinaturas mudam (novo p_uuid_local no fim, opcional): as antigas saem para não ficar sobrecarga ambígua. Chamadas por nome seguem valendo.
--
-- Reverter: restaurar as funções da 0400/0944 (drop das novas assinaturas antes) e
--   drop index movimentos_caixa_uuid_local; alter table public.movimentos_caixa drop column uuid_local;

alter table public.movimentos_caixa add column if not exists uuid_local uuid;
create unique index if not exists movimentos_caixa_uuid_local on public.movimentos_caixa (uuid_local) where uuid_local is not null;

drop function if exists public.sangria(uuid, numeric, text, text, uuid, uuid);
drop function if exists public.suprimento(uuid, numeric, text, uuid);
drop function if exists public.lancar_credito_cliente(uuid, uuid, numeric, uuid, text, uuid);

-- D20, D20b: sangria. Base: 0944 (destino conta_banco ou pagamento_fornecedor, não passa da gaveta).
create or replace function public.sangria(
  p_caixa_id uuid, p_valor numeric, p_justificativa text, p_destino text default 'conta_banco', p_conta_pagar_id uuid default null,
  p_token uuid default null, p_uuid_local uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  c public.caixas;
  ex public.movimentos_caixa;
  gaveta numeric;
  cp record;
  mid uuid;
  aut uuid;
begin
  select * into c from public.caixas where id = p_caixa_id for update;
  if not found then perform interno.erro('caixa_inexistente', 'Caixa não encontrado'); end if;
  perform interno.exigir_loja(u.id, c.loja_id);
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('caixa_movimento:' || p_uuid_local::text, 0));
    select * into ex from public.movimentos_caixa m where m.uuid_local = p_uuid_local;
    if found then
      if ex.caixa_id <> c.id or ex.tipo <> 'sangria' or ex.valor is distinct from round(p_valor, 2)
         or ex.justificativa is distinct from trim(p_justificativa) or ex.destino is distinct from p_destino
         or ex.conta_pagar_id is distinct from p_conta_pagar_id then
        perform interno.erro('uuid_local_em_uso', 'Esta sangria já foi registrada com outros dados');
      end if;
      return ex.id;
    end if;
  end if;
  if c.fechado_em is not null then perform interno.erro('caixa_fechado', 'Caixa fechado'); end if;
  if coalesce(p_valor, 0) <= 0 then perform interno.erro('valor_invalido', 'Informe um valor maior que zero'); end if;
  if nullif(trim(coalesce(p_justificativa, '')), '') is null then perform interno.erro('justificativa_obrigatoria', 'Informe a justificativa'); end if;
  if p_destino not in ('conta_banco', 'pagamento_fornecedor') then perform interno.erro('destino_invalido', 'Escolha o destino'); end if;
  gaveta := (interno.resumo_caixa(c.id) ->> 'dinheiro_gaveta')::numeric;
  if p_valor > gaveta then
    perform interno.erro('sangria_maior_que_gaveta', 'A sangria não pode passar do dinheiro na gaveta (' || interno.reais(gaveta) || ')');
  end if;
  aut := interno.autorizacao('caixa.sangria', p_token, 'caixas', c.id, jsonb_build_object('valor', p_valor), c.loja_id, p_justificativa);
  if p_destino = 'pagamento_fornecedor' then
    select * into cp from public.contas_pagar where id = p_conta_pagar_id and loja_id = c.loja_id for update;
    if not found or cp.situacao <> 'aberta' then perform interno.erro('conta_invalida', 'Escolha a conta a pagar em aberto'); end if;
    if p_valor > cp.valor - cp.pago_valor then
      perform interno.erro('valor_acima_conta', 'O valor passa do que falta pagar da conta (' || interno.reais(cp.valor - cp.pago_valor) || ')');
    end if;
  end if;
  insert into public.movimentos_caixa (caixa_id, loja_id, tipo, valor, justificativa, destino, conta_pagar_id, usuario_id, autorizador_id, uuid_local)
  values (c.id, c.loja_id, 'sangria', round(p_valor, 2), trim(p_justificativa), p_destino, p_conta_pagar_id, u.id, interno.autorizador_de(aut), p_uuid_local)
  returning id into mid;
  if p_destino = 'pagamento_fornecedor' then
    update public.contas_pagar set pago_valor = pago_valor + round(p_valor, 2),
      situacao = case when pago_valor + round(p_valor, 2) >= valor then 'paga' else 'aberta' end,
      pago_em = case when pago_valor + round(p_valor, 2) >= valor then public.agora() else pago_em end
    where id = p_conta_pagar_id;
  end if;
  insert into public.lancamentos (loja_id, conta_id, tipo, categoria, descricao, valor, data, origem_tabela, origem_id, caixa_id, usuario_id)
  values (c.loja_id,
          case when p_destino = 'conta_banco' then (select id from public.contas where loja_id = c.loja_id and tipo = 'banco' order by criado_em limit 1)
               else (select id from public.contas where loja_id = c.loja_id and tipo = 'caixa' order by criado_em limit 1) end,
          case when p_destino = 'conta_banco' then 'entrada' else 'saida' end,
          case when p_destino = 'conta_banco' then 'Sangria' else 'Fornecedor' end,
          'Sangria · ' || trim(p_justificativa), round(p_valor, 2), public.hoje(), 'movimentos_caixa', mid, c.id, u.id);
  return mid;
end
$$;
comment on function public.sangria(uuid, numeric, text, text, uuid, uuid, uuid) is 'area=caixa; telas=D20,D20b; situacao=pronta; Valor + justificativa, marcada no caixa. Não passa do dinheiro na gaveta. Destino conta_banco ou pagamento_fornecedor (dá baixa na conta a pagar, P9). Entra no Caixa geral. Idempotente por p_uuid_local: repetir o mesmo uuid devolve a sangria já feita, sem lançar de novo e sem pedir o token outra vez; o uuid com outros dados é recusado (uuid_local_em_uso).';

-- D20: suprimento. Base: 0400.
create or replace function public.suprimento(
  p_caixa_id uuid, p_valor numeric, p_justificativa text, p_token uuid default null, p_uuid_local uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  c public.caixas;
  ex public.movimentos_caixa;
  mid uuid;
  aut uuid;
begin
  select * into c from public.caixas where id = p_caixa_id for update;
  if not found then perform interno.erro('caixa_inexistente', 'Caixa não encontrado'); end if;
  perform interno.exigir_loja(u.id, c.loja_id);
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('caixa_movimento:' || p_uuid_local::text, 0));
    select * into ex from public.movimentos_caixa m where m.uuid_local = p_uuid_local;
    if found then
      if ex.caixa_id <> c.id or ex.tipo <> 'suprimento' or ex.valor is distinct from round(p_valor, 2)
         or ex.justificativa is distinct from trim(p_justificativa) then
        perform interno.erro('uuid_local_em_uso', 'Este suprimento já foi registrado com outros dados');
      end if;
      return ex.id;
    end if;
  end if;
  if c.fechado_em is not null then perform interno.erro('caixa_fechado', 'Caixa fechado'); end if;
  if coalesce(p_valor, 0) <= 0 then perform interno.erro('valor_invalido', 'Informe um valor maior que zero'); end if;
  if nullif(trim(coalesce(p_justificativa, '')), '') is null then perform interno.erro('justificativa_obrigatoria', 'Informe a justificativa'); end if;
  aut := interno.autorizacao('caixa.suprimento', p_token, 'caixas', c.id, jsonb_build_object('valor', p_valor), c.loja_id, p_justificativa);
  insert into public.movimentos_caixa (caixa_id, loja_id, tipo, valor, justificativa, usuario_id, autorizador_id, uuid_local)
  values (c.id, c.loja_id, 'suprimento', round(p_valor, 2), trim(p_justificativa), u.id, interno.autorizador_de(aut), p_uuid_local) returning id into mid;
  insert into public.lancamentos (loja_id, conta_id, tipo, categoria, descricao, valor, data, origem_tabela, origem_id, caixa_id, usuario_id)
  values (c.loja_id, (select id from public.contas where loja_id = c.loja_id and tipo = 'banco' order by criado_em limit 1), 'saida', 'Suprimento',
          'Suprimento · ' || trim(p_justificativa), round(p_valor, 2), public.hoje(), 'movimentos_caixa', mid, c.id, u.id);
  return mid;
end
$$;
comment on function public.suprimento(uuid, numeric, text, uuid, uuid) is 'area=caixa; telas=D20; situacao=pronta; Valor + justificativa, marcado no caixa, com data e operador. Entra no Caixa geral. Idempotente por p_uuid_local: repetir o mesmo uuid devolve o suprimento já feito, sem lançar de novo e sem pedir o token outra vez; o uuid com outros dados é recusado (uuid_local_em_uso).';

-- D21: crédito lançado no caixa. Base: 0400.
create or replace function public.lancar_credito_cliente(
  p_caixa_id uuid, p_cliente_id uuid, p_valor numeric, p_forma_id uuid, p_observacao text default null, p_token uuid default null,
  p_uuid_local uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  c public.caixas;
  ex public.movimentos_caixa;
  f record;
  mid uuid;
  aut uuid;
begin
  select * into c from public.caixas where id = p_caixa_id for update;
  if not found then perform interno.erro('caixa_inexistente', 'Caixa não encontrado'); end if;
  perform interno.exigir_loja(u.id, c.loja_id);
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('caixa_movimento:' || p_uuid_local::text, 0));
    select * into ex from public.movimentos_caixa m where m.uuid_local = p_uuid_local;
    if found then
      if ex.caixa_id <> c.id or ex.tipo <> 'credito_cliente' or ex.valor is distinct from round(p_valor, 2)
         or ex.cliente_id is distinct from p_cliente_id or ex.forma_id is distinct from p_forma_id
         or ex.justificativa is distinct from p_observacao then
        perform interno.erro('uuid_local_em_uso', 'Este crédito já foi lançado com outros dados');
      end if;
      return ex.id;
    end if;
  end if;
  if c.fechado_em is not null then perform interno.erro('caixa_fechado', 'Caixa fechado'); end if;
  if coalesce(p_valor, 0) <= 0 then perform interno.erro('valor_invalido', 'Informe um valor maior que zero'); end if;
  if not exists (select 1 from public.clientes where id = p_cliente_id) then perform interno.erro('cliente_inexistente', 'Cliente não encontrado'); end if;
  select * into f from public.formas_pagamento where id = p_forma_id and loja_id = c.loja_id and ativa;
  if not found or f.tipo in ('prazo', 'credito_cliente') then perform interno.erro('forma_invalida', 'Escolha a forma em que recebeu'); end if;
  aut := interno.autorizacao('caixa.credito_cliente', p_token, 'clientes', p_cliente_id, jsonb_build_object('valor', p_valor), c.loja_id, p_observacao);
  insert into public.movimentos_caixa (caixa_id, loja_id, tipo, valor, justificativa, forma_id, cliente_id, usuario_id, autorizador_id, uuid_local)
  values (c.id, c.loja_id, 'credito_cliente', round(p_valor, 2), p_observacao, f.id, p_cliente_id, u.id, interno.autorizador_de(aut), p_uuid_local) returning id into mid;
  perform interno.mover_credito(p_cliente_id, round(p_valor, 2), 'lancamento_caixa', 'Crédito lançado no caixa', null, c.id, f.id, p_observacao, u.id, aut);
  return mid;
end
$$;
comment on function public.lancar_credito_cliente(uuid, uuid, numeric, uuid, text, uuid, uuid) is 'area=caixa; telas=D21; situacao=pronta; Valor vira saldo do cliente e entra no fechamento do caixa (em dinheiro soma na gaveta). Token de caixa.credito_cliente (senha do administrador). Idempotente por p_uuid_local: repetir o mesmo uuid devolve o lançamento já feito, sem creditar de novo e sem pedir o token outra vez; o uuid com outros dados é recusado (uuid_local_em_uso).';

do $$ begin perform interno.aplicar_grants(); end $$;
