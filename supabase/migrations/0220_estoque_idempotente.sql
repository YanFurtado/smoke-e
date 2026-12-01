-- 0220 · Estoque idempotente: transferir, entrada e saída aceitam p_uuid_local.
-- Resposta perdida + nova tentativa com o mesmo uuid devolve a operação já feita em vez de mover o estoque em dobro.
-- Ordem em cada RPC: loja → repetição (devolve o que já existe) → permissão/token → regras. A repetição vem antes do token
-- porque o token é de uso único: na nova tentativa ele já foi gasto pela primeira (que gravou), e a tela não precisa pedir a senha de novo.
-- O uuid é por operação e fica gravado: em transferencias.uuid_local (a transferência) e estoque_movimentos.uuid_local (entrada/saída).
-- Mesmo uuid com outros dados (outra loja, produto ou local) é recusado com uuid_local_em_uso, para um erro da tela não engolir uma operação diferente.
-- Duas tentativas ao mesmo tempo com o mesmo uuid são serializadas por trava (advisory lock) da transação.

alter table public.transferencias add column if not exists uuid_local uuid;
create unique index if not exists transferencias_uuid_local on public.transferencias (uuid_local) where uuid_local is not null;

alter table public.estoque_movimentos add column if not exists uuid_local uuid;
create unique index if not exists estoque_movimentos_uuid_local on public.estoque_movimentos (uuid_local) where uuid_local is not null;

-- H07: transferir Fundo ↔ Frente. p_itens = [{"produto_id": "...", "quantidade": 3}, ...]
-- A assinatura muda (novo p_uuid_local): a antiga sai para não ficar sobrecarga ambígua.
drop function if exists public.estoque_transferir(uuid, text, text, jsonb, text, uuid);
create or replace function public.estoque_transferir(
  p_loja_id uuid, p_origem text, p_destino text, p_itens jsonb, p_observacao text default null, p_token uuid default null,
  p_uuid_local uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  tid uuid;
  num bigint;
  it record;
  doc text;
  ex public.transferencias;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('estoque_transferir:' || p_uuid_local::text, 0));
    select * into ex from public.transferencias t where t.uuid_local = p_uuid_local;
    if found then
      if ex.loja_id <> p_loja_id or ex.origem <> p_origem or ex.destino <> p_destino then
        perform interno.erro('uuid_local_em_uso', 'Esta transferência já foi registrada com outros dados');
      end if;
      return ex.id;
    end if;
  end if;
  perform interno.autorizacao('estoque.transferir', p_token, 'transferencias', null, null, p_loja_id);
  if p_origem not in ('frente', 'fundo') or p_destino not in ('frente', 'fundo') or p_origem = p_destino then
    perform interno.erro('rota_invalida', 'A transferência é só entre Fundo de loja e Frente de loja');
  end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    perform interno.erro('lista_vazia', 'Adicione os produtos a transferir');
  end if;
  num := interno.proximo_numero(p_loja_id, 'transferencia');
  doc := 'Transferência ' || num;
  insert into public.transferencias (loja_id, numero, origem, destino, observacao, usuario_id, uuid_local)
  values (p_loja_id, num, p_origem, p_destino, p_observacao, u.id, p_uuid_local) returning id into tid;
  for it in select (e ->> 'produto_id')::uuid as produto_id, sum((e ->> 'quantidade')::numeric) as qtd
            from jsonb_array_elements(p_itens) e group by 1 loop
    if it.qtd is null or it.qtd <= 0 or it.qtd <> trunc(it.qtd) then
      perform interno.erro('quantidade_invalida', 'Quantidades inteiras maiores que zero');
    end if;
    if it.qtd > interno.saldo(p_loja_id, it.produto_id, p_origem) - (case when p_origem = 'frente' then interno.reservado(p_loja_id, it.produto_id) else 0 end) then
      perform interno.erro('estoque_insuficiente', 'Estoque insuficiente em ' || interno.nome_local(p_origem) || ' para ' ||
        coalesce((select descricao from public.produtos where id = it.produto_id), 'o produto'));
    end if;
    insert into public.transferencia_itens (transferencia_id, produto_id, quantidade, custo_unitario)
    values (tid, it.produto_id, it.qtd::int, (select custo from public.produtos where id = it.produto_id));
    perform interno.mover_estoque(p_loja_id, it.produto_id, p_origem, -it.qtd::int, 'transferencia', null, p_observacao, 'transferencias', tid, doc, null, u.id);
    perform interno.mover_estoque(p_loja_id, it.produto_id, p_destino, it.qtd::int, 'transferencia', null, p_observacao, 'transferencias', tid, doc, null, u.id);
  end loop;
  return tid;
end
$$;
comment on function public.estoque_transferir(uuid, text, text, jsonb, text, uuid, uuid) is 'area=estoque; telas=H07; situacao=pronta; Transfere a lista entre Fundo e Frente na hora (sem aprovação). Não tira da frente o que está reservado em venda aberta. Idempotente por p_uuid_local: repetir o mesmo uuid devolve a transferência já feita, sem mover de novo e sem pedir o token outra vez; o uuid com outros dados é recusado (uuid_local_em_uso).';

