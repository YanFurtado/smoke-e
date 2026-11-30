-- 0200 · Produtos e estoque (cartão BD-03, decisão D1: só Frente de loja e Fundo de loja).
-- Saldo nunca negativo; todo movimento grava saldo antes e depois, motivo, usuário e caixa.

create table public.categorias (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,
  ncm_sugerido  char(8) check (ncm_sugerido is null or ncm_sugerido ~ '^\d{8}$'),
  cest_sugerido char(7) check (cest_sugerido is null or cest_sugerido ~ '^\d{7}$'),
  cfop_padrao   char(4) check (cfop_padrao is null or cfop_padrao ~ '^\d{4}$'),
  csosn_padrao  char(3) check (csosn_padrao is null or csosn_padrao ~ '^\d{3}$'),
  visivel_site  boolean not null default true,
  ordem         smallint not null default 0,
  ativa         boolean not null default true,
  criado_em     timestamptz not null default public.agora()
);
create unique index categorias_nome_unico on public.categorias (lower(nome));

create table public.marcas (
  id        uuid primary key default gen_random_uuid(),
  nome      text not null,
  criado_em timestamptz not null default public.agora()
);
create unique index marcas_nome_unico on public.marcas (lower(nome));

create table public.fornecedores (
  id            uuid primary key default gen_random_uuid(),
  razao_social  text not null,
  cnpj          text check (cnpj is null or cnpj ~ '^\d{14}$'),
  contato       text,
  telefone      text,
  email         text,
  cidade        text,
  uf            char(2),
  excluido_em   timestamptz,
  excluido_por  uuid references public.usuarios(id),
  criado_em     timestamptz not null default public.agora(),
  criado_por    uuid references public.usuarios(id)
);
create unique index fornecedores_cnpj_unico on public.fornecedores (cnpj) where cnpj is not null and excluido_em is null;

create sequence public.produtos_codigo_seq start 1;

create table public.produtos (
  id                uuid primary key default gen_random_uuid(),
  codigo            integer not null unique default nextval('public.produtos_codigo_seq'),
  descricao         text not null,
  codigo_barras     text unique check (codigo_barras is null or codigo_barras ~ '^(\d{8}|\d{12}|\d{13}|\d{14})$'),
  referencia        text,
  categoria_id      uuid references public.categorias(id),
  marca_id          uuid references public.marcas(id),
  unidade           text not null default 'UN' check (unidade in ('UN', 'CX', 'PCT', 'KIT', 'PAR')),
  fornecedor_id     uuid references public.fornecedores(id),
  custo             numeric(12,2) not null check (custo > 0),
  preco_venda       numeric(12,2) not null check (preco_venda > 0),
  preco_atacado     numeric(12,2) check (preco_atacado is null or preco_atacado > 0),
  qtd_min_atacado   integer check (qtd_min_atacado is null or qtd_min_atacado > 0),
  desconto_max_pct  numeric(5,2) not null default 0 check (desconto_max_pct between 0 and 100),
  localizacao       text,
  foto_path         text,  -- Storage, bucket "produtos"
  -- Fiscal (P5): NCM 2402/2403 exige CEST
  ncm               char(8) check (ncm is null or ncm ~ '^\d{8}$'),
  cest              char(7) check (cest is null or cest ~ '^\d{7}$'),
  cfop              char(4) check (cfop is null or cfop ~ '^\d{4}$'),
  origem            smallint not null default 0 check (origem between 0 and 8),
  csosn             char(3) check (csosn is null or csosn ~ '^\d{3}$'),
  cst_ibscbs        char(3) check (cst_ibscbs is null or cst_ibscbs ~ '^\d{3}$'),
  cclass_trib       char(6) check (cclass_trib is null or cclass_trib ~ '^\d{6}$'),
  unidade_tributavel text,
  -- Loja (e-commerce)
  visivel_site      boolean not null default true,
  site_destaque     boolean not null default false,
  site_promocao     boolean not null default false,
  ativo             boolean not null default true,
  busca             text not null default '',  -- descrição sem acento, minúscula (gatilho)
  criado_em         timestamptz not null default public.agora(),
  criado_por        uuid references public.usuarios(id),
  atualizado_em     timestamptz not null default public.agora(),
  atualizado_por    uuid references public.usuarios(id),
  constraint produtos_tabaco_exige_cest check (ncm is null or left(ncm, 4) not in ('2402', '2403') or cest is not null)
);
create unique index produtos_descricao_unica on public.produtos (lower(descricao));
create index produtos_busca_trgm on public.produtos using gin (busca extensions.gin_trgm_ops);
create index produtos_categoria on public.produtos (categoria_id);

create or replace function interno.produto_busca()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.busca := interno.normalizar(new.descricao || ' ' || coalesce(new.referencia, ''));
  return new;
end
$$;
create trigger produtos_busca before insert or update of descricao, referencia on public.produtos for each row execute function interno.produto_busca();
create trigger produtos_atualizado before update on public.produtos for each row execute function interno.tocar_atualizado_em();

create table public.historico_preco (
  id         uuid primary key default gen_random_uuid(),
  produto_id uuid not null references public.produtos(id) on delete cascade,
  de         numeric(12,2),
  para       numeric(12,2) not null,
  usuario_id uuid references public.usuarios(id),
  criado_em  timestamptz not null default public.agora()
);
create index historico_preco_produto on public.historico_preco (produto_id, criado_em desc);

create table public.historico_custo (
  id             uuid primary key default gen_random_uuid(),
  produto_id     uuid not null references public.produtos(id) on delete cascade,
  custo_anterior numeric(12,2),
  custo_novo     numeric(12,2) not null,
  origem         text not null check (origem in ('cadastro', 'nota_compra', 'alteracao_manual', 'entrada_manual')),
  documento      text,
  usuario_id     uuid references public.usuarios(id),
  criado_em      timestamptz not null default public.agora()
);
create index historico_custo_produto on public.historico_custo (produto_id, criado_em desc);

-- Código do produto usado pelo fornecedor em nota anterior (liga item do XML).
create table public.produto_fornecedor_codigo (
  fornecedor_id uuid not null references public.fornecedores(id) on delete cascade,
  codigo        text not null,
  produto_id    uuid not null references public.produtos(id) on delete cascade,
  primary key (fornecedor_id, codigo)
);

create table public.estoque_saldos (
  produto_id uuid not null references public.produtos(id) on delete cascade,
  loja_id    uuid not null references public.lojas(id),
  local      text not null check (local in ('frente', 'fundo')),
  quantidade integer not null default 0 check (quantidade >= 0),  -- nunca negativo
  minimo     integer not null default 0 check (minimo >= 0),
  primary key (produto_id, loja_id, local)
);
create index estoque_saldos_loja on public.estoque_saldos (loja_id, local);

