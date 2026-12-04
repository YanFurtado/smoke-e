-- 1090 · Painel dos donos: acréscimos de leitura e o fim do "provisório" quando o dono grava.
--  * salvar_ajustes_loja e salvar_bairro_entrega limpam `provisorio`: valor que o dono grava deixa de ser o do protótipo. (loja_lojas devolve
--    provisorio = loja_config.provisorio ou lojas.provisorio ou algum bairro provisório; gravar os ajustes limpa o da loja_config e gravar
--    um bairro limpa o dele.)
--  * donos_financeiro: o limite da lista a_pagar passa de 50 para 500 e o retorno ganha a_pagar_total (quantas contas abertas existem, sem
--    o limite). O resto não muda.
--  * donos_equipe: cada colaborador ganha comissao_propria (true se tem % própria, false se usa a da loja), pedidos_concluidos (concluídos no
--    período, a mesma conta de `vendido`), ticket_medio (vendido / pedidos_concluidos, 0 sem pedidos) e comissao_paga_periodo (comissões
--    pagas com pago_em dentro do período). O que já existia não muda de nome nem de valor.
-- Base: 1070 (salvar_ajustes_loja, salvar_bairro_entrega, donos_financeiro) e 0900 (donos_equipe).
--
-- Reverter: restaurar as funções da 1070 e da 0900.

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
      horarios = coalesce(p_dados -> 'horarios', horarios), eta = case when p_dados ? 'eta' then p_dados ->> 'eta' else eta end,
      provisorio = false
    where loja_id = lid;
  exception when check_violation then
    perform interno.erro('valor_fora_do_limite', 'Valor fora do limite (comissão até 50%, Pix até 30%)');
  end;
  if not found then perform interno.erro('config_inexistente', 'A loja não tem ajustes cadastrados'); end if;
end
$$;
comment on function public.salvar_ajustes_loja(text, jsonb) is 'area=loja; telas=O08; situacao=pronta; Comissão %, margem estimada, desconto Pix, 3 por 2, horários e prazo de entrega da loja. Gravar tira a marca de provisório da loja.';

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
    insert into public.bairros_entrega (loja_id, nome, taxa, ativo, provisorio) values (lid, trim(p_nome), round(p_taxa, 2), coalesce(p_ativo, true), false) returning id into rid;
  else
    update public.bairros_entrega set nome = trim(p_nome), taxa = round(p_taxa, 2), ativo = coalesce(p_ativo, true), provisorio = false
    where id = p_id and loja_id = lid returning id into rid;
    if rid is null then perform interno.erro('bairro_inexistente', 'Bairro não encontrado nesta loja'); end if;
  end if;
  return rid;
end
$$;
comment on function public.salvar_bairro_entrega(uuid, text, text, numeric, boolean) is 'area=loja; telas=O08; situacao=pronta; Bairro atendido e taxa de entrega. Edição de bairro que não existe na loja é recusada (bairro_inexistente); nome repetido na loja, bairro_repetido. Gravar tira a marca de provisório do bairro.';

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
                   order by cp.vencimento limit 500) x),
      'a_pagar_total', (select count(*) from public.contas_pagar cp
                        where cp.situacao = 'aberta' and (lid is null or cp.loja_id = lid) and cp.loja_id = any (interno.rls_lojas_visiveis())),
      'comissoes_a_pagar', (select coalesce(sum(cm.valor), 0) from public.comissoes cm join public.colaboradores co on co.id = cm.colaborador_id
                            where cm.situacao = 'a_receber' and (lid is null or co.loja_id = lid) and co.loja_id = any (interno.rls_lojas_visiveis()))
    ) from (select 1) s);
end
$$;
comment on function public.donos_financeiro(text, text) is 'area=loja; telas=O03; situacao=pronta; retorno=DonosFinanceiro; Receita, descontos, custo real dos produtos, despesas (contas a pagar) por categoria, a pagar (até 500, com a_pagar_total = quantas contas abertas existem) e comissões a pagar. Só das lojas que o usuário vê.';

create or replace function public.donos_equipe(p_periodo text default 'mes')
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  d1 date; d2 date;
begin
  perform interno.exigir_permissao(u.id, 'loja.painel');
  select de, ate into d1, d2 from interno.periodo(p_periodo);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'slug', c.slug, 'loja', l.codigo, 'ativo', c.ativo, 'cor', c.cor,
      'meta_mensal', c.meta_mensal, 'comissao_pct', coalesce(c.comissao_pct, lc.comissao_pct), 'usuario_id', c.usuario_id,
      'comissao_propria', c.comissao_pct is not null,
      'vendido', (select coalesce(sum(p.total), 0) from public.pedidos_site p where p.colaborador_id = c.id and p.situacao = 'concluido'
                  and interno.data_local(p.concluido_em) between d1 and d2),
      'pedidos_concluidos', (select count(*) from public.pedidos_site p where p.colaborador_id = c.id and p.situacao = 'concluido'
                             and interno.data_local(p.concluido_em) between d1 and d2),
      'ticket_medio', (select coalesce(round(avg(p.total), 2), 0) from public.pedidos_site p where p.colaborador_id = c.id and p.situacao = 'concluido'
                       and interno.data_local(p.concluido_em) between d1 and d2),
      'pedidos', (select count(*) from public.pedidos_site p where p.colaborador_id = c.id and interno.data_local(p.criado_em) between d1 and d2),
      'comissao_a_pagar', (select coalesce(sum(cm.valor), 0) from public.comissoes cm where cm.colaborador_id = c.id and cm.situacao = 'a_receber'),
      'comissao_paga_periodo', (select coalesce(sum(cm.valor), 0) from public.comissoes cm where cm.colaborador_id = c.id and cm.situacao = 'paga'
                                and interno.data_local(cm.pago_em) between d1 and d2),
      'tarefas', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'texto', t.texto, 'feita', t.feita) order by t.feita, t.criado_em), '[]')
                  from public.tarefas t where t.colaborador_id = c.id)) order by l.codigo, c.nome), '[]')
    from public.colaboradores c join public.lojas l on l.id = c.loja_id join public.loja_config lc on lc.loja_id = c.loja_id
    where c.loja_id = any (interno.rls_lojas_visiveis()));
end
$$;
comment on function public.donos_equipe(text) is 'area=loja; telas=O06; situacao=pronta; Colaboradores com loja, meta, comissão (e se é própria), vendido, pedidos, pedidos concluídos e ticket médio no período, comissão a pagar, comissão paga no período e tarefas.';

do $$ begin perform interno.aplicar_grants(); end $$;
