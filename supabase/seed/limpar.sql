-- Apaga só os dados de teste (BD-08): as linhas registradas em interno.dados_teste durante o seed,
-- o que depende delas e as contas de teste do Auth (@teste.smokehouse.local). Nunca toca no administrador principal
-- nem nos dados base das migrações (lojas, terminais, perfis, permissões, formas, contas, bairros provisórios).
-- Uso: scripts/db/semear.sh --limpar   (roda numa transação só)

set local client_min_messages = notice;

do $$
declare
  t text;
  n bigint;
  ordem text[] := array[
    'comissoes', 'comissao_pagamentos', 'pedido_eventos', 'tarefas', 'colaborador_tentativas', 'colaborador_sessoes', 'pedidos_site', 'agenda_eventos', 'colaboradores',
    'baixa_pagamentos', 'baixa_parcelas', 'baixas', 'recibos', 'abatimentos', 'titulos',
    'credito_movimentos', 'devolucao_itens', 'devolucoes', 'troca_itens', 'trocas', 'cancelamentos',
    'lancamentos', 'divergencias', 'movimentos_caixa', 'contas_pagar',
    'eventos_fiscais', 'inutilizacoes', 'nfce',
    'venda_pagamentos', 'venda_itens', 'vendas',
    'estoque_movimentos', 'caixas',
    'transferencia_itens', 'transferencias', 'nota_compra_itens', 'notas_compra',
    'historico_preco', 'historico_custo', 'produtos',
    'clientes', 'clientes_excluidos', 'chamados', 'backups',
    'autorizacoes', 'autorizacao_tokens', 'acessos',
    'usuarios', 'fornecedores', 'marcas', 'categorias'
  ];
  admin_principal constant uuid := '4f9e98b3-0c89-471e-b5a8-236b0332ebcf';
begin
  if exists (select 1 from interno.dados_teste where tabela = 'usuarios' and id in (select id from public.usuarios where principal)) then
    raise exception 'O administrador principal está marcado como teste: limpeza interrompida';
  end if;

  -- o que não tem registro próprio, mas pende dos registros de teste
  delete from public.reservas where venda_id in (select id from interno.dados_teste where tabela = 'vendas');
  update public.vendas set origem_dav_id = null, nfce_importada_id = null where id in (select id from interno.dados_teste where tabela = 'vendas');
  update public.recibos set substitui_recibo_id = null, substituido_por_id = null where id in (select id from interno.dados_teste where tabela = 'recibos');
  update public.baixas set recibo_id = null where id in (select id from interno.dados_teste where tabela = 'baixas');
  delete from public.cliente_etiquetas where cliente_id in (select id from interno.dados_teste where tabela = 'clientes');
  delete from public.estoque_saldos where produto_id in (select id from interno.dados_teste where tabela = 'produtos');
  delete from public.produto_fornecedor_codigo where produto_id in (select id from interno.dados_teste where tabela = 'produtos')
     or fornecedor_id in (select id from interno.dados_teste where tabela = 'fornecedores');
  update public.terminais set usuario_fixo_id = null where usuario_fixo_id in (select id from interno.dados_teste where tabela = 'usuarios');

  foreach t in array ordem loop
    execute format('delete from public.%I where id in (select id from interno.dados_teste where tabela = %L)', t, t);
    get diagnostics n = row_count;
    if n > 0 then raise notice '% : % linhas', t, n; end if;
  end loop;

  -- numeração volta ao maior número que sobrou (sem dados reais, volta a zero)
  update public.numeracoes nu set ultimo = coalesce((
    select max(x.numero) from (
      select v.numero from public.vendas v where nu.tipo in ('dav', 'nfce') and v.loja_id = nu.loja_id and v.tipo = nu.tipo and v.serie = nu.serie and v.numero is not null
      union all select tr.numero from public.transferencias tr where nu.tipo = 'transferencia' and tr.loja_id = nu.loja_id
      union all select r.numero from public.recibos r where nu.tipo = 'recibo' and r.loja_id = nu.loja_id
      union all select tc.numero from public.trocas tc where nu.tipo = 'troca' and tc.loja_id = nu.loja_id
      union all select d.numero from public.devolucoes d where nu.tipo = 'devolucao' and d.loja_id = nu.loja_id
      union all select p.numero - 1000 from public.pedidos_site p where nu.tipo = 'pedido_site' and p.loja_id = nu.loja_id) x), 0);

  -- contas de teste do Auth (só @teste.smokehouse.local, nunca o principal)
  delete from auth.users where lower(email) like '%@teste.smokehouse.local' and id <> admin_principal;
  get diagnostics n = row_count;
  if n > 0 then raise notice 'auth.users (teste): % contas', n; end if;

  truncate interno.dados_teste;
end $$;