create table public.estoque_movimentos (
  id             uuid primary key default gen_random_uuid(),
  loja_id        uuid not null references public.lojas(id),
  produto_id     uuid not null references public.produtos(id) on delete cascade,
  local          text not null check (local in ('frente', 'fundo')),
  tipo           text not null check (tipo in ('estoque_inicial', 'entrada', 'saida', 'transferencia', 'transferencia_desfeita',
                                               'venda', 'venda_cancelada', 'troca', 'troca_desfeita', 'devolucao', 'nota_compra')),
  quantidade     integer not null check (quantidade <> 0),  -- + entra, − sai
  saldo_antes    integer not null,
  saldo_depois   integer not null check (saldo_depois >= 0),
  motivo         text,
  observacao     text,
  custo_unitario numeric(12,2),
  origem_tabela  text,
  origem_id      uuid,
  documento      text,      -- "DAV 123", "NF 4567", "Transferência 12"
  caixa_id       uuid,      -- FK em 0400
  usuario_id     uuid references public.usuarios(id),
  criado_em      timestamptz not null default public.agora()
);
create index estoque_movimentos_produto on public.estoque_movimentos (produto_id, loja_id, criado_em desc);
create index estoque_movimentos_data on public.estoque_movimentos (loja_id, criado_em);
create index estoque_movimentos_origem on public.estoque_movimentos (origem_tabela, origem_id);

create table public.transferencias (
  id          uuid primary key default gen_random_uuid(),
  loja_id     uuid not null references public.lojas(id),
  numero      bigint not null,
  origem      text not null check (origem in ('frente', 'fundo')),
  destino     text not null check (destino in ('frente', 'fundo')),
  observacao  text,
  usuario_id  uuid not null references public.usuarios(id),
  criado_em   timestamptz not null default public.agora(),
  check (origem <> destino),
  unique (loja_id, numero)
);

create table public.transferencia_itens (
  id               uuid primary key default gen_random_uuid(),
  transferencia_id uuid not null references public.transferencias(id) on delete cascade,
  produto_id       uuid not null references public.produtos(id) on delete cascade,
  quantidade       integer not null check (quantidade > 0),
  custo_unitario   numeric(12,2) not null,
  desfeito_em      timestamptz,
  desfeito_por     uuid references public.usuarios(id),
  motivo_desfazer  text,
  unique (transferencia_id, produto_id)
);

-- Notas de compra importadas (XML da NF-e).
create table public.notas_compra (
  id             uuid primary key default gen_random_uuid(),
  loja_id        uuid not null references public.lojas(id),
  fornecedor_id  uuid references public.fornecedores(id),
  cnpj_emitente  text not null,
  numero         text not null,
  serie          text,
  chave          char(44),
  data_emissao   date,
  valor_total    numeric(12,2) not null,
  destino        text not null check (destino in ('frente', 'fundo')),
  xml            text,
  usuario_id     uuid references public.usuarios(id),
  criado_em      timestamptz not null default public.agora(),
  unique (cnpj_emitente, numero)  -- não aceita a mesma nota duas vezes
);

create table public.nota_compra_itens (
  id              uuid primary key default gen_random_uuid(),
  nota_id         uuid not null references public.notas_compra(id) on delete cascade,
  n_item          integer not null,
  codigo_fornecedor text,
  gtin            text,
  descricao       text not null,
  unidade         text,
  quantidade      numeric(14,4) not null,
  valor_unitario  numeric(14,4) not null,
  produto_id      uuid references public.produtos(id),
  entrou          boolean not null default false
);

-- Funções internas de estoque -------------------------------------------------