-- H09: entrada manual no local aberto. Devolve o id do movimento. Idempotente por p_uuid_local.
drop function if exists public.estoque_entrada(uuid, uuid, text, integer, text, text, numeric, uuid);
create or replace function public.estoque_entrada(
  p_loja_id uuid, p_produto_id uuid, p_local text, p_quantidade integer, p_motivo text,
  p_observacao text default null, p_custo_unitario numeric default null, p_token uuid default null,
  p_uuid_local uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  p public.produtos;
  mov uuid;
  ex public.estoque_movimentos;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('estoque_movimento:' || p_uuid_local::text, 0));
    select * into ex from public.estoque_movimentos m where m.uuid_local = p_uuid_local;
    if found then
      if ex.loja_id <> p_loja_id or ex.produto_id <> p_produto_id or ex.local <> p_local or ex.tipo <> 'entrada' then
        perform interno.erro('uuid_local_em_uso', 'Esta entrada já foi registrada com outros dados');
      end if;
      return ex.id;
    end if;
  end if;
  perform interno.autorizacao('estoque.entrada', p_token, 'produtos', p_produto_id, null, p_loja_id);
  if p_local not in ('frente', 'fundo') then perform interno.erro('local_invalido', 'Escolha Frente de loja ou Fundo de loja'); end if;
  if coalesce(p_quantidade, 0) <= 0 then perform interno.erro('quantidade_invalida', 'Informe uma quantidade inteira maior que zero'); end if;
  if p_motivo not in ('compra_sem_nota', 'devolucao_cliente', 'bonificacao', 'ajuste_inventario', 'transferencia_outra_loja', 'outro') then
    perform interno.erro('motivo_obrigatorio', 'Escolha o motivo');
  end if;
  if p_motivo = 'outro' and nullif(trim(coalesce(p_observacao, '')), '') is null then
    perform interno.erro('observacao_obrigatoria', 'Descreva o motivo em Observação');
  end if;
  select * into p from public.produtos where id = p_produto_id for update;
  if not found then perform interno.erro('produto_inexistente', 'Produto não encontrado'); end if;
  if p_custo_unitario is not null and p_custo_unitario <= 0 then perform interno.erro('custo_invalido', 'O custo precisa ser maior que zero'); end if;
  mov := interno.mover_estoque(p_loja_id, p_produto_id, p_local, p_quantidade, 'entrada', p_motivo, p_observacao,
                               null, null, null, null, u.id, coalesce(p_custo_unitario, p.custo));
  update public.estoque_movimentos set uuid_local = p_uuid_local where id = mov and p_uuid_local is not null;
  if p_custo_unitario is not null and p_custo_unitario <> p.custo then
    update public.produtos set custo = p_custo_unitario, atualizado_por = u.id where id = p.id;
    insert into public.historico_custo (produto_id, custo_anterior, custo_novo, origem, documento, usuario_id)
    values (p.id, p.custo, p_custo_unitario, 'entrada_manual', null, u.id);
  end if;
  return mov;
end
$$;
comment on function public.estoque_entrada(uuid, uuid, text, integer, text, text, numeric, uuid, uuid) is 'area=estoque; telas=H09,H08; situacao=pronta; Entrada manual (motivos: compra_sem_nota, devolucao_cliente, bonificacao, ajuste_inventario, transferencia_outra_loja, outro). Custo diferente entra no histórico. Idempotente por p_uuid_local: repetir o mesmo uuid devolve o movimento já gravado, sem entrar de novo.';

-- H09: saída manual no local aberto. Devolve o id do movimento. Idempotente por p_uuid_local.
drop function if exists public.estoque_saida(uuid, uuid, text, integer, text, text, uuid);
create or replace function public.estoque_saida(
  p_loja_id uuid, p_produto_id uuid, p_local text, p_quantidade integer, p_motivo text,
  p_observacao text default null, p_token uuid default null, p_uuid_local uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  mov uuid;
  ex public.estoque_movimentos;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('estoque_movimento:' || p_uuid_local::text, 0));
    select * into ex from public.estoque_movimentos m where m.uuid_local = p_uuid_local;
    if found then
      if ex.loja_id <> p_loja_id or ex.produto_id <> p_produto_id or ex.local <> p_local or ex.tipo <> 'saida' then
        perform interno.erro('uuid_local_em_uso', 'Esta saída já foi registrada com outros dados');
      end if;
      return ex.id;
    end if;
  end if;
  perform interno.autorizacao('estoque.saida', p_token, 'produtos', p_produto_id, null, p_loja_id);
  if p_local not in ('frente', 'fundo') then perform interno.erro('local_invalido', 'Escolha Frente de loja ou Fundo de loja'); end if;
  if coalesce(p_quantidade, 0) <= 0 then perform interno.erro('quantidade_invalida', 'Informe uma quantidade inteira maior que zero'); end if;
  if p_motivo not in ('perda_avaria', 'vencido', 'uso_interno', 'brinde_amostra', 'ajuste_inventario', 'furto_extravio', 'outro') then
    perform interno.erro('motivo_obrigatorio', 'Escolha o motivo');
  end if;
  if p_motivo = 'outro' and nullif(trim(coalesce(p_observacao, '')), '') is null then
    perform interno.erro('observacao_obrigatoria', 'Descreva o motivo em Observação');
  end if;
  if p_quantidade > interno.saldo(p_loja_id, p_produto_id, p_local) then
    perform interno.erro('saida_maior_que_estoque', 'A saída não pode ser maior que o estoque de ' || interno.nome_local(p_local));
  end if;
  mov := interno.mover_estoque(p_loja_id, p_produto_id, p_local, -p_quantidade, 'saida', p_motivo, p_observacao,
                               null, null, null, null, u.id, null);
  update public.estoque_movimentos set uuid_local = p_uuid_local where id = mov and p_uuid_local is not null;
  return mov;
end
$$;
comment on function public.estoque_saida(uuid, uuid, text, integer, text, text, uuid, uuid) is 'area=estoque; telas=H09,H08; situacao=pronta; Saída manual (motivos: perda_avaria, vencido, uso_interno, brinde_amostra, ajuste_inventario, furto_extravio, outro). Não passa do estoque do local. Idempotente por p_uuid_local: repetir o mesmo uuid devolve o movimento já gravado, sem sair de novo.';

do $$ begin perform interno.aplicar_grants(); end $$;
