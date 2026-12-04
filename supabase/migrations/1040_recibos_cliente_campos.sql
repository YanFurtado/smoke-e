-- 1040 · recibos_cliente: loja_id, substitui_recibo_id e desfeito_em.
-- A tela do histórico (H14) precisa da loja do recibo (cliente com recibos em lojas diferentes), do id do recibo que este substitui
-- (hoje só vem o número) e de quando a baixa foi desfeita (baixas.desfeita_em), sem ler as tabelas direto.
-- Campos novos no fim da lista; nada do que já existia mudou. O tipo de retorno da função muda, então ela é recriada (drop antes).
--
-- Reverter: drop function public.recibos_cliente(uuid); recriar com o texto da 0600.

drop function if exists public.recibos_cliente(uuid);

create or replace function public.recibos_cliente(p_cliente_id uuid)
returns table (recibo_id uuid, baixa_id uuid, numero bigint, criado_em timestamptz, valor_pago numeric, formas text, parcelas text, usuario text,
               desfeito boolean, pode_desfazer boolean, substitui_numero bigint, substituido_por_numero bigint,
               loja_id uuid, substitui_recibo_id uuid, desfeito_em timestamptz)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_permissao(u.id, 'financeiro.receber_ver');
  return query
  select r.id, b.id, r.numero, r.criado_em, b.valor_pago,
         (select string_agg(f.nome, ' + ') from public.baixa_pagamentos p join public.formas_pagamento f on f.id = p.forma_id where p.baixa_id = b.id),
         (select string_agg(t.parcela || '/' || t.total_parcelas, ', ' order by t.vencimento) from public.baixa_parcelas bp join public.titulos t on t.id = bp.titulo_id where bp.baixa_id = b.id),
         us.nome, r.desfeito, not r.desfeito and interno.data_local(b.criado_em) = public.hoje(),
         (select x.numero from public.recibos x where x.id = r.substitui_recibo_id), (select x.numero from public.recibos x where x.id = r.substituido_por_id),
         r.loja_id, r.substitui_recibo_id, b.desfeita_em
  from public.recibos r join public.baixas b on b.recibo_id = r.id left join public.usuarios us on us.id = b.usuario_id
  where r.cliente_id = p_cliente_id and r.loja_id = any (interno.rls_lojas_visiveis())
  order by r.criado_em desc;
end
$$;
comment on function public.recibos_cliente(uuid) is 'area=prazo; telas=H14; situacao=pronta; Aba Pagamentos e recibos: parcelas pagas, forma, valor, quem deu baixa e se ainda pode desfazer (mesmo dia). Traz também loja_id, substitui_recibo_id e desfeito_em (quando a baixa foi desfeita).';

do $$ begin perform interno.aplicar_grants(); end $$;
