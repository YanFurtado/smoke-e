-- 0950 · Retaguarda (HOST): Início, chamados, integrações, backup e relatórios.

create table public.chamados (
  id            uuid primary key default gen_random_uuid(),
  loja_id       uuid references public.lojas(id),
  aberto_por    uuid not null references public.usuarios(id),
  para_usuario  uuid references public.usuarios(id),
  para_perfil   uuid references public.perfis(id),
  categoria     text not null,
  titulo        text not null,
  descricao     text,
  situacao      text not null default 'aberto' check (situacao in ('aberto', 'em_andamento', 'concluido')),
  resposta      text,
  criado_em     timestamptz not null default public.agora(),
  atualizado_em timestamptz not null default public.agora(),
  concluido_em  timestamptz,
  concluido_por uuid references public.usuarios(id),
  check (para_usuario is not null or para_perfil is not null)
);
create index chamados_para on public.chamados (para_usuario, situacao);
create trigger chamados_atualizado before update on public.chamados for each row execute function interno.tocar_atualizado_em();

create table public.integracoes (
  id             uuid primary key default gen_random_uuid(),
  loja_id        uuid not null references public.lojas(id),
  tipo           text not null check (tipo in ('central_fornecedor', 'central_cliente', 'pix', 'contabilidade', 'backup_nuvem', 'mde')),
  configuracao   jsonb not null default '{}',   -- sem segredos (chaves de API ficam fora do banco)
  situacao       text not null default 'nao_configurada' check (situacao in ('nao_configurada', 'configurada', 'erro', 'aguardando')),
  atualizado_em  timestamptz not null default public.agora(),
  atualizado_por uuid references public.usuarios(id),
  unique (loja_id, tipo)
);
insert into public.integracoes (loja_id, tipo, situacao)
select l.id, t.tipo, case when t.tipo = 'mde' then 'aguardando' else 'nao_configurada' end
from public.lojas l cross join (values ('central_fornecedor'), ('central_cliente'), ('pix'), ('contabilidade'), ('backup_nuvem'), ('mde')) as t(tipo);

create table public.backups (
  id           uuid primary key default gen_random_uuid(),
  tipo         text not null check (tipo in ('manual', 'automatico')),
  arquivo_path text,
  tamanho      bigint,
  situacao     text not null default 'pendente' check (situacao in ('pendente', 'concluido', 'erro')),
  erro         text,
  criado_por   uuid references public.usuarios(id),
  criado_em    timestamptz not null default public.agora()
);

-- RPCs ------------------------------------------------------------------------