-- Move estoque de um local (trava a linha do saldo). Recusa saldo negativo.
create or replace function interno.mover_estoque(
  p_loja uuid, p_produto uuid, p_local text, p_qtd integer, p_tipo text,
  p_motivo text default null, p_observacao text default null,
  p_origem_tabela text default null, p_origem_id uuid default null, p_documento text default null,
  p_caixa uuid default null, p_usuario uuid default null, p_custo numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  antes integer;
  mov uuid;
  nome_local text := case p_local when 'frente' then 'Frente de loja' else 'Fundo de loja' end;
begin
  if p_qtd = 0 then return null; end if;
  insert into public.estoque_saldos (produto_id, loja_id, local) values (p_produto, p_loja, p_local) on conflict do nothing;
  select quantidade into antes from public.estoque_saldos
  where produto_id = p_produto and loja_id = p_loja and local = p_local for update;
  if antes + p_qtd < 0 then
    perform interno.erro('estoque_insuficiente', 'Estoque insuficiente em ' || nome_local || ' (há ' || antes || ')');
  end if;
  update public.estoque_saldos set quantidade = antes + p_qtd
  where produto_id = p_produto and loja_id = p_loja and local = p_local;
  insert into public.estoque_movimentos (loja_id, produto_id, local, tipo, quantidade, saldo_antes, saldo_depois, motivo, observacao,
                                         custo_unitario, origem_tabela, origem_id, documento, caixa_id, usuario_id)
  values (p_loja, p_produto, p_local, p_tipo, p_qtd, antes, antes + p_qtd, p_motivo, p_observacao,
          coalesce(p_custo, (select custo from public.produtos where id = p_produto)), p_origem_tabela, p_origem_id, p_documento, p_caixa, p_usuario)
  returning id into mov;
  return mov;
end
$$;

-- Reservado na frente = soma dos itens em vendas abertas de qualquer terminal e pedidos do site (P6).
create or replace function interno.reservado(p_loja uuid, p_produto uuid, p_exceto_venda uuid default null)
returns integer
language plpgsql stable
security definer
set search_path = ''
as $$
begin
  return (select coalesce(sum(r.quantidade), 0)::integer from public.reservas r
          where r.loja_id = p_loja and r.produto_id = p_produto and r.venda_id is distinct from p_exceto_venda);
end
$$;

create or replace function interno.saldo(p_loja uuid, p_produto uuid, p_local text)
returns integer
language sql stable
security definer
set search_path = ''
as $$
  select coalesce((select quantidade from public.estoque_saldos where loja_id = p_loja and produto_id = p_produto and local = p_local), 0)
$$;

create or replace function interno.nome_local(p_local text)
returns text
language sql immutable
set search_path = ''
as $$
  select case p_local when 'frente' then 'Frente de loja' when 'fundo' then 'Fundo de loja' else p_local end
$$;

-- RPCs ------------------------------------------------------------------------

-- BD-03: disponível na frente = frente − reservado por vendas abertas de qualquer terminal.
create or replace function public.disponivel_frente(p_produto_id uuid, p_loja_id uuid)
returns integer
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  return greatest(interno.saldo(p_loja_id, p_produto_id, 'frente') - interno.reservado(p_loja_id, p_produto_id), 0);
end
$$;
comment on function public.disponivel_frente(uuid, uuid) is 'area=estoque; telas=D03,D04,D05,N01; situacao=pronta; Frente de loja menos o reservado em vendas abertas de todos os terminais e pedidos do site.';

-- D03: busca de produto no caixa (nome sem acento, código de barras ou cadastro; 6264 = 006264). Só ativos.
create or replace function public.buscar_produtos(p_loja_id uuid, p_texto text, p_limite integer default 50)
returns table (
  id uuid, codigo integer, codigo_formatado text, descricao text, unidade text, codigo_barras text,
  preco_venda numeric, preco_atacado numeric, qtd_min_atacado integer, desconto_max_pct numeric,
  foto_path text, categoria text, marca text,
  frente integer, fundo integer, reservado integer, disponivel integer, minimo_frente integer, exato boolean
)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  t text := trim(coalesce(p_texto, ''));
  parte boolean;
  palavras text[];
  padrao text;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  select c.pesquisa_parte_nome into parte from public.configuracoes c where c.loja_id = p_loja_id;
  palavras := array(select regexp_replace(w, '([.*+?^${}()|\[\]\\])', '\\\1', 'g')
                    from unnest(regexp_split_to_array(interno.normalizar(t), '\s+')) w where w <> '');
  return query
  with base as (
    select p.*,
           (t ~ '^\d+$' and (p.codigo_barras = t or (length(t) <= 9 and p.codigo = t::integer))) as bate
    from public.produtos p
    where p.ativo
      and (
        t = ''
        or (t ~ '^\d+$' and (p.codigo_barras like t || '%' or (length(t) <= 9 and p.codigo = t::integer)))
        or (
          cardinality(palavras) > 0 and not exists (
            select 1 from unnest(palavras) w
            where not (case when coalesce(parte, false) then p.busca ~ w else p.busca ~ ('(^|[^a-z0-9])' || w) end)
          )
        )
      )
  )
  select b.id, b.codigo, lpad(b.codigo::text, 6, '0'), b.descricao, b.unidade, b.codigo_barras,
         b.preco_venda, b.preco_atacado, b.qtd_min_atacado, b.desconto_max_pct, b.foto_path,
         c.nome, m.nome,
         coalesce(sf.quantidade, 0), coalesce(sd.quantidade, 0),
         interno.reservado(p_loja_id, b.id),
         greatest(coalesce(sf.quantidade, 0) - interno.reservado(p_loja_id, b.id), 0),
         coalesce(sf.minimo, 0), b.bate
  from base b
  left join public.categorias c on c.id = b.categoria_id
  left join public.marcas m on m.id = b.marca_id
  left join public.estoque_saldos sf on sf.produto_id = b.id and sf.loja_id = p_loja_id and sf.local = 'frente'
  left join public.estoque_saldos sd on sd.produto_id = b.id and sd.loja_id = p_loja_id and sd.local = 'fundo'
  order by b.bate desc, interno.normalizar(b.descricao)
  limit greatest(coalesce(p_limite, 50), 1);
end
$$;
comment on function public.buscar_produtos(uuid, text, integer) is 'area=estoque; telas=D03,D05,N01,D18,D19,H09,H07; situacao=pronta; Busca do caixa: nome sem acento (por início de palavra; parte do nome se ligado em Configurações), código de barras ou cadastro. exato = Enter lança direto.';

-- H06: lista do estoque aberto (Frente ou Fundo).
create or replace function public.estoque_lista(p_loja_id uuid, p_local text, p_filtro text default 'todos', p_busca text default null)
returns table (
  id uuid, codigo integer, codigo_formatado text, descricao text, categoria text, codigo_barras text,
  custo numeric, preco_venda numeric, margem_pct numeric, quantidade integer, minimo integer,
  criado_em timestamptz, ativo boolean, situacao text, foto_path text
)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  b text := interno.normalizar(trim(coalesce(p_busca, '')));
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.exigir_permissao(u.id, 'estoque.ver');
  if p_local not in ('frente', 'fundo') then perform interno.erro('local_invalido', 'Escolha Frente de loja ou Fundo de loja'); end if;
  return query
  select p.id, p.codigo, lpad(p.codigo::text, 6, '0'), p.descricao, c.nome, p.codigo_barras,
         p.custo, p.preco_venda, round((p.preco_venda - p.custo) / p.preco_venda * 100, 2),
         coalesce(s.quantidade, 0), coalesce(s.minimo, 0), p.criado_em, p.ativo,
         case when not p.ativo then 'inativo' when coalesce(s.quantidade, 0) <= coalesce(s.minimo, 0) and coalesce(s.minimo, 0) > 0 then 'repor' else 'normal' end,
         p.foto_path
  from public.produtos p
  left join public.categorias c on c.id = p.categoria_id
  left join public.estoque_saldos s on s.produto_id = p.id and s.loja_id = p_loja_id and s.local = p_local
  where (b = '' or p.busca like '%' || b || '%' or p.codigo_barras like b || '%' or p.referencia ilike b || '%'
         or (b ~ '^\d+$' and length(b) <= 9 and p.codigo = b::integer))
    and case coalesce(p_filtro, 'todos')
          when 'repor' then p.ativo and coalesce(s.minimo, 0) > 0 and coalesce(s.quantidade, 0) <= coalesce(s.minimo, 0)
          when 'inativos' then not p.ativo
          else true end
  order by interno.normalizar(p.descricao);
end
$$;
comment on function public.estoque_lista(uuid, text, text, text) is 'area=estoque; telas=H06,H07; situacao=pronta; Lista do local aberto com custo, venda, margem, estoque/mínimo e situação (normal, repor, inativo). Filtros todos, repor, inativos.';

create or replace function public.estoque_contagens(p_loja_id uuid, p_local text)
returns table (todos bigint, repor bigint, inativos bigint)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  return query
  select count(*),
         count(*) filter (where p.ativo and coalesce(s.minimo, 0) > 0 and coalesce(s.quantidade, 0) <= coalesce(s.minimo, 0)),
         count(*) filter (where not p.ativo)
  from public.produtos p
  left join public.estoque_saldos s on s.produto_id = p.id and s.loja_id = p_loja_id and s.local = p_local;
end
$$;
comment on function public.estoque_contagens(uuid, text) is 'area=estoque; telas=H06,H02; situacao=pronta; Contagem dos filtros Todos, Para repor, Inativos.';

-- H08: cadastro completo do produto com saldos, últimos custos e movimentos.
create or replace function public.produto_detalhe(p_produto_id uuid, p_loja_id uuid)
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
  select to_jsonb(p) - 'busca' || jsonb_build_object(
    'codigo_formatado', lpad(p.codigo::text, 6, '0'),
    'categoria', (select nome from public.categorias where id = p.categoria_id),
    'marca', (select nome from public.marcas where id = p.marca_id),
    'fornecedor', (select razao_social from public.fornecedores where id = p.fornecedor_id),
    'criado_por_nome', (select nome from public.usuarios where id = p.criado_por),
    'atualizado_por_nome', (select nome from public.usuarios where id = p.atualizado_por),
    'margem_pct', round((p.preco_venda - p.custo) / p.preco_venda * 100, 2),
    'lucro', p.preco_venda - p.custo,
    'markup_pct', round((p.preco_venda - p.custo) / p.custo * 100, 2),
    'frente', interno.saldo(p_loja_id, p.id, 'frente'),
    'fundo', interno.saldo(p_loja_id, p.id, 'fundo'),
    'reservado', interno.reservado(p_loja_id, p.id),
    'minimo_frente', coalesce((select minimo from public.estoque_saldos where produto_id = p.id and loja_id = p_loja_id and local = 'frente'), 0),
    'minimo_fundo', coalesce((select minimo from public.estoque_saldos where produto_id = p.id and loja_id = p_loja_id and local = 'fundo'), 0),
    'historico_custo', (select coalesce(jsonb_agg(h order by h.criado_em desc), '[]') from (
        select hc.criado_em, hc.custo_anterior, hc.custo_novo, hc.origem, hc.documento, us.nome as usuario
        from public.historico_custo hc left join public.usuarios us on us.id = hc.usuario_id
        where hc.produto_id = p.id order by hc.criado_em desc limit 24) h),
    'ultimos_movimentos', (select coalesce(jsonb_agg(m order by m.criado_em desc), '[]') from (
        select em.criado_em, em.tipo, em.local, em.quantidade, em.saldo_antes, em.saldo_depois, em.motivo, em.documento, us.nome as usuario
        from public.estoque_movimentos em left join public.usuarios us on us.id = em.usuario_id
        where em.produto_id = p.id and em.loja_id = p_loja_id order by em.criado_em desc limit 3) m)
  ) into r
  from public.produtos p where p.id = p_produto_id;
  if r is null then perform interno.erro('produto_inexistente', 'Produto não encontrado'); end if;
  return r;
end
$$;
comment on function public.produto_detalhe(uuid, uuid) is 'area=estoque; telas=H08,D03; situacao=pronta; retorno=ProdutoDetalhe; Cadastro do produto, margem, lucro, markup, saldos da loja, histórico de custo e 3 últimas movimentações.';

-- Código de barras interno (começa com 2, EAN-13 com dígito verificador), sem repetir.
create or replace function public.gerar_codigo_barras()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  base text; s int; i int; cod text;
begin
  perform interno.usuario_atual();
  loop
    base := '2' || lpad((floor(random() * 1e11))::bigint::text, 11, '0');
    s := 0;
    for i in 1..12 loop s := s + substr(base, i, 1)::int * (case when i % 2 = 0 then 3 else 1 end); end loop;
    cod := base || ((10 - s % 10) % 10)::text;
    exit when not exists (select 1 from public.produtos where codigo_barras = cod);
  end loop;
  return cod;
end
$$;
comment on function public.gerar_codigo_barras() is 'area=estoque; telas=H08; situacao=pronta; Código interno começando com 2 (EAN-13), sem conflitar com códigos de fábrica 789.';

-- H08: salvar produto (novo ou edição) com as validações da especificação.
create or replace function public.salvar_produto(p_id uuid, p_dados jsonb, p_loja_id uuid default null, p_token uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  atual public.produtos;
  n public.produtos;
  novo_id uuid;
  ini numeric;
  local_ini text;
  l record;
begin
  perform interno.autorizacao('produtos.editar', p_token, 'produtos', p_id);
  if p_id is not null then
    select * into atual from public.produtos where id = p_id for update;
    if not found then perform interno.erro('produto_inexistente', 'Produto não encontrado'); end if;
    n := atual;
  else
    n.id := null; n.ativo := true; n.unidade := 'UN'; n.origem := 0; n.desconto_max_pct := 0;
    n.visivel_site := true; n.site_destaque := false; n.site_promocao := false;
  end if;
  n := jsonb_populate_record(n, p_dados - array['id','codigo','criado_em','criado_por','atualizado_em','atualizado_por','busca',
                                                'estoque_inicial','local_inicial','minimo_frente','minimo_fundo']);
  n.descricao := trim(coalesce(n.descricao, ''));
  n.codigo_barras := nullif(trim(coalesce(n.codigo_barras, '')), '');
  n.ncm := interno.so_digitos(n.ncm);
  n.cest := interno.so_digitos(n.cest);

  if n.descricao = '' then perform interno.erro('descricao_obrigatoria', 'Informe a descrição'); end if;
  if exists (select 1 from public.produtos x where lower(x.descricao) = lower(n.descricao) and x.id is distinct from p_id) then
    perform interno.erro('descricao_repetida', 'Já existe um produto com essa descrição');
  end if;
  if n.custo is null or n.custo <= 0 then perform interno.erro('custo_invalido', 'O custo precisa ser maior que zero'); end if;
  if n.preco_venda is null or n.preco_venda <= 0 then perform interno.erro('preco_invalido', 'O preço de venda precisa ser maior que zero'); end if;
  if n.preco_venda < n.custo then perform interno.erro('preco_abaixo_custo', 'O preço não pode ficar abaixo do custo'); end if;
  if n.preco_atacado is not null and n.preco_atacado > n.preco_venda then
    perform interno.erro('atacado_acima_venda', 'O preço de atacado não pode passar do preço de venda');
  end if;
  if n.codigo_barras is not null then
    if not interno.gtin_valido(n.codigo_barras) then
      perform interno.erro('codigo_barras_invalido', 'Código de barras com 8, 12, 13 ou 14 dígitos e dígito verificador correto');
    end if;
    if exists (select 1 from public.produtos x where x.codigo_barras = n.codigo_barras and x.id is distinct from p_id) then
      perform interno.erro('codigo_barras_repetido', 'Código de barras já usado em outro produto');
    end if;
  end if;
  if n.unidade not in ('UN', 'CX', 'PCT', 'KIT', 'PAR') then perform interno.erro('unidade_invalida', 'Unidade: UN, CX, PCT, KIT ou PAR'); end if;
  if n.desconto_max_pct < 0 or n.desconto_max_pct > 100 then perform interno.erro('desconto_invalido', 'Desconto máximo entre 0 e 100%'); end if;
  if n.ncm is not null and length(n.ncm) <> 8 then perform interno.erro('ncm_invalido', 'NCM com 8 dígitos'); end if;
  if n.ncm is not null and left(n.ncm, 4) in ('2402', '2403') and n.cest is null then
    perform interno.erro('cest_obrigatorio', 'Cigarro, charuto e fumo (NCM 2402 e 2403) exigem CEST');
  end if;
  if coalesce((p_dados ->> 'minimo_frente')::int, 0) < 0 or coalesce((p_dados ->> 'minimo_fundo')::int, 0) < 0 then
    perform interno.erro('minimo_invalido', 'O estoque mínimo não pode ser negativo');
  end if;

  if p_id is null then
    insert into public.produtos (descricao, codigo_barras, referencia, categoria_id, marca_id, unidade, fornecedor_id, custo, preco_venda,
      preco_atacado, qtd_min_atacado, desconto_max_pct, localizacao, foto_path, ncm, cest, cfop, origem, csosn, cst_ibscbs, cclass_trib,
      unidade_tributavel, visivel_site, site_destaque, site_promocao, ativo, criado_por, atualizado_por)
    values (n.descricao, n.codigo_barras, n.referencia, n.categoria_id, n.marca_id, n.unidade, n.fornecedor_id, n.custo, n.preco_venda,
      n.preco_atacado, n.qtd_min_atacado, n.desconto_max_pct, n.localizacao, n.foto_path, n.ncm, n.cest, n.cfop, n.origem, n.csosn,
      n.cst_ibscbs, n.cclass_trib, n.unidade_tributavel, n.visivel_site, n.site_destaque, n.site_promocao, coalesce(n.ativo, true), u.id, u.id)
    returning id into novo_id;
    insert into public.historico_custo (produto_id, custo_anterior, custo_novo, origem, usuario_id) values (novo_id, null, n.custo, 'cadastro', u.id);
    for l in select id from public.lojas loop
      insert into public.estoque_saldos (produto_id, loja_id, local, minimo)
      values (novo_id, l.id, 'frente', case when l.id = p_loja_id then coalesce((p_dados ->> 'minimo_frente')::int, 0) else 0 end),
             (novo_id, l.id, 'fundo', case when l.id = p_loja_id then coalesce((p_dados ->> 'minimo_fundo')::int, 0) else 0 end);
    end loop;
    ini := coalesce((p_dados ->> 'estoque_inicial')::numeric, 0);
    if ini <> trunc(ini) or ini < 0 then perform interno.erro('quantidade_invalida', 'Estoque inicial em número inteiro'); end if;
    if ini > 0 then
      local_ini := p_dados ->> 'local_inicial';
      if local_ini not in ('frente', 'fundo') or p_loja_id is null then
        perform interno.erro('local_invalido', 'Escolha a loja e o local do estoque inicial');
      end if;
      perform interno.exigir_loja(u.id, p_loja_id);
      perform interno.mover_estoque(p_loja_id, novo_id, local_ini, ini::int, 'estoque_inicial', 'Estoque inicial', null,
                                    'produtos', novo_id, null, null, u.id, n.custo);
    end if;
    return novo_id;
  end if;

  update public.produtos set descricao = n.descricao, codigo_barras = n.codigo_barras, referencia = n.referencia, categoria_id = n.categoria_id,
    marca_id = n.marca_id, unidade = n.unidade, fornecedor_id = n.fornecedor_id, custo = n.custo, preco_venda = n.preco_venda,
    preco_atacado = n.preco_atacado, qtd_min_atacado = n.qtd_min_atacado, desconto_max_pct = n.desconto_max_pct, localizacao = n.localizacao,
    foto_path = n.foto_path, ncm = n.ncm, cest = n.cest, cfop = n.cfop, origem = n.origem, csosn = n.csosn, cst_ibscbs = n.cst_ibscbs,
    cclass_trib = n.cclass_trib, unidade_tributavel = n.unidade_tributavel, visivel_site = n.visivel_site, site_destaque = n.site_destaque,
    site_promocao = n.site_promocao, ativo = coalesce(n.ativo, true), atualizado_por = u.id
  where id = p_id;
  if n.preco_venda <> atual.preco_venda then
    insert into public.historico_preco (produto_id, de, para, usuario_id) values (p_id, atual.preco_venda, n.preco_venda, u.id);
  end if;
  if n.custo <> atual.custo then
    insert into public.historico_custo (produto_id, custo_anterior, custo_novo, origem, usuario_id) values (p_id, atual.custo, n.custo, 'alteracao_manual', u.id);
  end if;
  if p_loja_id is not null and (p_dados ? 'minimo_frente' or p_dados ? 'minimo_fundo') then
    perform interno.exigir_loja(u.id, p_loja_id);
    insert into public.estoque_saldos (produto_id, loja_id, local, minimo)
    values (p_id, p_loja_id, 'frente', coalesce((p_dados ->> 'minimo_frente')::int, 0)), (p_id, p_loja_id, 'fundo', coalesce((p_dados ->> 'minimo_fundo')::int, 0))
    on conflict (produto_id, loja_id, local) do update set minimo = case excluded.local
      when 'frente' then coalesce((p_dados ->> 'minimo_frente')::int, public.estoque_saldos.minimo)
      else coalesce((p_dados ->> 'minimo_fundo')::int, public.estoque_saldos.minimo) end;
  end if;
  return p_id;
end
$$;
comment on function public.salvar_produto(uuid, jsonb, uuid, uuid) is 'area=estoque; telas=H08,H12; situacao=pronta; Novo ou edição. Valida descrição única, custo>0, preço>0 e >= custo, atacado <= venda, GTIN com DV e único, NCM 8 dígitos, CEST em 2402/2403. Grava histórico de preço/custo. Estoque inicial só no novo (estoque_inicial, local_inicial).';

-- H09: entrada manual no local aberto.
create or replace function public.estoque_entrada(
  p_loja_id uuid, p_produto_id uuid, p_local text, p_quantidade integer, p_motivo text,
  p_observacao text default null, p_custo_unitario numeric default null, p_token uuid default null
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
begin
  perform interno.exigir_loja(u.id, p_loja_id);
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
  if p_custo_unitario is not null and p_custo_unitario <> p.custo then
    update public.produtos set custo = p_custo_unitario, atualizado_por = u.id where id = p.id;
    insert into public.historico_custo (produto_id, custo_anterior, custo_novo, origem, documento, usuario_id)
    values (p.id, p.custo, p_custo_unitario, 'entrada_manual', null, u.id);
  end if;
  return mov;
end
$$;
comment on function public.estoque_entrada(uuid, uuid, text, integer, text, text, numeric, uuid) is 'area=estoque; telas=H09,H08; situacao=pronta; Entrada manual (motivos: compra_sem_nota, devolucao_cliente, bonificacao, ajuste_inventario, transferencia_outra_loja, outro). Custo diferente entra no histórico.';

-- H09: saída manual no local aberto.
create or replace function public.estoque_saida(
  p_loja_id uuid, p_produto_id uuid, p_local text, p_quantidade integer, p_motivo text,
  p_observacao text default null, p_token uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_loja(u.id, p_loja_id);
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
  return interno.mover_estoque(p_loja_id, p_produto_id, p_local, -p_quantidade, 'saida', p_motivo, p_observacao,
                               null, null, null, null, u.id, null);
end
$$;
comment on function public.estoque_saida(uuid, uuid, text, integer, text, text, uuid) is 'area=estoque; telas=H09,H08; situacao=pronta; Saída manual (motivos: perda_avaria, vencido, uso_interno, brinde_amostra, ajuste_inventario, furto_extravio, outro). Não passa do estoque do local.';

-- H07: transferir Fundo ↔ Frente. p_itens = [{"produto_id": "...", "quantidade": 3}, ...]
create or replace function public.estoque_transferir(p_loja_id uuid, p_origem text, p_destino text, p_itens jsonb, p_observacao text default null, p_token uuid default null)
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
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.autorizacao('estoque.transferir', p_token, 'transferencias', null, null, p_loja_id);
  if p_origem not in ('frente', 'fundo') or p_destino not in ('frente', 'fundo') or p_origem = p_destino then
    perform interno.erro('rota_invalida', 'A transferência é só entre Fundo de loja e Frente de loja');
  end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    perform interno.erro('lista_vazia', 'Adicione os produtos a transferir');
  end if;
  num := interno.proximo_numero(p_loja_id, 'transferencia');
  doc := 'Transferência ' || num;
  insert into public.transferencias (loja_id, numero, origem, destino, observacao, usuario_id)
  values (p_loja_id, num, p_origem, p_destino, p_observacao, u.id) returning id into tid;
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
comment on function public.estoque_transferir(uuid, text, text, jsonb, text, uuid) is 'area=estoque; telas=H07; situacao=pronta; Transfere a lista entre Fundo e Frente na hora (sem aprovação). Não tira da frente o que está reservado em venda aberta.';

-- H10: desfazer itens (ou o restante) de uma transferência. Senha do administrador.
create or replace function public.estoque_desfazer_transferencia(p_transferencia_id uuid, p_item_ids uuid[], p_motivo text, p_token uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  t public.transferencias;
  it record;
  n integer := 0;
  doc text;
begin
  select * into t from public.transferencias where id = p_transferencia_id for update;
  if not found then perform interno.erro('transferencia_inexistente', 'Transferência não encontrada'); end if;
  perform interno.exigir_loja(u.id, t.loja_id);
  if nullif(trim(coalesce(p_motivo, '')), '') is null then perform interno.erro('motivo_obrigatorio', 'Informe o motivo'); end if;
  perform interno.autorizacao('estoque.desfazer_transferencia', p_token, 'transferencias', t.id, jsonb_build_object('itens', p_item_ids), t.loja_id, p_motivo);
  doc := 'Transferência ' || t.numero || ' desfeita';
  for it in select ti.* from public.transferencia_itens ti
            where ti.transferencia_id = t.id and ti.desfeito_em is null and (p_item_ids is null or ti.id = any (p_item_ids))
            for update loop
    if interno.saldo(t.loja_id, it.produto_id, t.destino)
       - (case when t.destino = 'frente' then interno.reservado(t.loja_id, it.produto_id) else 0 end) < it.quantidade then
      perform interno.erro('ja_saiu_do_destino', 'Não dá para desfazer: ' ||
        coalesce((select descricao from public.produtos where id = it.produto_id), 'o produto') || ' já saiu de ' || interno.nome_local(t.destino));
    end if;
    perform interno.mover_estoque(t.loja_id, it.produto_id, t.destino, -it.quantidade, 'transferencia_desfeita', p_motivo, null, 'transferencias', t.id, doc, null, u.id);
    perform interno.mover_estoque(t.loja_id, it.produto_id, t.origem, it.quantidade, 'transferencia_desfeita', p_motivo, null, 'transferencias', t.id, doc, null, u.id);
    update public.transferencia_itens set desfeito_em = public.agora(), desfeito_por = u.id, motivo_desfazer = p_motivo where id = it.id;
    n := n + 1;
  end loop;
  if n = 0 then perform interno.erro('nada_a_desfazer', 'Não há itens para desfazer'); end if;
  return n;
end
$$;
comment on function public.estoque_desfazer_transferencia(uuid, uuid[], text, uuid) is 'area=estoque; telas=H10; situacao=pronta; Desfaz itens escolhidos (ou todo o restante com p_item_ids null). Motivo e senha do administrador. Recusa se o produto já saiu do destino.';

-- H11: linha do tempo do produto (Frente e Fundo).
create or replace function public.rastrear_produto(p_produto_id uuid, p_loja_id uuid, p_de date default null, p_ate date default null)
returns table (
  id uuid, criado_em timestamptz, tipo text, local text, quantidade integer, saldo_antes integer, saldo_depois integer,
  motivo text, observacao text, documento text, origem_tabela text, origem_id uuid, usuario text
)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.exigir_permissao(u.id, 'estoque.rastrear');
  return query
  select m.id, m.criado_em, m.tipo, m.local, m.quantidade, m.saldo_antes, m.saldo_depois, m.motivo, m.observacao, m.documento,
         m.origem_tabela, m.origem_id, us.nome
  from public.estoque_movimentos m left join public.usuarios us on us.id = m.usuario_id
  where m.produto_id = p_produto_id and m.loja_id = p_loja_id
    and (p_de is null or interno.data_local(m.criado_em) >= p_de)
    and (p_ate is null or interno.data_local(m.criado_em) <= p_ate)
  order by m.criado_em desc, m.id;
end
$$;
comment on function public.rastrear_produto(uuid, uuid, date, date) is 'area=estoque; telas=H11,H08; situacao=pronta; Tudo o que movimentou o produto na loja: vendas, cancelamentos, trocas, devoluções, transferências (e desfeitas), entradas, saídas, XML e estoque inicial.';

-- H10: quadros de transferências no período.
create or replace function public.transferencias_resumo(p_loja_id uuid, p_de date, p_ate date)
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
  if p_de > p_ate or p_ate > public.hoje() then perform interno.erro('periodo_invalido', 'Período inválido (fim antes do início ou data futura)'); end if;
  select jsonb_build_object(
    'transferencias', count(distinct t.id),
    'unidades', coalesce(sum(ti.quantidade) filter (where ti.desfeito_em is null), 0),
    'valor_custo', coalesce(sum(ti.quantidade * ti.custo_unitario) filter (where ti.desfeito_em is null), 0),
    'itens_desfeitos', count(ti.id) filter (where ti.desfeito_em is not null),
    'unidades_desfeitas', coalesce(sum(ti.quantidade) filter (where ti.desfeito_em is not null), 0),
    'dias', (select coalesce(jsonb_agg(distinct interno.data_local(t2.criado_em)), '[]') from public.transferencias t2
             where t2.loja_id = p_loja_id and interno.data_local(t2.criado_em) between p_de - 62 and p_ate + 62)
  ) into r
  from public.transferencias t join public.transferencia_itens ti on ti.transferencia_id = t.id
  where t.loja_id = p_loja_id and interno.data_local(t.criado_em) between p_de and p_ate;
  return r;
end
$$;
comment on function public.transferencias_resumo(uuid, date, date) is 'area=estoque; telas=H10; situacao=pronta; Quadros (transferências, unidades, valor a custo, itens desfeitos) e dias com transferência para marcar no calendário.';

-- Cadastros simples -------------------------------------------------------------
create or replace function public.salvar_categoria(p_id uuid, p_nome text, p_ncm_sugerido text default null, p_cest_sugerido text default null,
  p_cfop_padrao text default null, p_csosn_padrao text default null, p_visivel_site boolean default true, p_ativa boolean default true)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  rid uuid;
begin
  perform interno.exigir_permissao(u.id, 'produtos.editar');
  if nullif(trim(coalesce(p_nome, '')), '') is null then perform interno.erro('nome_obrigatorio', 'Informe o nome'); end if;
  if exists (select 1 from public.categorias where lower(nome) = lower(trim(p_nome)) and id is distinct from p_id) then
    perform interno.erro('nome_repetido', 'Já existe uma categoria com esse nome');
  end if;
  if p_id is null then
    insert into public.categorias (nome, ncm_sugerido, cest_sugerido, cfop_padrao, csosn_padrao, visivel_site, ativa)
    values (trim(p_nome), interno.so_digitos(p_ncm_sugerido), interno.so_digitos(p_cest_sugerido), interno.so_digitos(p_cfop_padrao),
            interno.so_digitos(p_csosn_padrao), coalesce(p_visivel_site, true), coalesce(p_ativa, true)) returning id into rid;
  else
    update public.categorias set nome = trim(p_nome), ncm_sugerido = interno.so_digitos(p_ncm_sugerido), cest_sugerido = interno.so_digitos(p_cest_sugerido),
      cfop_padrao = interno.so_digitos(p_cfop_padrao), csosn_padrao = interno.so_digitos(p_csosn_padrao),
      visivel_site = coalesce(p_visivel_site, true), ativa = coalesce(p_ativa, true)
    where id = p_id returning id into rid;
  end if;
  return rid;
end
$$;
comment on function public.salvar_categoria(uuid, text, text, text, text, text, boolean, boolean) is 'area=estoque; telas=H08; situacao=pronta; Categoria com NCM sugerido e padrões fiscais (P5).';

create or replace function public.salvar_marca(p_id uuid, p_nome text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  rid uuid;
begin
  perform interno.exigir_permissao(u.id, 'produtos.editar');
  if nullif(trim(coalesce(p_nome, '')), '') is null then perform interno.erro('nome_obrigatorio', 'Informe o nome'); end if;
  if exists (select 1 from public.marcas where lower(nome) = lower(trim(p_nome)) and id is distinct from p_id) then
    perform interno.erro('nome_repetido', 'Já existe uma marca com esse nome');
  end if;
  if p_id is null then insert into public.marcas (nome) values (trim(p_nome)) returning id into rid;
  else update public.marcas set nome = trim(p_nome) where id = p_id returning id into rid; end if;
  return rid;
end
$$;
comment on function public.salvar_marca(uuid, text) is 'area=estoque; telas=H08; situacao=pronta; Marca (nome sem repetir).';

-- H21: fornecedores.
create or replace function public.salvar_fornecedor(p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  doc text := interno.so_digitos(p_dados ->> 'cnpj');
  nome text := trim(coalesce(p_dados ->> 'razao_social', ''));
  rid uuid;
begin
  perform interno.exigir_permissao(u.id, 'fornecedores.editar');
  if nome = '' then perform interno.erro('razao_social_obrigatoria', 'Informe a razão social'); end if;
  if doc is not null and not interno.cnpj_valido(doc) then perform interno.erro('cnpj_invalido', 'CNPJ inválido'); end if;
  if doc is not null and exists (select 1 from public.fornecedores where cnpj = doc and excluido_em is null and id is distinct from p_id) then
    perform interno.erro('cnpj_repetido', 'Já existe um fornecedor com esse CNPJ');
  end if;
  if p_id is null then
    insert into public.fornecedores (razao_social, cnpj, contato, telefone, email, cidade, uf, criado_por)
    values (nome, doc, p_dados ->> 'contato', interno.so_digitos(p_dados ->> 'telefone'), nullif(trim(p_dados ->> 'email'), ''),
            p_dados ->> 'cidade', upper(nullif(p_dados ->> 'uf', '')), u.id) returning id into rid;
  else
    update public.fornecedores set razao_social = nome, cnpj = doc, contato = p_dados ->> 'contato', telefone = interno.so_digitos(p_dados ->> 'telefone'),
      email = nullif(trim(p_dados ->> 'email'), ''), cidade = p_dados ->> 'cidade', uf = upper(nullif(p_dados ->> 'uf', ''))
    where id = p_id and excluido_em is null returning id into rid;
    if rid is null then perform interno.erro('fornecedor_inexistente', 'Fornecedor não encontrado'); end if;
  end if;
  return rid;
end
$$;
comment on function public.salvar_fornecedor(uuid, jsonb) is 'area=retaguarda; telas=H21,H12; situacao=pronta; Razão social, CNPJ (dígitos conferidos, sem repetir), contato, telefone, e-mail, cidade, UF.';

create or replace function public.excluir_fornecedor(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_permissao(u.id, 'fornecedores.editar');
  update public.fornecedores set excluido_em = public.agora(), excluido_por = u.id where id = p_id and excluido_em is null;
  if not found then perform interno.erro('fornecedor_inexistente', 'Fornecedor não encontrado'); end if;
  update public.produtos set fornecedor_id = null where fornecedor_id = p_id;  -- tira dos produtos ligados
end
$$;
comment on function public.excluir_fornecedor(uuid) is 'area=retaguarda; telas=H21; situacao=pronta; Marca o fornecedor como excluído e tira dos produtos ligados.';

-- H12: lê o XML da NF-e de compra e liga os itens (código de barras ou código do fornecedor em nota anterior).
create or replace function public.ler_xml_compra(p_loja_id uuid, p_xml text)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  x xml;
  ns text[] := array[array['n', 'http://www.portalfiscal.inf.br/nfe']];
  v_cnpj text; v_nome text; v_numero text; v_serie text; v_chave text; v_emissao date; v_total numeric;
  forn uuid;
  itens jsonb := '[]';
  det xml;
  gtin text; cprod text; prod uuid; q numeric;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.exigir_permissao(u.id, 'estoque.importar_xml');
  begin
    x := xmlparse(document p_xml);
  exception when others then
    perform interno.erro('xml_invalido', 'Arquivo XML inválido');
  end;
  v_cnpj := (xpath('//n:emit/n:CNPJ/text()', x, ns))[1]::text;
  v_nome := (xpath('//n:emit/n:xNome/text()', x, ns))[1]::text;
  v_numero := (xpath('//n:ide/n:nNF/text()', x, ns))[1]::text;
  v_serie := (xpath('//n:ide/n:serie/text()', x, ns))[1]::text;
  v_emissao := left((xpath('//n:ide/n:dhEmi/text()', x, ns))[1]::text, 10)::date;
  v_total := (xpath('//n:ICMSTot/n:vNF/text()', x, ns))[1]::text::numeric;
  v_chave := substr((xpath('//n:infNFe/@Id', x, ns))[1]::text, 4);
  if v_cnpj is null or v_numero is null then perform interno.erro('xml_nao_nfe', 'O arquivo não é uma NF-e'); end if;
  select id into forn from public.fornecedores where fornecedores.cnpj = v_cnpj and fornecedores.excluido_em is null;
  for det in select unnest(xpath('//n:det', x, ns)) loop
    gtin := nullif((xpath('/n:det/n:prod/n:cEAN/text()', det, ns))[1]::text, 'SEM GTIN');
    cprod := (xpath('/n:det/n:prod/n:cProd/text()', det, ns))[1]::text;
    q := (xpath('/n:det/n:prod/n:qCom/text()', det, ns))[1]::text::numeric;
    prod := null;
    if gtin is not null then select id into prod from public.produtos where codigo_barras = gtin; end if;
    if prod is null and forn is not null then
      select produto_id into prod from public.produto_fornecedor_codigo where fornecedor_id = forn and codigo = cprod;
    end if;
    itens := itens || jsonb_build_object(
      'n_item', (xpath('/n:det/@nItem', det, ns))[1]::text::int,
      'codigo_fornecedor', cprod, 'gtin', gtin,
      'descricao', (xpath('/n:det/n:prod/n:xProd/text()', det, ns))[1]::text,
      'unidade', (xpath('/n:det/n:prod/n:uCom/text()', det, ns))[1]::text,
      'quantidade', q,
      'valor_unitario', (xpath('/n:det/n:prod/n:vUnCom/text()', det, ns))[1]::text::numeric,
      'fracionada', q <> trunc(q),
      'produto_id', prod,
      'produto', (select descricao from public.produtos where id = prod));
  end loop;
  return jsonb_build_object('cnpj_emitente', v_cnpj, 'fornecedor_nome', v_nome, 'fornecedor_id', forn, 'numero', v_numero, 'serie', v_serie,
    'chave', v_chave, 'data_emissao', v_emissao, 'valor_total', v_total, 'itens', itens,
    'ja_importada', exists (select 1 from public.notas_compra nc where nc.cnpj_emitente = v_cnpj and nc.numero = v_numero));
end
$$;
comment on function public.ler_xml_compra(uuid, text) is 'area=estoque; telas=H12; situacao=pronta; retorno=XmlCompraLido; Lê fornecedor, número, data, valor e itens da NF-e e liga cada item pelo código de barras ou pelo código do fornecedor.';

-- H12: dá entrada na nota. p_itens = [{"n_item": 1, "produto_id": "..."} | {"n_item": 2, "produto_id": null} (fica de fora)]
create or replace function public.importar_xml_compra(p_loja_id uuid, p_xml text, p_itens jsonb, p_destino text default 'fundo', p_vencimento date default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  lido jsonb;
  forn uuid;
  nid uuid;
  it jsonb;
  esc jsonb;
  prod uuid;
  custo_novo numeric;
  custo_atual numeric;
  doc text;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.autorizacao('estoque.importar_xml', null, 'notas_compra', null, null, p_loja_id);
  if p_destino not in ('frente', 'fundo') then perform interno.erro('local_invalido', 'Escolha o estoque de destino'); end if;
  lido := public.ler_xml_compra(p_loja_id, p_xml);
  if (lido ->> 'ja_importada')::boolean then perform interno.erro('nota_repetida', 'Esta nota já foi importada'); end if;
  doc := 'NF ' || (lido ->> 'numero');

  forn := (lido ->> 'fornecedor_id')::uuid;
  if forn is null then
    insert into public.fornecedores (razao_social, cnpj, criado_por) values (coalesce(lido ->> 'fornecedor_nome', 'Fornecedor'), lido ->> 'cnpj_emitente', u.id)
    returning id into forn;
  end if;

  insert into public.notas_compra (loja_id, fornecedor_id, cnpj_emitente, numero, serie, chave, data_emissao, valor_total, destino, xml, usuario_id)
  values (p_loja_id, forn, lido ->> 'cnpj_emitente', lido ->> 'numero', lido ->> 'serie', nullif(lido ->> 'chave', ''),
          (lido ->> 'data_emissao')::date, (lido ->> 'valor_total')::numeric, p_destino, p_xml, u.id)
  returning id into nid;

  for it in select * from jsonb_array_elements(lido -> 'itens') loop
    select e into esc from jsonb_array_elements(coalesce(p_itens, '[]')) e where (e ->> 'n_item')::int = (it ->> 'n_item')::int;
    prod := coalesce((esc ->> 'produto_id')::uuid, case when esc is null then (it ->> 'produto_id')::uuid end);
    insert into public.nota_compra_itens (nota_id, n_item, codigo_fornecedor, gtin, descricao, unidade, quantidade, valor_unitario, produto_id, entrou)
    values (nid, (it ->> 'n_item')::int, it ->> 'codigo_fornecedor', it ->> 'gtin', it ->> 'descricao', it ->> 'unidade',
            (it ->> 'quantidade')::numeric, (it ->> 'valor_unitario')::numeric, prod, prod is not null);
    continue when prod is null;
    if (it ->> 'fracionada')::boolean then
      perform interno.erro('quantidade_fracionada', 'Item ' || (it ->> 'n_item') || ' tem quantidade fracionada: deixe-o de fora');
    end if;
    perform interno.mover_estoque(p_loja_id, prod, p_destino, (it ->> 'quantidade')::numeric::int, 'nota_compra', null, null,
                                  'notas_compra', nid, doc, null, u.id, (it ->> 'valor_unitario')::numeric);
    insert into public.produto_fornecedor_codigo (fornecedor_id, codigo, produto_id) values (forn, it ->> 'codigo_fornecedor', prod)
    on conflict (fornecedor_id, codigo) do update set produto_id = excluded.produto_id;
    custo_novo := round((it ->> 'valor_unitario')::numeric, 2);
    select custo into custo_atual from public.produtos where id = prod for update;
    if custo_novo > 0 and custo_novo <> custo_atual then
      update public.produtos set custo = custo_novo, atualizado_por = u.id where id = prod;
      insert into public.historico_custo (produto_id, custo_anterior, custo_novo, origem, documento, usuario_id)
      values (prod, custo_atual, custo_novo, 'nota_compra', doc, u.id);
    end if;
  end loop;

  insert into public.contas_pagar (loja_id, fornecedor_id, descricao, categoria, documento, valor, vencimento, origem, nota_compra_id, criado_por)
  values (p_loja_id, forn, 'Nota de compra ' || (lido ->> 'numero'), 'Fornecedor', doc, (lido ->> 'valor_total')::numeric,
          coalesce(p_vencimento, (lido ->> 'data_emissao')::date + 30), 'nota_compra', nid, u.id);
  return nid;
end
$$;
comment on function public.importar_xml_compra(uuid, text, jsonb, text, date) is 'area=estoque; telas=H12; situacao=pronta; Dá entrada (Fundo por padrão), atualiza custo com histórico, liga código do fornecedor, cria fornecedor se faltar, recusa nota repetida (número + CNPJ) e cria a conta a pagar.';

-- RLS ---------------------------------------------------------------------------
alter table public.categorias enable row level security;
alter table public.marcas enable row level security;
alter table public.fornecedores enable row level security;
alter table public.produtos enable row level security;
alter table public.historico_preco enable row level security;
alter table public.historico_custo enable row level security;
alter table public.produto_fornecedor_codigo enable row level security;
alter table public.estoque_saldos enable row level security;
alter table public.estoque_movimentos enable row level security;
alter table public.transferencias enable row level security;
alter table public.transferencia_itens enable row level security;
alter table public.notas_compra enable row level security;
alter table public.nota_compra_itens enable row level security;

create policy categorias_ler on public.categorias for select to authenticated using ((select interno.rls_eh_usuario()));
create policy marcas_ler on public.marcas for select to authenticated using ((select interno.rls_eh_usuario()));
create policy fornecedores_ler on public.fornecedores for select to authenticated using ((select interno.rls_eh_usuario()));
create policy produtos_ler on public.produtos for select to authenticated using ((select interno.rls_eh_usuario()));
create policy historico_preco_ler on public.historico_preco for select to authenticated using ((select interno.rls_tem_permissao('estoque.ver')));
create policy historico_custo_ler on public.historico_custo for select to authenticated using ((select interno.rls_tem_permissao('estoque.ver')));
create policy produto_fornecedor_codigo_ler on public.produto_fornecedor_codigo for select to authenticated using ((select interno.rls_tem_permissao('estoque.ver')));
create policy estoque_saldos_ler on public.estoque_saldos for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy estoque_movimentos_ler on public.estoque_movimentos for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy transferencias_ler on public.transferencias for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy transferencia_itens_ler on public.transferencia_itens for select to authenticated
  using (exists (select 1 from public.transferencias t where t.id = transferencia_id and t.loja_id = any ((select interno.rls_lojas_visiveis())::uuid[])));
create policy notas_compra_ler on public.notas_compra for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy nota_compra_itens_ler on public.nota_compra_itens for select to authenticated
  using (exists (select 1 from public.notas_compra n where n.id = nota_id and n.loja_id = any ((select interno.rls_lojas_visiveis())::uuid[])));

select interno.marcar_tabela_teste(t) from unnest(array[
  'public.categorias', 'public.marcas', 'public.fornecedores', 'public.produtos', 'public.historico_preco', 'public.historico_custo',
  'public.estoque_movimentos', 'public.transferencias', 'public.transferencia_itens', 'public.notas_compra', 'public.nota_compra_itens'
]::regclass[]) t;

do $$ begin perform interno.aplicar_grants(); end $$;
