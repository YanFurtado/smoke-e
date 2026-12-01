-- 0710 · formas_pagamento_caixa devolve a conta de cada forma (conta_nome e conta_tipo), para a H15 mostrar onde o dinheiro entra.
-- O retorno muda: a função antiga sai e a nova entra na mesma transação. O resto é igual ao da 0700.

drop function if exists public.formas_pagamento_caixa(uuid, uuid);
create or replace function public.formas_pagamento_caixa(p_loja_id uuid, p_cliente_id uuid default null)
returns table (id uuid, tipo text, nome text, aceita_troco boolean, permite_parcelar boolean, max_parcelas smallint, saldo_cliente numeric, ordem smallint,
               conta_nome text, conta_tipo text)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  saldo numeric;
  prazo_ligado boolean;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  select c.credito_saldo into saldo from public.clientes c where c.id = p_cliente_id;
  select cf.venda_prazo_ligada into prazo_ligado from public.configuracoes cf where cf.loja_id = p_loja_id;
  return query
  select f.id, f.tipo, f.nome, f.aceita_troco, f.permite_parcelar, f.max_parcelas,
         case when f.tipo = 'credito_cliente' then saldo end, f.ordem, ct.nome, ct.tipo
  from public.formas_pagamento f left join public.contas ct on ct.id = f.conta_id
  where f.loja_id = p_loja_id and f.ativa
    and (f.tipo <> 'prazo' or coalesce(prazo_ligado, false))
    and (f.tipo <> 'credito_cliente' or coalesce(saldo, 0) > 0)
  order by f.ordem, f.nome;
end
$$;
comment on function public.formas_pagamento_caixa(uuid, uuid) is 'area=financeiro; telas=D07,D08,D20,D21,H15,N01; situacao=pronta; Formas ativas da loja com a conta onde o dinheiro entra (conta_nome, conta_tipo); PRAZO só com venda a prazo ligada; Crédito do cliente só com saldo (mostra o saldo).';

do $$ begin perform interno.aplicar_grants(); end $$;
