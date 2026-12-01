-- 0420 · resumo_caixa: o comprovante reimpresso não muda por fatos de outro caixa.
--  * davs_cancelados, davs_cancelados_valor e nfce_canceladas contam só vendas canceladas NESTE caixa (cancelamentos.caixa_id = o caixa) e vendidas nele;
--    a cancelada em outro caixa continua nas vendas do primeiro (o estorno sai no segundo).
--  * prazo_abatido soma só o que as devoluções DESTE caixa abateram do prazo.

create or replace function interno.resumo_caixa(p_caixa uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  c public.caixas;
  r jsonb;
begin
  select * into c from public.caixas where id = p_caixa;
  if not found then perform interno.erro('caixa_inexistente', 'Caixa não encontrado'); end if;
  with
  vendas_cx as (
    -- vendas deste caixa; cancelada só sai se foi cancelada neste mesmo caixa (cancelada em outro: o estorno sai lá)
    select v.* from public.vendas v
    left join public.cancelamentos ca on ca.venda_id = v.id
    where v.caixa_id = c.id and v.origem_dav_id is null and v.numero is not null
      and (v.situacao in ('finalizada', 'importada', 'aguardando_autorizacao') or (v.situacao = 'cancelada' and ca.caixa_id is distinct from c.id))
  ),
  pag as (
    select p.forma_id, sum(p.valor) as valor from public.venda_pagamentos p join vendas_cx v on v.id = p.venda_id
    where p.ativo group by p.forma_id
  ),
  troco as (select coalesce(sum(troco), 0) as v from vendas_cx),
  abatido as (
    -- só o que as devoluções DESTE caixa abateram do prazo: abatimento feito depois em outro caixa não muda o comprovante reimpresso
    select coalesce(sum(a.valor), 0) as v from public.abatimentos a join public.devolucoes d on d.id = a.devolucao_id
    where d.caixa_id = c.id
  ),
  credito_lancado as (
    select m.forma_id, sum(m.valor) as valor from public.movimentos_caixa m where m.caixa_id = c.id and m.tipo = 'credito_cliente' group by m.forma_id
  ),
  devol as (
    select d.forma_reembolso, d.forma_id, sum(d.reembolsado) as valor from public.devolucoes d where d.caixa_id = c.id group by 1, 2
  ),
  canc as (
    select coalesce(sum(ca.dinheiro_devolvido), 0) as v from public.cancelamentos ca join public.vendas v on v.id = ca.venda_id
    where ca.caixa_id = c.id and v.caixa_id is distinct from c.id
  ),
  mov as (
    select coalesce(sum(valor) filter (where tipo = 'sangria'), 0) as sangrias,
           coalesce(sum(valor) filter (where tipo = 'suprimento'), 0) as suprimentos
    from public.movimentos_caixa where caixa_id = c.id
  ),
  formas as (
    select f.id, f.nome, f.tipo, f.ordem,
      coalesce((select valor from pag where pag.forma_id = f.id), 0)
        - case when f.tipo = 'dinheiro' then (select v from troco) else 0 end
        - case when f.tipo = 'prazo' then (select v from abatido) else 0 end as vendas,
      coalesce((select valor from credito_lancado cl where cl.forma_id = f.id), 0) as recebido_clientes
    from public.formas_pagamento f where f.loja_id = c.loja_id
  ),
  dinheiro_forma as (select id from public.formas_pagamento where loja_id = c.loja_id and tipo = 'dinheiro' order by ordem limit 1),
  devol_dinheiro as (select coalesce(sum(valor), 0) as v from devol where forma_reembolso = 'dinheiro'
                     or (forma_reembolso = 'forma' and forma_id in (select id from public.formas_pagamento where tipo = 'dinheiro')))
  select jsonb_build_object(
    'caixa_id', c.id,
    'loja_id', c.loja_id,
    'terminal', (select jsonb_build_object('id', t.id, 'numero', t.numero, 'nome', t.nome) from public.terminais t where t.id = c.terminal_id),
    'caixa_de', (select nome from public.usuarios where id = c.usuario_id),
    'aberto_em', c.aberto_em,
    'fechado_em', c.fechado_em,
    'fechado_automaticamente', c.fechado_automaticamente,
    'fundo_troco', c.fundo_troco,
    'por_forma', (select coalesce(jsonb_agg(jsonb_build_object('forma_id', f.id, 'forma', f.nome, 'tipo', f.tipo, 'vendas', f.vendas,
                   'recebido_clientes', f.recebido_clientes, 'total', f.vendas + f.recebido_clientes,
                   'soma_na_gaveta', f.tipo = 'dinheiro',
                   'informado', (c.valores_informados ->> f.id::text)::numeric) order by f.ordem), '[]')
                  from formas f where f.vendas <> 0 or f.recebido_clientes <> 0 or f.tipo = 'dinheiro'),
    'vendido_dav', coalesce((select sum(total) from vendas_cx where tipo = 'dav'), 0) - (select v from abatido) * 0,
    'vendido_nfce', coalesce((select sum(total) from vendas_cx where tipo = 'nfce'), 0),
    'qtd_vendas_dav', (select count(*) from vendas_cx where tipo = 'dav'),
    'qtd_vendas_nfce', (select count(*) from vendas_cx where tipo = 'nfce'),
    'prazo_liquido', coalesce((select vendas from formas where tipo = 'prazo'), 0),
    'recebido_clientes', coalesce((select sum(valor) from credito_lancado), 0),
    'devolucoes', coalesce((select sum(valor) from devol), 0),
    'devolucoes_dinheiro', (select v from devol_dinheiro),
    'cancelamentos_dinheiro', (select v from canc),
    'sangrias', (select sangrias from mov),
    'suprimentos', (select suprimentos from mov),
    'total_recebido', coalesce((select sum(vendas + recebido_clientes) from formas where tipo not in ('prazo', 'credito_cliente')), 0)
                      - coalesce((select sum(valor) from devol where forma_reembolso <> 'credito_cliente'), 0) - (select v from canc),
    'dinheiro_gaveta', c.fundo_troco
                      + coalesce((select vendas + recebido_clientes from formas where id = (select id from dinheiro_forma)), 0)
                      + (select suprimentos from mov) - (select sangrias from mov) - (select v from devol_dinheiro) - (select v from canc),
    'divergencias', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'forma_id', d.forma_id,
                      'forma', (select nome from public.formas_pagamento where id = d.forma_id), 'valor_sistema', d.valor_sistema,
                      'valor_contado', d.valor_contado, 'diferenca', d.diferenca, 'motivo', d.motivo, 'observacao', d.observacao,
                      'usuario', (select nome from public.usuarios where id = d.usuario_id), 'criado_em', d.criado_em) order by d.criado_em), '[]')
                     from public.divergencias d where d.caixa_id = c.id and d.desfeita_em is null),
    'movimentos', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'tipo', m.tipo, 'valor', m.valor, 'justificativa', m.justificativa,
                      'destino', m.destino, 'usuario', (select nome from public.usuarios where id = m.usuario_id), 'criado_em', m.criado_em)
                      order by m.criado_em), '[]') from public.movimentos_caixa m where m.caixa_id = c.id),
    'vendas_abertas', (select count(*) from public.vendas v where v.terminal_id = c.terminal_id and v.situacao = 'aberta'
                       and (v.credito_troca > 0 or exists (select 1 from public.venda_itens i where i.venda_id = v.id and not i.cancelado))),
    'davs_sem_nota', (select count(*) from vendas_cx where tipo = 'dav' and situacao = 'finalizada'),
    'nfce_aguardando', (select count(*) from vendas_cx where tipo = 'nfce' and situacao = 'aguardando_autorizacao'),
    -- cancelada neste caixa (ca.caixa_id = c.id) e vendida nele: a cancelada em outro caixa continua nas vendas do primeiro e não entra aqui
    'davs_cancelados', (select count(*) from public.vendas vc join public.cancelamentos ca on ca.venda_id = vc.id
                        where vc.caixa_id = c.id and ca.caixa_id = c.id and vc.tipo = 'dav' and vc.situacao = 'cancelada' and vc.numero is not null),
    'davs_cancelados_valor', (select coalesce(sum(vc.total), 0) from public.vendas vc join public.cancelamentos ca on ca.venda_id = vc.id
                        where vc.caixa_id = c.id and ca.caixa_id = c.id and vc.tipo = 'dav' and vc.situacao = 'cancelada' and vc.numero is not null),
    'nfce_canceladas', (select count(*) from public.vendas vc join public.cancelamentos ca on ca.venda_id = vc.id
                        where vc.caixa_id = c.id and ca.caixa_id = c.id and vc.tipo = 'nfce' and vc.situacao = 'cancelada' and vc.numero is not null),
    'prazo_bruto', coalesce((select sum(p.valor) from public.venda_pagamentos p join vendas_cx v on v.id = p.venda_id where p.ativo and p.tipo = 'prazo'), 0),
    'prazo_abatido', (select v from abatido),
    'agora', public.agora()
  ) into r;
  return r;
end
$$;

do $$ begin perform interno.aplicar_grants(); end $$;