create or replace function public.inicio_hoje(p_loja_id uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  h date := public.hoje();
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.exigir_permissao(u.id, 'host.inicio');
  return (with v as (
      select v.* from public.vendas v where v.loja_id = p_loja_id and v.situacao in ('finalizada', 'importada') and v.origem_dav_id is null
        and v.numero is not null and interno.data_local(v.finalizada_em) = h)
    select jsonb_build_object(
      'vendido', (select coalesce(sum(total), 0) from v),
      'vendas', (select count(*) from v),
      'caixas_abertos', (select count(*) from public.caixas c where c.loja_id = p_loja_id and c.fechado_em is null),
      'produtos_repor', (select count(*) from public.produtos p join public.estoque_saldos s on s.produto_id = p.id and s.loja_id = p_loja_id and s.local = 'frente'
                         where p.ativo and s.minimo > 0 and s.quantidade <= s.minimo),
      'por_forma', (select coalesce(jsonb_agg(x order by x.valor desc), '[]') from (
          select f.nome as forma, f.tipo, sum(p.valor) as valor from v join public.venda_pagamentos p on p.venda_id = v.id and p.ativo
          join public.formas_pagamento f on f.id = p.forma_id group by f.nome, f.tipo) x),
      'chamados_pendentes', (select count(*) from public.chamados c where c.situacao <> 'concluido'
                             and (c.para_usuario = u.id or (c.para_usuario is null and c.para_perfil = u.perfil_id))),
      'pedidos_site_abertos', (select count(*) from public.pedidos_site p where p.loja_id = p_loja_id and p.situacao not in ('concluido', 'cancelado')),
      'fiscal', 'Aguarda integração fiscal',
      'agora', public.agora()
    ) from (select 1) s);
end
$$;
comment on function public.inicio_hoje(uuid) is 'area=retaguarda; telas=H02; situacao=pronta; retorno=InicioHoje; Cartão Hoje (vendido, vendas, caixas abertos, produtos para repor), vendas por forma, chamados pendentes do usuário e pedidos do site abertos.';

create or replace function public.abrir_chamado(p_categoria text, p_titulo text, p_descricao text default null, p_para_usuario uuid default null,
                                                p_para_perfil uuid default null, p_loja_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  rid uuid;
begin
  perform interno.exigir_permissao(u.id, 'chamados.usar');
  if nullif(trim(coalesce(p_titulo, '')), '') is null then perform interno.erro('titulo_obrigatorio', 'Informe o assunto'); end if;
  if nullif(trim(coalesce(p_categoria, '')), '') is null then perform interno.erro('categoria_obrigatoria', 'Escolha a categoria'); end if;
  if p_para_usuario is null and p_para_perfil is null then perform interno.erro('destino_obrigatorio', 'Escolha para quem é o chamado'); end if;
  insert into public.chamados (loja_id, aberto_por, para_usuario, para_perfil, categoria, titulo, descricao)
  values (coalesce(p_loja_id, u.loja_id), u.id, p_para_usuario, p_para_perfil, trim(p_categoria), trim(p_titulo), p_descricao) returning id into rid;
  return rid;
end
$$;
comment on function public.abrir_chamado(text, text, text, uuid, uuid, uuid) is 'area=retaguarda; telas=H20,D11; situacao=pronta; Abre chamado para um usuário ou perfil (vendedor → supervisor; supervisor → vendedor ou gerente).';

create or replace function public.atualizar_chamado(p_chamado_id uuid, p_situacao text, p_resposta text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  c public.chamados;
begin
  select * into c from public.chamados where id = p_chamado_id for update;
  if not found or not (c.aberto_por = u.id or c.para_usuario = u.id or (c.para_usuario is null and c.para_perfil = u.perfil_id)) then
    perform interno.erro('chamado_inexistente', 'Chamado não encontrado');
  end if;
  if p_situacao not in ('aberto', 'em_andamento', 'concluido') then perform interno.erro('situacao_invalida', 'Situação inválida'); end if;
  update public.chamados set situacao = p_situacao, resposta = coalesce(p_resposta, resposta),
    concluido_em = case when p_situacao = 'concluido' then public.agora() end, concluido_por = case when p_situacao = 'concluido' then u.id end
  where id = c.id;
end
$$;
comment on function public.atualizar_chamado(uuid, text, text) is 'area=retaguarda; telas=H20; situacao=pronta; Em andamento ou concluído, com resposta.';

create or replace function public.meus_chamados(p_aba text default 'abertos', p_de date default null, p_ate date default null)
returns table (id uuid, categoria text, titulo text, descricao text, situacao text, aberto_por text, para text, criado_em timestamptz, concluido_em timestamptz, resposta text)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  return query
  select c.id, c.categoria, c.titulo, c.descricao, c.situacao, ua.nome, coalesce(up.nome, pf.nome), c.criado_em, c.concluido_em, c.resposta
  from public.chamados c join public.usuarios ua on ua.id = c.aberto_por
  left join public.usuarios up on up.id = c.para_usuario left join public.perfis pf on pf.id = c.para_perfil
  where (c.aberto_por = u.id or c.para_usuario = u.id or (c.para_usuario is null and c.para_perfil = u.perfil_id))
    and case when p_aba = 'concluidos' then c.situacao = 'concluido'
               and (p_de is null or interno.data_local(c.concluido_em) >= p_de) and (p_ate is null or interno.data_local(c.concluido_em) <= p_ate)
             else c.situacao <> 'concluido' end
  order by c.criado_em desc;
end
$$;
comment on function public.meus_chamados(text, date, date) is 'area=retaguarda; telas=H20,H01; situacao=pronta; Cada usuário vê só os chamados dele (abertos e em andamento, ou concluídos no período).';

create or replace function public.salvar_integracao(p_loja_id uuid, p_tipo text, p_configuracao jsonb, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.autorizacao('integracoes.editar', p_token, 'integracoes', null, jsonb_build_object('tipo', p_tipo), p_loja_id);
  update public.integracoes set configuracao = coalesce(p_configuracao, '{}'), atualizado_por = u.id, atualizado_em = public.agora(),
    situacao = case when tipo = 'mde' then 'aguardando' when coalesce(p_configuracao, '{}') = '{}' then 'nao_configurada' else 'configurada' end
  where loja_id = p_loja_id and tipo = p_tipo;
  if not found then perform interno.erro('integracao_inexistente', 'Integração desconhecida'); end if;
end
$$;
comment on function public.salvar_integracao(uuid, text, jsonb, uuid) is 'area=retaguarda; telas=H22; situacao=pronta; Grava as opções do cartão (central_fornecedor, central_cliente, pix, contabilidade, backup_nuvem) e atualiza a situação. A conexão real fica com cada integração.';

create or replace function public.fazer_backup()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform interno.erro('nao_implementado', 'nao_implementado: fazer_backup (precisa de função de borda que gere o arquivo sem as senhas)');
  return null;
end
$$;
comment on function public.fazer_backup() is 'area=retaguarda; telas=H18; situacao=nao_implementada; Gera o arquivo de backup sem as senhas (função de borda).';

-- H23/H24: relatórios. Devolve {titulo, colunas, linhas, totais} para a pré-visualização A4, PDF e Excel.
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
                 'operador', us.nome, 'desconto', v.desconto_itens + v.desconto_valor, 'total', v.total) order by v.finalizada_em), '[]'),
      'totais', jsonb_build_object('vendas', count(v.id), 'total', coalesce(sum(v.total), 0)),
      'por_forma', (select coalesce(jsonb_agg(x), '[]') from (select f.nome as forma, sum(p.valor) as valor from public.vendas v2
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
    where interno.data_local(h.criado_em) between p_de and p_ate and (p_produto_id is null or h.produto_id = p_produto_id);
  else
    perform interno.erro('nao_implementado', 'nao_implementado: relatório ' || coalesce(p_codigo, '?'));
  end if;
  return r || jsonb_build_object('codigo', p_codigo, 'de', p_de, 'ate', p_ate, 'gerado_em', public.agora(), 'usuario', u.nome,
    'loja', (select jsonb_build_object('codigo', codigo, 'nome_fantasia', nome_fantasia, 'cnpj', cnpj) from public.lojas where id = p_loja_id));
end
$$;
comment on function public.relatorio(text, uuid, date, date, uuid, uuid) is 'area=relatorios; telas=H23,H24; situacao=parcial; retorno=Relatorio; Prontos: vendas_periodo (com faturado por forma), produtos_vendidos (margem), sangrias_suprimentos, entrada_saida_estoque, historico_custo, transferencias, precos_alterados. Fechamento usa resumo_caixa. Os demais devolvem nao_implementado.';

alter table public.chamados enable row level security;
alter table public.integracoes enable row level security;
alter table public.backups enable row level security;
create policy chamados_ler on public.chamados for select to authenticated
  using (aberto_por = (select interno.rls_usuario_id()) or para_usuario = (select interno.rls_usuario_id())
         or (para_usuario is null and para_perfil = (select u.perfil_id from public.usuarios u where u.id = (select interno.rls_usuario_id()))));
create policy integracoes_ler on public.integracoes for select to authenticated
  using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]) and (select interno.rls_tem_permissao('integracoes.editar')));
create policy backups_ler on public.backups for select to authenticated using ((select interno.rls_tem_permissao('backup.fazer')));

select interno.marcar_tabela_teste(t) from unnest(array['public.chamados', 'public.backups']::regclass[]) t;

do $$ begin perform interno.aplicar_grants(); end $$;
