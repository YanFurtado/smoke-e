-- 1030 · relatorio('vendas_periodo'): totais.total_caixa e totais.total_site.
-- O pedido do site concluído é uma venda sem caixa (vendas.origem = 'site'): total_caixa soma as vendas de origem caixa e total_site as
-- do site, para comparar com o que os caixas venderam (o pedido do site não passa por caixa). total continua igual:
-- total = total_caixa + total_site.
-- Base: 0960 (a versão vigente). Só a linha de totais mudou.
--
-- Reverter: recriar public.relatorio com o texto da 0960.

create or replace function public.relatorio(p_codigo text, p_loja_id uuid, p_de date, p_ate date, p_operador_id uuid default null, p_produto_id uuid default null)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  r jsonb;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.exigir_permissao(u.id, 'relatorios.ver');
  if p_de is null or p_ate is null or p_de > p_ate or p_ate > public.hoje() then
    perform interno.erro('periodo_invalido', 'Datas inválidas (fim antes do início ou data futura)');
  end if;
  if p_codigo = 'vendas_periodo' then
    select jsonb_build_object('titulo', 'Vendas por período',
      'linhas', coalesce(jsonb_agg(jsonb_build_object('data', v.finalizada_em, 'tipo', v.tipo, 'numero', v.numero, 'cliente', c.nome,
                 'operador', us.nome, 'desconto', v.desconto_itens + v.desconto_valor, 'total', v.total,
                 'forma', (select string_agg(x.nome, ' + ' order by x.ordem) from (select distinct f2.nome, f2.ordem from public.venda_pagamentos p2
                           join public.formas_pagamento f2 on f2.id = p2.forma_id where p2.venda_id = v.id and p2.ativo) x)) order by v.finalizada_em), '[]'),
      'totais', jsonb_build_object('vendas', count(v.id), 'total', coalesce(sum(v.total), 0),
                 'total_caixa', coalesce(sum(v.total) filter (where v.origem = 'caixa'), 0),
                 'total_site', coalesce(sum(v.total) filter (where v.origem = 'site'), 0)),
      'por_forma', (select coalesce(jsonb_agg(x), '[]') from (select f.nome as forma, sum(p.valor) as valor, count(*) as pagamentos from public.vendas v2
                    join public.venda_pagamentos p on p.venda_id = v2.id and p.ativo join public.formas_pagamento f on f.id = p.forma_id
                    where v2.loja_id = p_loja_id and v2.situacao in ('finalizada', 'importada') and v2.origem_dav_id is null and v2.numero is not null
                      and interno.data_local(v2.finalizada_em) between p_de and p_ate and (p_operador_id is null or v2.finalizada_por = p_operador_id)
                    group by f.nome order by 2 desc) x))
    into r
    from public.vendas v left join public.clientes c on c.id = v.cliente_id left join public.usuarios us on us.id = v.finalizada_por
    where v.loja_id = p_loja_id and v.situacao in ('finalizada', 'importada') and v.origem_dav_id is null and v.numero is not null
      and interno.data_local(v.finalizada_em) between p_de and p_ate and (p_operador_id is null or v.finalizada_por = p_operador_id);
  elsif p_codigo = 'produtos_vendidos' then
    select jsonb_build_object('titulo', 'Produtos vendidos', 'linhas', coalesce(jsonb_agg(x order by x.total desc), '[]')) into r from (
      select i.codigo, i.descricao, sum(i.quantidade)::int as quantidade, sum(i.total) as total, sum(i.quantidade * coalesce(i.custo_unitario, 0)) as custo,
             case when sum(i.total) > 0 then round((sum(i.total) - sum(i.quantidade * coalesce(i.custo_unitario, 0))) / sum(i.total) * 100, 2) end as margem_pct
      from public.vendas v join public.venda_itens i on i.venda_id = v.id and not i.cancelado
      where v.loja_id = p_loja_id and v.situacao in ('finalizada', 'importada') and v.origem_dav_id is null and v.numero is not null
        and interno.data_local(v.finalizada_em) between p_de and p_ate and (p_operador_id is null or v.finalizada_por = p_operador_id)
        and (p_produto_id is null or i.produto_id = p_produto_id)
      group by i.codigo, i.descricao) x;
  elsif p_codigo = 'sangrias_suprimentos' then
    select jsonb_build_object('titulo', 'Sangrias e suprimentos', 'linhas', coalesce(jsonb_agg(jsonb_build_object('data', m.criado_em, 'tipo', m.tipo, 'valor', m.valor,
             'justificativa', m.justificativa, 'caixa_de', uc.nome, 'terminal', t.numero, 'operador', us.nome) order by m.criado_em), '[]'),
           'totais', jsonb_build_object('sangrias', coalesce(sum(m.valor) filter (where m.tipo = 'sangria'), 0), 'suprimentos', coalesce(sum(m.valor) filter (where m.tipo = 'suprimento'), 0)))
    into r
    from public.movimentos_caixa m join public.caixas c on c.id = m.caixa_id join public.usuarios uc on uc.id = c.usuario_id
    join public.terminais t on t.id = c.terminal_id join public.usuarios us on us.id = m.usuario_id
    where m.loja_id = p_loja_id and m.tipo in ('sangria', 'suprimento') and interno.data_local(m.criado_em) between p_de and p_ate
      and (p_operador_id is null or m.usuario_id = p_operador_id);
  elsif p_codigo = 'entrada_saida_estoque' then
    select jsonb_build_object('titulo', 'Entrada e saída manual de estoque', 'linhas', coalesce(jsonb_agg(jsonb_build_object('data', m.criado_em, 'produto', p.descricao,
             'tipo', m.tipo, 'local', m.local, 'quantidade', m.quantidade, 'antes', m.saldo_antes, 'depois', m.saldo_depois, 'motivo', m.motivo,
             'observacao', m.observacao, 'usuario', us.nome) order by m.criado_em), '[]'),
           'totais', jsonb_build_object('lancamentos', count(m.id), 'entradas', coalesce(sum(m.quantidade) filter (where m.quantidade > 0), 0),
             'saidas', coalesce(-sum(m.quantidade) filter (where m.quantidade < 0), 0), 'saldo', coalesce(sum(m.quantidade), 0)))
    into r
    from public.estoque_movimentos m join public.produtos p on p.id = m.produto_id left join public.usuarios us on us.id = m.usuario_id
    where m.loja_id = p_loja_id and m.tipo in ('entrada', 'saida') and interno.data_local(m.criado_em) between p_de and p_ate
      and (p_operador_id is null or m.usuario_id = p_operador_id) and (p_produto_id is null or m.produto_id = p_produto_id);
  elsif p_codigo = 'historico_custo' then
    select jsonb_build_object('titulo', 'Histórico de custo', 'linhas', coalesce(jsonb_agg(jsonb_build_object('data', h.criado_em, 'produto', p.descricao,
             'custo_anterior', h.custo_anterior, 'custo_novo', h.custo_novo,
             'variacao_pct', case when h.custo_anterior > 0 then round((h.custo_novo - h.custo_anterior) / h.custo_anterior * 100, 2) end,
             'origem', h.origem, 'documento', h.documento, 'usuario', us.nome) order by h.criado_em), '[]'),
           'totais', jsonb_build_object('registros', count(h.id), 'altas', count(h.id) filter (where h.custo_novo > h.custo_anterior),
             'quedas', count(h.id) filter (where h.custo_novo < h.custo_anterior)))
    into r
    from public.historico_custo h join public.produtos p on p.id = h.produto_id left join public.usuarios us on us.id = h.usuario_id
    where interno.data_local(h.criado_em) between p_de and p_ate and (p_produto_id is null or h.produto_id = p_produto_id)
      and (p_operador_id is null or h.usuario_id = p_operador_id);
  elsif p_codigo = 'transferencias' then
    select jsonb_build_object('titulo', 'Transferências de estoque', 'linhas', coalesce(jsonb_agg(jsonb_build_object('numero', t.numero, 'data', t.criado_em,
             'rota', interno.nome_local(t.origem) || ' → ' || interno.nome_local(t.destino), 'produto', p.descricao, 'quantidade', ti.quantidade,
             'valor_custo', ti.quantidade * ti.custo_unitario, 'situacao', case when ti.desfeito_em is null then 'transferido' else 'desfeito' end,
             'motivo_desfazer', ti.motivo_desfazer) order by t.criado_em, t.numero), '[]'))
    into r
    from public.transferencias t join public.transferencia_itens ti on ti.transferencia_id = t.id join public.produtos p on p.id = ti.produto_id
    where t.loja_id = p_loja_id and interno.data_local(t.criado_em) between p_de and p_ate
      and (p_operador_id is null or t.usuario_id = p_operador_id) and (p_produto_id is null or ti.produto_id = p_produto_id);
  elsif p_codigo = 'precos_alterados' then
    select jsonb_build_object('titulo', 'Produtos com alteração no preço', 'linhas', coalesce(jsonb_agg(jsonb_build_object('data', h.criado_em, 'produto', p.descricao,
             'de', h.de, 'para', h.para, 'usuario', us.nome) order by h.criado_em), '[]'))
    into r
    from public.historico_preco h join public.produtos p on p.id = h.produto_id left join public.usuarios us on us.id = h.usuario_id
    where interno.data_local(h.criado_em) between p_de and p_ate and (p_produto_id is null or h.produto_id = p_produto_id)
      and (p_operador_id is null or h.usuario_id = p_operador_id);
  else
    perform interno.erro('nao_implementado', 'nao_implementado: relatório ' || coalesce(p_codigo, '?'));
  end if;
  return r || jsonb_build_object('codigo', p_codigo, 'de', p_de, 'ate', p_ate, 'gerado_em', public.agora(), 'usuario', u.nome,
    'loja', (select jsonb_build_object('codigo', codigo, 'nome_fantasia', nome_fantasia, 'cnpj', cnpj) from public.lojas where id = p_loja_id));
end
$$;

comment on function public.relatorio(text, uuid, date, date, uuid, uuid) is 'area=relatorios; telas=H23,H24; situacao=parcial; retorno=Relatorio; Prontos: vendas_periodo (forma de cada venda; faturado e quantidade de pagamentos por forma; totais.total, total_caixa e total_site, pois o pedido do site concluído não tem caixa), produtos_vendidos (margem), sangrias_suprimentos, entrada_saida_estoque, historico_custo, transferencias, precos_alterados. Fechamento usa resumo_caixa. Os demais devolvem nao_implementado.';

do $$ begin perform interno.aplicar_grants(); end $$;
