-- 0960 · Operador nos relatórios (pedido do pdv-relatorios): p_operador_id em precos_alterados e caixa_geral; id do operador em caixas_do_dia.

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
      'totais', jsonb_build_object('vendas', count(v.id), 'total', coalesce(sum(v.total), 0)),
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
comment on function public.relatorio(text, uuid, date, date, uuid, uuid) is 'area=relatorios; telas=H23,H24; situacao=parcial; retorno=Relatorio; Prontos: vendas_periodo (forma de cada venda; faturado e quantidade de pagamentos por forma), produtos_vendidos (margem), sangrias_suprimentos, entrada_saida_estoque, historico_custo, transferencias, precos_alterados. Fechamento usa resumo_caixa. Os demais devolvem nao_implementado.';


drop function if exists public.caixa_geral(uuid, date, date);
create or replace function public.caixa_geral(p_loja_id uuid, p_de date, p_ate date, p_operador_id uuid default null)
returns table (id uuid, data date, conta text, tipo text, categoria text, descricao text, valor numeric, caixa_id uuid, usuario_id uuid, usuario text)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.exigir_permissao(u.id, 'financeiro.caixa_geral');
  if p_de > p_ate then perform interno.erro('periodo_invalido', 'Período inválido'); end if;
  return query
  select l.id, l.data, c.nome, l.tipo, l.categoria, l.descricao, l.valor, l.caixa_id, l.usuario_id, us.nome
  from public.lancamentos l left join public.contas c on c.id = l.conta_id left join public.usuarios us on us.id = l.usuario_id
  where l.loja_id = p_loja_id and l.data between p_de and p_ate and (p_operador_id is null or l.usuario_id = p_operador_id)
  order by l.data, l.criado_em;
end
$$;
comment on function public.caixa_geral(uuid, date, date, uuid) is 'area=financeiro; telas=H23; situacao=pronta; Lançamentos do caixa geral e fluxo no período (fechamentos por forma, sangrias, suprimentos, baixas, contas pagas). Filtro opcional por operador.';

drop function if exists public.caixas_do_dia(uuid, date);
create or replace function public.caixas_do_dia(p_loja_id uuid, p_data date default null)
returns table (id uuid, terminal integer, operador_id uuid, operador text, aberto_em timestamptz, fechado_em timestamptz, vendido numeric, situacao text, tem_divergencia boolean)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  d date := coalesce(p_data, public.hoje());
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.exigir_permissao(u.id, 'host.caixas');
  return query
  select c.id, t.numero::int, c.usuario_id, us.nome, c.aberto_em, c.fechado_em,
         coalesce((select sum(v.total) from public.vendas v left join public.cancelamentos ca on ca.venda_id = v.id
                   where v.caixa_id = c.id and v.origem_dav_id is null and v.numero is not null
                     and (v.situacao in ('finalizada', 'importada', 'aguardando_autorizacao') or (v.situacao = 'cancelada' and ca.caixa_id is distinct from c.id))), 0)
         - coalesce((select sum(a.valor) from public.abatimentos a join public.titulos ti on ti.id = a.titulo_id join public.vendas v2 on v2.id = ti.venda_id
                     where v2.caixa_id = c.id), 0),
         case when c.fechado_em is null then 'aberto' when c.fechado_automaticamente then 'fechado_automaticamente' else 'fechado' end,
         exists (select 1 from public.divergencias dv where dv.caixa_id = c.id and dv.desfeita_em is null)
  from public.caixas c
  join public.terminais t on t.id = c.terminal_id
  join public.usuarios us on us.id = c.usuario_id
  where c.loja_id = p_loja_id
    and (interno.data_local(c.aberto_em) = d or (c.fechado_em is null and d = public.hoje()))
  order by t.numero, c.aberto_em;
end
$$;
comment on function public.caixas_do_dia(uuid, date) is 'area=caixa; telas=H03,H02; situacao=pronta; Caixas do dia (e os abertos, só hoje) com terminal, operador, abertura, fechamento, vendido (PRAZO líquido) e situação.';


do $$ begin perform interno.aplicar_grants(); end $$;
