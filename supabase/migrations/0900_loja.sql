-- 0900 · Loja (e-commerce), cartão ECO-01: catálogo público por loja com estoque disponível da Frente (P6),
-- pedido do site como venda aberta com reserva, colaborador do link e entrega; sem boleto (P7).
-- Área do colaborador com PIN (sessão própria, sem conta no Auth) e painel dos donos (login normal + loja.painel).

create table public.loja_config (
  loja_id             uuid primary key references public.lojas(id),
  comissao_pct        numeric(5,2) not null default 5.00 check (comissao_pct between 0 and 50),
  margem_estimada_pct numeric(5,2) not null default 45.00 check (margem_estimada_pct between 0 and 100),
  desconto_pix_pct    numeric(5,2) not null default 5.00 check (desconto_pix_pct between 0 and 30),
  promo_3por2         boolean not null default true,
  horarios            jsonb not null default '{"semana": [8, 23], "domingo": [10, 22]}',
  eta                 text,
  atualizado_em       timestamptz not null default public.agora()
);
-- Horários e prazo vindos do site atual (Google). Confirmar com o cliente (PENDENCIAS.md do e-commerce).
insert into public.loja_config (loja_id, horarios, eta)
select id, case codigo when 'PNZ' then '{"semana": [8, 23], "domingo": [10, 22]}'::jsonb else '{"semana": [8, 24], "domingo": [10, 22]}'::jsonb end,
       case codigo when 'PNZ' then '20 a 60 min' else 'no mesmo dia' end
from public.lojas;

create table public.bairros_entrega (
  id       uuid primary key default gen_random_uuid(),
  loja_id  uuid not null references public.lojas(id),
  nome     text not null,
  taxa     numeric(12,2) not null default 0 check (taxa >= 0),
  ativo    boolean not null default true,
  unique (loja_id, nome)
);

create table public.colaboradores (
  id           uuid primary key default gen_random_uuid(),
  loja_id      uuid not null references public.lojas(id),
  usuario_id   uuid references public.usuarios(id),   -- se também opera o PDV
  nome         text not null,
  slug         text not null check (slug ~ '^[a-z0-9-]{2,30}$'),  -- link: #pnz-vendedor-<slug>
  pin_hash     text not null,                        -- bcrypt (pgcrypto)
  meta_mensal  numeric(12,2) not null default 2500.00 check (meta_mensal >= 0),
  comissao_pct numeric(5,2) check (comissao_pct is null or comissao_pct between 0 and 50),  -- nulo = o da loja
  cor          text,
  ativo        boolean not null default true,
  criado_em    timestamptz not null default public.agora(),
  unique (loja_id, slug)
);

create table public.colaborador_sessoes (
  id             uuid primary key default gen_random_uuid(),  -- o token da sessão
  colaborador_id uuid not null references public.colaboradores(id) on delete cascade,
  criado_em      timestamptz not null default public.agora(),
  expira_em      timestamptz not null,
  encerrada_em   timestamptz
);

create table public.colaborador_tentativas (
  id             uuid primary key default gen_random_uuid(),
  colaborador_id uuid not null references public.colaboradores(id) on delete cascade,
  ok             boolean not null,
  criado_em      timestamptz not null default public.agora()
);
create index colaborador_tentativas_idx on public.colaborador_tentativas (colaborador_id, criado_em desc);

alter table public.vendas add constraint vendas_colaborador_fk foreign key (colaborador_id) references public.colaboradores(id) on delete set null;

-- Pedido do site: os itens, preços e a reserva ficam na venda aberta (origem 'site'); aqui o resto do pedido.
create table public.pedidos_site (
  id               uuid primary key default gen_random_uuid(),
  loja_id          uuid not null references public.lojas(id),
  numero           bigint not null,
  codigo           text not null,                       -- "PNZ-1001"
  venda_id         uuid not null unique references public.vendas(id),
  colaborador_id   uuid references public.colaboradores(id) on delete set null,
  origem           text not null default 'site' check (origem in ('site', 'link', 'balcao')),
  cliente_id       uuid references public.clientes(id) on delete set null,
  cliente_nome     text not null,
  cliente_whatsapp text not null check (cliente_whatsapp ~ '^\d{10,11}$'),
  cliente_nascimento date not null,
  tipo_entrega     text not null check (tipo_entrega in ('entrega', 'retirada')),
  horario          text,
  bairro           text,
  rua              text,
  numero_endereco  text,
  complemento      text,
  referencia       text,
  taxa_entrega     numeric(12,2) not null default 0,
  forma_pagamento  text not null check (forma_pagamento in ('pix', 'credito', 'debito', 'carteira', 'dinheiro')),  -- P7: sem boleto
  parcelas         smallint not null default 1 check (parcelas between 1 and 3),
  troco_para       numeric(12,2),
  observacao       text,
  subtotal         numeric(12,2) not null,
  desconto_promocao numeric(12,2) not null default 0,
  desconto_pix     numeric(12,2) not null default 0,
  total            numeric(12,2) not null,
  situacao         text not null default 'novo' check (situacao in ('novo', 'confirmado', 'separado', 'pronto', 'a_caminho', 'concluido', 'cancelado')),
  pago             boolean not null default false,
  uuid_local       uuid unique,
  criado_em        timestamptz not null default public.agora(),
  atualizado_em    timestamptz not null default public.agora(),
  concluido_em     timestamptz,
  cancelado_em     timestamptz,
  motivo_cancelamento text,
  unique (loja_id, numero)
);
create index pedidos_site_loja on public.pedidos_site (loja_id, situacao, criado_em desc);
create index pedidos_site_colaborador on public.pedidos_site (colaborador_id, criado_em desc);
create trigger pedidos_site_atualizado before update on public.pedidos_site for each row execute function interno.tocar_atualizado_em();

create table public.pedido_eventos (
  id             uuid primary key default gen_random_uuid(),
  pedido_id      uuid not null references public.pedidos_site(id) on delete cascade,
  de             text,
  para           text not null,
  usuario_id     uuid references public.usuarios(id),
  colaborador_id uuid references public.colaboradores(id) on delete set null,
  criado_em      timestamptz not null default public.agora()
);

create table public.comissoes (
  id             uuid primary key default gen_random_uuid(),
  colaborador_id uuid not null references public.colaboradores(id) on delete cascade,
  pedido_id      uuid not null unique references public.pedidos_site(id),
  base           numeric(12,2) not null,
  pct            numeric(5,2) not null,
  valor          numeric(12,2) not null,
  situacao       text not null default 'a_receber' check (situacao in ('a_receber', 'paga', 'cancelada')),
  pago_em        timestamptz,
  pago_por       uuid references public.usuarios(id),
  criado_em      timestamptz not null default public.agora()
);

create table public.agenda_eventos (
  id          uuid primary key default gen_random_uuid(),
  loja_id     uuid references public.lojas(id),  -- nulo = as duas
  titulo      text not null,
  tipo        text not null check (tipo in ('captacao', 'reuniao', 'fornecedor', 'pagamento', 'campanha', 'folga')),
  data        date not null,
  hora        time,
  responsavel text,
  criado_por  uuid references public.usuarios(id),
  criado_em   timestamptz not null default public.agora()
);

create table public.tarefas (
  id             uuid primary key default gen_random_uuid(),
  colaborador_id uuid not null references public.colaboradores(id) on delete cascade,
  texto          text not null,
  feita          boolean not null default false,
  feita_em       timestamptz,
  criado_por     uuid references public.usuarios(id),
  criado_em      timestamptz not null default public.agora()
);

-- Funções internas ---------------------------------------------------------------

create or replace function interno.loja_por_codigo(p_codigo text)
returns uuid
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  lid uuid;
begin
  select id into lid from public.lojas where codigo = upper(trim(coalesce(p_codigo, ''))) and ativa;
  if lid is null then perform interno.erro('loja_inexistente', 'Loja não encontrada'); end if;
  return lid;
end
$$;

create or replace function interno.colaborador_sessao(p_sessao uuid)
returns public.colaboradores
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  c public.colaboradores;
begin
  select co.* into c from public.colaborador_sessoes s join public.colaboradores co on co.id = s.colaborador_id
  where s.id = p_sessao and s.encerrada_em is null and s.expira_em > public.agora() and co.ativo;
  if c.id is null then perform interno.erro('sessao_expirada', 'Sessão expirada. Entre de novo com o seu PIN'); end if;
  return c;
end
$$;

-- Mensagem pronta do WhatsApp (igual ao protótipo).
create or replace function interno.mensagem_pedido(p_pedido uuid)
returns text
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  p public.pedidos_site;
  l public.lojas;
  m text;
  it record;
  brl text;
begin
  select * into p from public.pedidos_site where id = p_pedido;
  select * into l from public.lojas where id = p.loja_id;
  m := '*Pedido ' || p.codigo || '* · Smoke House ' || l.codigo || E'\n\n*Cliente:* ' || p.cliente_nome || E'\n*WhatsApp:* ' || p.cliente_whatsapp || E'\n\n*Itens*\n';
  for it in select i.quantidade, i.descricao, i.total from public.venda_itens i where i.venda_id = p.venda_id and not i.cancelado order by i.criado_em loop
    m := m || '• ' || it.quantidade || 'x ' || it.descricao || ' — R$ ' || to_char(it.total, 'FM999G990D00') || E'\n';
  end loop;
  m := m || E'\nSubtotal: R$ ' || to_char(p.subtotal, 'FM999G990D00');
  if p.desconto_promocao > 0 then m := m || E'\nPromoção 3 por 2: -R$ ' || to_char(p.desconto_promocao, 'FM999G990D00'); end if;
  if p.desconto_pix > 0 then m := m || E'\nDesconto Pix: -R$ ' || to_char(p.desconto_pix, 'FM999G990D00'); end if;
  if p.tipo_entrega = 'entrega' then
    m := m || E'\nEntrega: ' || case when p.taxa_entrega > 0 then 'R$ ' || to_char(p.taxa_entrega, 'FM999G990D00') else 'Grátis' end
           || E'\n\n*Endereço:* ' || coalesce(p.rua, '') || ', ' || coalesce(p.numero_endereco, '') || coalesce(' · ' || nullif(p.complemento, ''), '')
           || ' · ' || coalesce(p.bairro, '') || coalesce(E'\nReferência: ' || nullif(p.referencia, ''), '');
  else
    m := m || E'\n\n*Retirada na loja* · ' || coalesce(p.horario, 'O quanto antes');
  end if;
  m := m || E'\n\n*Total: R$ ' || to_char(p.total, 'FM999G990D00') || E'*\n*Pagamento:* '
         || case p.forma_pagamento when 'pix' then 'Pix' when 'credito' then 'Cartão de crédito' || case when p.parcelas > 1 then ' em ' || p.parcelas || 'x sem juros' else '' end
                 when 'debito' then 'Cartão de débito' when 'carteira' then 'Carteira digital' else 'Dinheiro' || coalesce(' · troco para R$ ' || to_char(p.troco_para, 'FM999G990D00'), '') end;
  if nullif(p.observacao, '') is not null then m := m || E'\n*Obs.:* ' || p.observacao; end if;
  if p.colaborador_id is not null then m := m || E'\n\n*Colaborador:* ' || (select nome from public.colaboradores where id = p.colaborador_id); end if;
  return m;
end
$$;

-- Conclui o pedido pelo mesmo caminho do PDV: número DAV da loja, baixa da frente, pagamento e comissão.
create or replace function interno.concluir_pedido(p_pedido uuid, p_usuario uuid, p_colaborador uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.pedidos_site;
  v public.vendas;
  it record;
  num bigint;
  doc text;
  forma uuid;
  pct numeric;
begin
  select * into p from public.pedidos_site where id = p_pedido for update;
  select * into v from public.vendas where id = p.venda_id for update;
  if v.situacao <> 'aberta' then perform interno.erro('pedido_ja_fechado', 'Este pedido já foi concluído ou cancelado'); end if;
  num := interno.proximo_numero(v.loja_id, 'dav', 0::smallint);
  doc := 'DAV ' || num || ' (pedido ' || p.codigo || ')';
  for it in select i.produto_id, sum(i.quantidade)::int as qtd from public.venda_itens i where i.venda_id = v.id and not i.cancelado group by 1 order by 1 loop
    perform interno.mover_estoque(v.loja_id, it.produto_id, 'frente', -it.qtd, 'venda', null, null, 'vendas', v.id, doc, null, p_usuario);
  end loop;
  delete from public.reservas where venda_id = v.id;
  select f.id into forma from public.formas_pagamento f
  where f.loja_id = v.loja_id and f.ativa and f.tipo = case p.forma_pagamento when 'carteira' then 'outro' else p.forma_pagamento end
  order by f.ordem limit 1;
  if forma is null then
    select f.id into forma from public.formas_pagamento f where f.loja_id = v.loja_id and f.tipo not in ('prazo', 'credito_cliente') order by f.ordem limit 1;
  end if;
  insert into public.venda_pagamentos (venda_id, forma_id, tipo, valor, parcelas)
  select v.id, forma, f.tipo, v.total, p.parcelas from public.formas_pagamento f where f.id = forma;
  update public.vendas set situacao = 'finalizada', numero = num, serie = 0, finalizada_em = public.agora(), finalizada_por = p_usuario where id = v.id;
  update public.pedidos_site set situacao = 'concluido', concluido_em = public.agora(), pago = true where id = p.id;
  if p.colaborador_id is not null then
    select coalesce(c.comissao_pct, lc.comissao_pct) into pct from public.colaboradores c join public.loja_config lc on lc.loja_id = c.loja_id where c.id = p.colaborador_id;
    insert into public.comissoes (colaborador_id, pedido_id, base, pct, valor)
    values (p.colaborador_id, p.id, p.total - p.taxa_entrega, pct, round((p.total - p.taxa_entrega) * pct / 100, 2)) on conflict (pedido_id) do nothing;
  end if;
  if v.cliente_id is not null then perform interno.recalcular_etiquetas(v.cliente_id); end if;
end
$$;

-- Muda a situação do pedido (colaborador ou Gestão). Concluir baixa o estoque; cancelar solta a reserva.
create or replace function interno.mudar_situacao_pedido(p_pedido uuid, p_para text, p_usuario uuid, p_colaborador uuid, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.pedidos_site;
  ordem text[] := array['novo', 'confirmado', 'separado', 'pronto', 'a_caminho', 'concluido'];
begin
  select * into p from public.pedidos_site where id = p_pedido for update;
  if not found then perform interno.erro('pedido_inexistente', 'Pedido não encontrado'); end if;
  if p.situacao in ('concluido', 'cancelado') then perform interno.erro('pedido_ja_fechado', 'Este pedido já foi concluído ou cancelado'); end if;
  if p_para not in ('confirmado', 'separado', 'pronto', 'a_caminho', 'concluido', 'cancelado') then
    perform interno.erro('situacao_invalida', 'Situação inválida');
  end if;
  if p_para = 'pronto' and p.tipo_entrega = 'entrega' then perform interno.erro('situacao_invalida', 'Pedido de entrega vai para "Saiu para entrega"'); end if;
  if p_para = 'a_caminho' and p.tipo_entrega = 'retirada' then perform interno.erro('situacao_invalida', 'Pedido de retirada vai para "Pronto para retirada"'); end if;
  if p_para <> 'cancelado' and array_position(ordem, p_para) <= array_position(ordem, p.situacao) then
    perform interno.erro('situacao_invalida', 'O pedido já passou dessa etapa');
  end if;
  insert into public.pedido_eventos (pedido_id, de, para, usuario_id, colaborador_id) values (p.id, p.situacao, p_para, p_usuario, p_colaborador);
  if p_para = 'concluido' then
    perform interno.concluir_pedido(p.id, p_usuario, p_colaborador);
  elsif p_para = 'cancelado' then
    update public.vendas set situacao = 'cancelada', cancelada_em = public.agora(), cancelada_por = p_usuario where id = p.venda_id and situacao = 'aberta';
    delete from public.reservas where venda_id = p.venda_id;
    update public.pedidos_site set situacao = 'cancelado', cancelado_em = public.agora(), motivo_cancelamento = p_motivo where id = p.id;
  else
    update public.pedidos_site set situacao = p_para where id = p.id;
  end if;
end
$$;

create or replace function interno.pedido_json(p_pedido uuid)
returns jsonb
language sql stable
security definer
set search_path = ''
as $$
  select to_jsonb(p) || jsonb_build_object(
    'loja', (select codigo from public.lojas where id = p.loja_id),
    'colaborador', (select nome from public.colaboradores where id = p.colaborador_id),
    'itens', (select coalesce(jsonb_agg(jsonb_build_object('produto_id', i.produto_id, 'descricao', i.descricao, 'quantidade', i.quantidade,
              'preco_unitario', i.preco_unitario, 'total', i.total) order by i.criado_em), '[]') from public.venda_itens i where i.venda_id = p.venda_id and not i.cancelado),
    'venda_numero', (select numero from public.vendas where id = p.venda_id),
    'eventos', (select coalesce(jsonb_agg(jsonb_build_object('de', e.de, 'para', e.para, 'criado_em', e.criado_em,
              'por', coalesce((select nome from public.usuarios where id = e.usuario_id), (select nome from public.colaboradores where id = e.colaborador_id))) order by e.criado_em), '[]')
              from public.pedido_eventos e where e.pedido_id = p.id))
  from public.pedidos_site p where p.id = p_pedido
$$;

-- RPCs públicas (site, anon) ---------------------------------------------------

create or replace function public.loja_lojas()
returns table (codigo text, nome text, cidade text, uf text, endereco text, numero text, bairro text, cep text, telefone text, whatsapp text,
               horarios jsonb, eta text, aberta_agora boolean, desconto_pix_pct numeric, promo_3por2 boolean)
language sql stable
security definer
set search_path = ''
as $$
  select l.codigo, l.nome, l.cidade, l.uf::text, l.endereco, l.numero, l.bairro, l.cep, l.telefone, l.whatsapp, c.horarios, c.eta,
         (with agora_local as (select (public.agora() at time zone 'America/Recife') as t)
          select extract(hour from t) + extract(minute from t) / 60.0
                 >= ((case when extract(dow from t) = 0 then c.horarios -> 'domingo' else c.horarios -> 'semana' end) ->> 0)::numeric
             and extract(hour from t) + extract(minute from t) / 60.0
                 < ((case when extract(dow from t) = 0 then c.horarios -> 'domingo' else c.horarios -> 'semana' end) ->> 1)::numeric
          from agora_local),
         c.desconto_pix_pct, c.promo_3por2
  from public.lojas l join public.loja_config c on c.loja_id = l.id
  where l.ativa order by l.codigo
$$;
comment on function public.loja_lojas() is 'area=loja; telas=E02,E03,E13,E15; situacao=pronta; Público (anon): lojas com endereço, WhatsApp, horários, prazo de entrega, aberta agora (hora do servidor), desconto Pix e 3 por 2.';

create or replace function public.loja_categorias(p_loja text default null)
returns table (id uuid, nome text, ordem smallint, produtos bigint)
language sql stable
security definer
set search_path = ''
as $$
  select c.id, c.nome, c.ordem, count(p.id)
  from public.categorias c left join public.produtos p on p.categoria_id = c.id and p.ativo and p.visivel_site
  where c.ativa and c.visivel_site
  group by c.id order by c.ordem, c.nome
$$;
comment on function public.loja_categorias(text) is 'area=loja; telas=E03,E04,E07; situacao=pronta; Público (anon): categorias visíveis no site com a contagem de produtos.';

-- Catálogo: preço, foto e disponível na Frente de loja (frente − reservado, P6). Nunca devolve custo.
create or replace function public.loja_catalogo(p_loja text, p_categoria_id uuid default null, p_busca text default null, p_ids uuid[] default null, p_limite integer default 200)
returns table (id uuid, codigo integer, descricao text, marca text, categoria_id uuid, categoria text, unidade text, preco numeric, preco_atacado numeric,
               qtd_min_atacado integer, foto_path text, disponivel integer, destaque boolean, promocao_3por2 boolean)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  lid uuid := interno.loja_por_codigo(p_loja);
  b text := interno.normalizar(trim(coalesce(p_busca, '')));
begin
  return query
  select p.id, p.codigo, p.descricao, m.nome, c.id, c.nome, p.unidade, p.preco_venda, p.preco_atacado, p.qtd_min_atacado, p.foto_path,
         greatest(coalesce(s.quantidade, 0) - interno.reservado(lid, p.id), 0), p.site_destaque, p.site_promocao
  from public.produtos p
  left join public.categorias c on c.id = p.categoria_id
  left join public.marcas m on m.id = p.marca_id
  left join public.estoque_saldos s on s.produto_id = p.id and s.loja_id = lid and s.local = 'frente'
  where p.ativo and p.visivel_site and (c.id is null or (c.ativa and c.visivel_site))
    and (p_categoria_id is null or p.categoria_id = p_categoria_id)
    and (p_ids is null or p.id = any (p_ids))
    and (b = '' or p.busca like '%' || b || '%' or interno.normalizar(coalesce(m.nome, '')) like '%' || b || '%' or interno.normalizar(coalesce(c.nome, '')) like '%' || b || '%')
  order by p.site_destaque desc, p.busca
  limit least(greatest(coalesce(p_limite, 200), 1), 1000);
end
$$;
comment on function public.loja_catalogo(text, uuid, text, uuid[], integer) is 'area=loja; telas=E03,E04,E05,E06,E08,C05; situacao=pronta; Público (anon): produtos ativos e visíveis no site da loja (PNZ ou LEM) com preço, foto e disponível na Frente de loja (frente − reservado, P6). Sem custo.';

create or replace function public.loja_bairros(p_loja text)
returns table (nome text, taxa numeric)
language sql stable
security definer
set search_path = ''
as $$
  select b.nome, b.taxa from public.bairros_entrega b where b.loja_id = interno.loja_por_codigo(p_loja) and b.ativo order by b.nome
$$;
comment on function public.loja_bairros(text) is 'area=loja; telas=E10; situacao=pronta; Público (anon): bairros atendidos e taxa de entrega da loja.';

create or replace function public.loja_colaborador_link(p_loja text, p_slug text)
returns table (nome text, slug text, loja text)
language sql stable
security definer
set search_path = ''
as $$
  select c.nome, c.slug, l.codigo from public.colaboradores c join public.lojas l on l.id = c.loja_id
  where l.codigo = upper(trim(coalesce(p_loja, ''))) and c.slug = lower(trim(coalesce(p_slug, ''))) and c.ativo
$$;
comment on function public.loja_colaborador_link(text, text) is 'area=loja; telas=E15,E09; situacao=pronta; Público (anon): resolve o link do colaborador (#pnz-vendedor-carla) para o nome a mostrar.';

-- Pedido do site: vira venda aberta com reserva da Frente (P6). Preços, promoções e taxa são calculados aqui.
-- p_pedido = {
--   "itens": [{"produto_id": "...", "quantidade": 2}],
--   "cliente": {"nome": "Nome Sobrenome", "whatsapp": "(87) 99999-9999", "nascimento": "1990-05-20"},
--   "entrega": {"tipo": "entrega"|"retirada", "bairro": "Centro", "rua": "...", "numero": "...", "complemento": "", "referencia": "", "horario": "O quanto antes"},
--   "pagamento": {"forma": "pix"|"credito"|"debito"|"carteira"|"dinheiro", "parcelas": 1, "troco_para": 100},
--   "observacao": "", "colaborador": "carla", "uuid_local": "..."
-- }
create or replace function public.loja_criar_pedido(p_loja text, p_pedido jsonb)
returns table (pedido_id uuid, codigo text, total numeric, mensagem_whatsapp text, whatsapp_loja text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  lid uuid := interno.loja_por_codigo(p_loja);
  l public.lojas;
  cfg public.loja_config;
  cli jsonb := coalesce(p_pedido -> 'cliente', '{}');
  ent jsonb := coalesce(p_pedido -> 'entrega', '{}');
  pag jsonb := coalesce(p_pedido -> 'pagamento', '{}');
  v_nome text := trim(coalesce(cli ->> 'nome', ''));
  v_whats text := interno.so_digitos(cli ->> 'whatsapp');
  v_nasc date;
  v_tipo text := coalesce(ent ->> 'tipo', 'retirada');
  v_forma text := coalesce(pag ->> 'forma', '');
  v_parc integer := coalesce((pag ->> 'parcelas')::int, 1);
  v_taxa numeric := 0;
  v_colab uuid;
  v_vid uuid;
  v_pid uuid;
  v_num bigint;
  v_cod text;
  v_sub numeric; v_promo numeric := 0; v_pix numeric := 0; v_total numeric;
  it record;
  disp integer;
  existente uuid;
begin
  if (p_pedido ->> 'uuid_local') is not null then
    select ps.id into existente from public.pedidos_site ps where ps.uuid_local = (p_pedido ->> 'uuid_local')::uuid;
    if existente is not null then
      return query select ps.id, ps.codigo, ps.total, interno.mensagem_pedido(ps.id), (select lj.whatsapp from public.lojas lj where lj.id = ps.loja_id)
                   from public.pedidos_site ps where ps.id = existente;
      return;
    end if;
  end if;
  select * into l from public.lojas where id = lid;
  select * into cfg from public.loja_config where loja_id = lid;

  if array_length(regexp_split_to_array(v_nome, '\s+'), 1) < 2 then perform interno.erro('nome_invalido', 'Digite nome e sobrenome.'); end if;
  if v_whats is null or length(v_whats) not in (10, 11) then perform interno.erro('whatsapp_invalido', 'Digite o WhatsApp com DDD.'); end if;
  begin
    v_nasc := (cli ->> 'nascimento')::date;
  exception when others then
    perform interno.erro('nascimento_invalido', 'Use o formato dd/mm/aaaa.');
  end;
  if v_nasc is null then perform interno.erro('nascimento_invalido', 'Use o formato dd/mm/aaaa.'); end if;
  if extract(year from age(public.hoje(), v_nasc)) < 18 then
    perform interno.erro('menor_de_idade', 'A compra é permitida apenas para maiores de 18 anos.');
  end if;
  if v_forma = 'boleto' then perform interno.erro('forma_invalida', 'Boleto não é aceito. Pague por Pix ou cartão.'); end if;
  if v_forma not in ('pix', 'credito', 'debito', 'carteira', 'dinheiro') then perform interno.erro('forma_invalida', 'Escolha a forma de pagamento.'); end if;
  if v_tipo not in ('entrega', 'retirada') then perform interno.erro('entrega_invalida', 'Escolha entrega ou retirada.'); end if;
  if v_tipo = 'entrega' then
    select b.taxa into v_taxa from public.bairros_entrega b where b.loja_id = lid and b.ativo and b.nome = ent ->> 'bairro';
    if v_taxa is null then perform interno.erro('bairro_invalido', 'Escolha o bairro.'); end if;
    if nullif(trim(coalesce(ent ->> 'rua', '')), '') is null then perform interno.erro('rua_obrigatoria', 'Digite a rua.'); end if;
    if nullif(trim(coalesce(ent ->> 'numero', '')), '') is null then perform interno.erro('numero_obrigatorio', 'Digite o número.'); end if;
  end if;
  if jsonb_typeof(p_pedido -> 'itens') <> 'array' or jsonb_array_length(p_pedido -> 'itens') = 0 then
    perform interno.erro('carrinho_vazio', 'O carrinho está vazio.');
  end if;
  if nullif(p_pedido ->> 'colaborador', '') is not null then
    select c.id into v_colab from public.colaboradores c where c.loja_id = lid and c.slug = lower(p_pedido ->> 'colaborador') and c.ativo;
  end if;

  insert into public.vendas (loja_id, tipo, origem, colaborador_id) values (lid, 'dav', 'site', v_colab) returning id into v_vid;

  for it in select p.id, p.codigo, p.descricao, p.unidade, p.preco_venda, p.custo, p.site_promocao, sum((e ->> 'quantidade')::numeric) as qtd
            from jsonb_array_elements(p_pedido -> 'itens') e join public.produtos p on p.id = (e ->> 'produto_id')::uuid
            where p.ativo and p.visivel_site group by p.id order by p.id loop
    if it.qtd is null or it.qtd <= 0 or it.qtd <> trunc(it.qtd) then perform interno.erro('quantidade_invalida', 'Quantidade inválida.'); end if;
    insert into public.estoque_saldos (produto_id, loja_id, local) values (it.id, lid, 'frente') on conflict do nothing;
    perform 1 from public.estoque_saldos s where s.produto_id = it.id and s.loja_id = lid and s.local = 'frente' for update;
    disp := interno.saldo(lid, it.id, 'frente') - interno.reservado(lid, it.id);
    if disp < it.qtd then
      perform interno.erro('sem_estoque', 'Só temos ' || greatest(disp, 0) || ' de ' || it.descricao || ' nesta loja.');
    end if;
    insert into public.venda_itens (venda_id, produto_id, codigo, descricao, unidade, quantidade, preco_tabela, preco_unitario, custo_unitario)
    values (v_vid, it.id, it.codigo, it.descricao, it.unidade, it.qtd::int, it.preco_venda, it.preco_venda, it.custo);
    perform interno.atualizar_reserva(v_vid, it.id);
  end loop;
  if (select count(*) from public.venda_itens vi where vi.venda_id = v_vid) <> (select count(distinct (e ->> 'produto_id')) from jsonb_array_elements(p_pedido -> 'itens') e) then
    perform interno.erro('produto_indisponivel', 'Um dos produtos não está mais disponível no site.');
  end if;

  select coalesce(sum(vi.total), 0) into v_sub from public.venda_itens vi where vi.venda_id = v_vid;
  if cfg.promo_3por2 then
    -- a cada 3 unidades de produtos "3 por 2", a de menor valor sai de graça
    select coalesce(sum(u.preco), 0) into v_promo from (
      select x.preco, row_number() over (order by x.preco) as rn, count(*) over () as n
      from (select vi.preco_unitario as preco from public.venda_itens vi join public.produtos p on p.id = vi.produto_id
            cross join generate_series(1, vi.quantidade) where vi.venda_id = v_vid and p.site_promocao) x) u
    where u.rn <= u.n / 3;
  end if;
  if v_forma = 'pix' then v_pix := round((v_sub - v_promo) * cfg.desconto_pix_pct / 100, 2); end if;
  if v_forma = 'credito' then
    if v_parc < 1 or v_parc > (case when v_sub - v_promo >= 60 then least(3, floor((v_sub - v_promo) / 30))::int else 1 end) then
      perform interno.erro('parcelas_invalidas', 'Até 3x sem juros a partir de R$ 60 (parcela mínima de R$ 30).');
    end if;
  else
    v_parc := 1;
  end if;
  v_total := v_sub - v_promo - v_pix + v_taxa;
  update public.vendas set desconto_valor = v_promo + v_pix, acrescimo_valor = v_taxa where id = v_vid;
  perform interno.recalcular_venda(v_vid);

  v_num := interno.proximo_numero(lid, 'pedido_site', 0::smallint) + 1000;
  v_cod := l.codigo || '-' || v_num;
  insert into public.pedidos_site (loja_id, numero, codigo, venda_id, colaborador_id, origem, cliente_nome, cliente_whatsapp, cliente_nascimento,
    tipo_entrega, horario, bairro, rua, numero_endereco, complemento, referencia, taxa_entrega, forma_pagamento, parcelas, troco_para, observacao,
    subtotal, desconto_promocao, desconto_pix, total, uuid_local)
  values (lid, v_num, v_cod, v_vid, v_colab, case when v_colab is not null then 'link' else 'site' end, v_nome, v_whats, v_nasc,
    v_tipo, nullif(ent ->> 'horario', ''), nullif(ent ->> 'bairro', ''), nullif(ent ->> 'rua', ''), nullif(ent ->> 'numero', ''),
    nullif(ent ->> 'complemento', ''), nullif(ent ->> 'referencia', ''), v_taxa, v_forma, v_parc,
    case when v_forma = 'dinheiro' then nullif(pag ->> 'troco_para', '')::numeric end, nullif(left(trim(coalesce(p_pedido ->> 'observacao', '')), 500), ''),
    v_sub, v_promo, v_pix, v_total, (p_pedido ->> 'uuid_local')::uuid)
  returning id into v_pid;
  insert into public.pedido_eventos (pedido_id, de, para) values (v_pid, null, 'novo');
  return query select v_pid, v_cod, v_total, interno.mensagem_pedido(v_pid), l.whatsapp;
end
$$;
comment on function public.loja_criar_pedido(text, jsonb) is 'area=loja; telas=E09,E10,E11,E12,E15; situacao=pronta; retorno=PedidoCriado; Público (anon): registra o pedido como venda aberta com reserva da Frente (P6). Valida 18+, WhatsApp, bairro, estoque; calcula 3 por 2, 5% no Pix e taxa no servidor; sem boleto (P7). Devolve código e a mensagem do WhatsApp.';

-- Área do colaborador (anon com sessão do PIN) --------------------------------

create or replace function public.colaborador_entrar(p_loja text, p_colaborador text, p_pin text)
returns table (sessao uuid, expira_em timestamptz, colaborador_id uuid, nome text, loja text, slug text, erro text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  lid uuid := interno.loja_por_codigo(p_loja);
  c public.colaboradores;
  falhas integer;
  sid uuid;
  exp timestamptz := public.agora() + interval '12 hours';
begin
  select * into c from public.colaboradores co where co.loja_id = lid and co.slug = lower(trim(coalesce(p_colaborador, ''))) and co.ativo;
  if c.id is null then
    return query select null::uuid, null::timestamptz, null::uuid, null::text, null::text, null::text, 'PIN incorreto'::text; return;
  end if;
  select count(*) into falhas from public.colaborador_tentativas t
  where t.colaborador_id = c.id and not t.ok and t.criado_em > public.agora() - interval '15 minutes'
    and t.criado_em > coalesce((select max(t2.criado_em) from public.colaborador_tentativas t2 where t2.colaborador_id = c.id and t2.ok), '-infinity');
  if falhas >= 5 then
    return query select null::uuid, null::timestamptz, null::uuid, null::text, null::text, null::text, 'Muitas tentativas. Aguarde 15 minutos'::text; return;
  end if;
  if c.pin_hash <> extensions.crypt(coalesce(p_pin, ''), c.pin_hash) then
    insert into public.colaborador_tentativas (colaborador_id, ok) values (c.id, false);
    return query select null::uuid, null::timestamptz, null::uuid, null::text, null::text, null::text, 'PIN incorreto'::text; return;
  end if;
  insert into public.colaborador_tentativas (colaborador_id, ok) values (c.id, true);
  insert into public.colaborador_sessoes (colaborador_id, expira_em) values (c.id, exp) returning id into sid;
  return query select sid, exp, c.id, c.nome, upper(p_loja), c.slug, null::text;
end
$$;
comment on function public.colaborador_entrar(text, text, text) is 'area=loja; telas=C01; situacao=pronta; Público (anon): PIN do colaborador → sessão de 12 h. Erro vem no campo erro (não em exceção) para a tentativa ficar gravada; 5 erros em 15 min bloqueiam.';

create or replace function public.colaborador_sair(p_sessao uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.colaborador_sessoes set encerrada_em = public.agora() where id = p_sessao and encerrada_em is null
$$;
comment on function public.colaborador_sair(uuid) is 'area=loja; telas=C02; situacao=pronta; Público (anon): encerra a sessão do PIN.';

create or replace function public.colaborador_inicio(p_sessao uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  c public.colaboradores := interno.colaborador_sessao(p_sessao);
  h date := public.hoje();
begin
  return jsonb_build_object(
    'colaborador', jsonb_build_object('id', c.id, 'nome', c.nome, 'slug', c.slug, 'meta_mensal', c.meta_mensal, 'cor', c.cor),
    'loja', (select jsonb_build_object('codigo', l.codigo, 'nome', l.nome, 'whatsapp', l.whatsapp) from public.lojas l where l.id = c.loja_id),
    'vendido_mes', (select coalesce(sum(p.total), 0) from public.pedidos_site p where p.colaborador_id = c.id and p.situacao = 'concluido'
                    and date_trunc('month', interno.data_local(p.concluido_em)) = date_trunc('month', h)),
    'comissao_mes', (select coalesce(sum(cm.valor), 0) from public.comissoes cm where cm.colaborador_id = c.id and cm.situacao <> 'cancelada'
                     and date_trunc('month', interno.data_local(cm.criado_em)) = date_trunc('month', h)),
    'pedidos_ativos', (select count(*) from public.pedidos_site p where p.colaborador_id = c.id and p.situacao not in ('concluido', 'cancelado')),
    'pedidos_sem_dono', (select count(*) from public.pedidos_site p where p.loja_id = c.loja_id and p.colaborador_id is null and p.situacao not in ('concluido', 'cancelado')),
    'tarefas', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'texto', t.texto, 'feita', t.feita) order by t.feita, t.criado_em), '[]')
                from public.tarefas t where t.colaborador_id = c.id),
    'agora', public.agora());
end
$$;
comment on function public.colaborador_inicio(uuid) is 'area=loja; telas=C02,C06; situacao=pronta; retorno=ColaboradorInicio; Público com sessão: nome, link (slug), meta, vendido e comissão no mês, pedidos ativos e sem dono, tarefas.';

create or replace function public.colaborador_pedidos(p_sessao uuid, p_filtro text default 'ativos')
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  c public.colaboradores := interno.colaborador_sessao(p_sessao);
begin
  return (select coalesce(jsonb_agg(interno.pedido_json(p.id) order by p.criado_em desc), '[]')
          from public.pedidos_site p
          where p.loja_id = c.loja_id
            and case coalesce(p_filtro, 'ativos')
                  when 'sem_dono' then p.colaborador_id is null and p.situacao not in ('concluido', 'cancelado')
                  when 'concluidos' then p.colaborador_id = c.id and p.situacao = 'concluido'
                  when 'todos' then p.colaborador_id = c.id
                  else p.colaborador_id = c.id and p.situacao not in ('concluido', 'cancelado') end);
end
$$;
comment on function public.colaborador_pedidos(uuid, text) is 'area=loja; telas=C02,C03; situacao=pronta; Público com sessão: pedidos do colaborador (ativos, concluidos, todos) ou sem dono da loja, com itens e histórico.';

create or replace function public.colaborador_assumir_pedido(p_sessao uuid, p_pedido_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.colaboradores := interno.colaborador_sessao(p_sessao);
begin
  update public.pedidos_site set colaborador_id = c.id
  where id = p_pedido_id and loja_id = c.loja_id and colaborador_id is null and situacao not in ('concluido', 'cancelado');
  if not found then perform interno.erro('pedido_indisponivel', 'Este pedido já tem um responsável'); end if;
  update public.vendas set colaborador_id = c.id where id = (select venda_id from public.pedidos_site where id = p_pedido_id);
end
$$;
comment on function public.colaborador_assumir_pedido(uuid, uuid) is 'area=loja; telas=C03; situacao=pronta; Público com sessão: assume um pedido sem dono da loja.';

create or replace function public.colaborador_avancar_pedido(p_sessao uuid, p_pedido_id uuid, p_situacao text, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.colaboradores := interno.colaborador_sessao(p_sessao);
begin
  if not exists (select 1 from public.pedidos_site p where p.id = p_pedido_id and p.loja_id = c.loja_id and p.colaborador_id = c.id) then
    perform interno.erro('pedido_inexistente', 'Pedido não encontrado');
  end if;
  perform interno.mudar_situacao_pedido(p_pedido_id, p_situacao, c.usuario_id, c.id, p_motivo);
end
$$;
comment on function public.colaborador_avancar_pedido(uuid, uuid, text, text) is 'area=loja; telas=C03; situacao=pronta; Público com sessão: confirmado → separado → pronto (retirada) ou a_caminho (entrega) → concluido; ou cancelado. Concluir baixa a Frente pelo caminho do PDV (número DAV da loja) e gera a comissão; cancelar solta a reserva.';

create or replace function public.colaborador_estoque(p_sessao uuid, p_busca text default null)
returns table (id uuid, codigo integer, descricao text, categoria text, preco numeric, frente integer, reservado integer, disponivel integer, minimo integer)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  c public.colaboradores := interno.colaborador_sessao(p_sessao);
  b text := interno.normalizar(trim(coalesce(p_busca, '')));
begin
  return query
  select p.id, p.codigo, p.descricao, cat.nome, p.preco_venda, coalesce(s.quantidade, 0), interno.reservado(c.loja_id, p.id),
         greatest(coalesce(s.quantidade, 0) - interno.reservado(c.loja_id, p.id), 0), coalesce(s.minimo, 0)
  from public.produtos p left join public.categorias cat on cat.id = p.categoria_id
  left join public.estoque_saldos s on s.produto_id = p.id and s.loja_id = c.loja_id and s.local = 'frente'
  where p.ativo and (b = '' or p.busca like '%' || b || '%')
  order by p.busca;
end
$$;
comment on function public.colaborador_estoque(uuid, text) is 'area=loja; telas=C05; situacao=pronta; Público com sessão: estoque da Frente da loja do colaborador (frente, reservado, disponível, mínimo).';

create or replace function public.colaborador_comissoes(p_sessao uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  c public.colaboradores := interno.colaborador_sessao(p_sessao);
  pct numeric;
  h date := public.hoje();
begin
  select coalesce(c.comissao_pct, lc.comissao_pct) into pct from public.loja_config lc where lc.loja_id = c.loja_id;
  return jsonb_build_object(
    'taxa_pct', pct,
    'a_receber', (select coalesce(sum(valor), 0) from public.comissoes where colaborador_id = c.id and situacao = 'a_receber'),
    'qtd_a_receber', (select count(*) from public.comissoes where colaborador_id = c.id and situacao = 'a_receber'),
    'paga', (select coalesce(sum(valor), 0) from public.comissoes where colaborador_id = c.id and situacao = 'paga'),
    'qtd_paga', (select count(*) from public.comissoes where colaborador_id = c.id and situacao = 'paga'),
    'prevista', (select coalesce(round(sum(p.total - p.taxa_entrega) * pct / 100, 2), 0) from public.pedidos_site p
                 where p.colaborador_id = c.id and p.situacao not in ('concluido', 'cancelado')),
    'qtd_prevista', (select count(*) from public.pedidos_site p where p.colaborador_id = c.id and p.situacao not in ('concluido', 'cancelado')),
    'total_mes', (select coalesce(sum(valor), 0) from public.comissoes where colaborador_id = c.id and situacao <> 'cancelada'
                  and date_trunc('month', interno.data_local(criado_em)) = date_trunc('month', h)),
    'extrato', (select coalesce(jsonb_agg(x order by x.data desc), '[]') from (
        select p.criado_em as data, p.codigo as pedido, p.cliente_nome as cliente, p.total as valor,
               coalesce(cm.valor, round((p.total - p.taxa_entrega) * pct / 100, 2)) as comissao,
               case when cm.situacao = 'paga' then 'paga' when cm.situacao = 'a_receber' then 'a_receber' else 'prevista' end as situacao
        from public.pedidos_site p left join public.comissoes cm on cm.pedido_id = p.id
        where p.colaborador_id = c.id and p.situacao <> 'cancelado') x));
end
$$;
comment on function public.colaborador_comissoes(uuid) is 'area=loja; telas=C07; situacao=pronta; retorno=ColaboradorComissoes; Público com sessão: taxa, a receber, prevista, já paga, total no mês e extrato.';

create or replace function public.colaborador_tarefa(p_sessao uuid, p_tarefa_id uuid, p_feita boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.colaboradores := interno.colaborador_sessao(p_sessao);
begin
  update public.tarefas set feita = coalesce(p_feita, false), feita_em = case when p_feita then public.agora() end
  where id = p_tarefa_id and colaborador_id = c.id;
  if not found then perform interno.erro('tarefa_inexistente', 'Tarefa não encontrada'); end if;
end
$$;
comment on function public.colaborador_tarefa(uuid, uuid, boolean) is 'area=loja; telas=C02; situacao=pronta; Público com sessão: marca ou desmarca tarefa.';

create or replace function public.colaborador_venda_balcao(p_sessao uuid, p_itens jsonb, p_cliente_nome text default null, p_whatsapp text default null, p_forma text default 'pix')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform interno.erro('nao_implementado', 'nao_implementado: colaborador_venda_balcao (decidir se a venda no balcão continua ao lado do PDV; se continuar, precisa de caixa aberto)');
  return null;
end
$$;
comment on function public.colaborador_venda_balcao(uuid, jsonb, text, text, text) is 'area=loja; telas=C04; situacao=nao_implementada; Venda no balcão pela área do colaborador. Pendente de decisão (venda fora do caixa do PDV).';

-- Painel dos donos e Gestão (login normal; loja.painel / loja.pedidos) ---------

create or replace function interno.periodo(p text)
returns table (de date, ate date)
language sql stable
set search_path = ''
as $$
  select case coalesce(p, 'mes')
           when 'hoje' then public.hoje()
           when 'semana' then public.hoje() - 6
           when 'ano' then date_trunc('year', public.hoje())::date
           else date_trunc('month', public.hoje())::date end,
         public.hoje()
$$;

create or replace function public.donos_visao_geral(p_loja text default null, p_periodo text default 'mes')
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
      'faturamento', (select coalesce(sum(total), 0) from v),
      'vendas', (select count(*) from v),
      'ticket_medio', (select coalesce(round(avg(total), 2), 0) from v),
      'por_loja', (select coalesce(jsonb_agg(x), '[]') from (select l.codigo, coalesce(sum(v.total), 0) as total, count(v.id) as vendas
                   from public.lojas l left join v on v.loja_id = l.id where lid is null or l.id = lid group by l.codigo order by l.codigo) x),
      'por_origem', (select coalesce(jsonb_agg(x), '[]') from (select v.origem, v.tipo, sum(v.total) as total, count(*) as vendas from v group by 1, 2) x),
      'por_dia', (select coalesce(jsonb_agg(x order by x.dia), '[]') from (select interno.data_local(v.finalizada_em) as dia, l.codigo as loja, sum(v.total) as total
                  from v join public.lojas l on l.id = v.loja_id group by 1, 2) x),
      'top_produtos', (select coalesce(jsonb_agg(x), '[]') from (select i.descricao, sum(i.quantidade)::int as quantidade, sum(i.total) as total
                       from v join public.venda_itens i on i.venda_id = v.id and not i.cancelado group by i.descricao order by sum(i.total) desc limit 5) x),
      'pedidos_abertos', (select count(*) from public.pedidos_site p where (lid is null or p.loja_id = lid) and p.situacao not in ('concluido', 'cancelado')),
      'proximos_eventos', (select coalesce(jsonb_agg(x order by x.data, x.hora), '[]') from (select e.id, e.titulo, e.tipo, e.data, e.hora, e.responsavel
                           from public.agenda_eventos e where e.data >= public.hoje() and (lid is null or e.loja_id is null or e.loja_id = lid)
                           order by e.data, e.hora limit 5) x)
    ) from (select 1) s);
end
$$;
comment on function public.donos_visao_geral(text, text) is 'area=loja; telas=O02; situacao=pronta; retorno=DonosVisaoGeral; Faturamento (PDV + site) por loja, origem e dia, ticket médio, top 5, pedidos abertos e próximos eventos. Período: hoje, semana, mes, ano. Loja: PNZ, LEM ou ALL.';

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
                   and cp.vencimento between d1 and d2),
      'despesas_por_categoria', (select coalesce(jsonb_agg(x), '[]') from (select cp.categoria, sum(cp.valor) as total from public.contas_pagar cp
                   where cp.situacao <> 'cancelada' and (lid is null or cp.loja_id = lid) and cp.vencimento between d1 and d2 group by 1 order by 2 desc) x),
      'a_pagar', (select coalesce(jsonb_agg(x order by x.vencimento), '[]') from (select cp.id, cp.descricao, cp.categoria, l.codigo as loja,
                   cp.valor - cp.pago_valor as valor, cp.vencimento from public.contas_pagar cp join public.lojas l on l.id = cp.loja_id
                   where cp.situacao = 'aberta' and (lid is null or cp.loja_id = lid) order by cp.vencimento limit 50) x),
      'comissoes_a_pagar', (select coalesce(sum(cm.valor), 0) from public.comissoes cm join public.colaboradores co on co.id = cm.colaborador_id
                            where cm.situacao = 'a_receber' and (lid is null or co.loja_id = lid))
    ) from (select 1) s);
end
$$;
comment on function public.donos_financeiro(text, text) is 'area=loja; telas=O03; situacao=pronta; retorno=DonosFinanceiro; Receita, descontos, custo real dos produtos, despesas (contas a pagar) por categoria, a pagar e comissões a pagar.';

create or replace function public.donos_pedidos(p_loja text default null, p_situacao text default null, p_busca text default null)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  lid uuid := case when nullif(p_loja, '') is null or upper(p_loja) = 'ALL' then null else interno.loja_por_codigo(p_loja) end;
  b text := interno.normalizar(trim(coalesce(p_busca, '')));
begin
  if not (interno.tem_permissao(u.id, 'loja.painel') or interno.tem_permissao(u.id, 'loja.pedidos')) then
    perform interno.erro('sem_permissao', 'Você não tem permissão para esta função');
  end if;
  return (select coalesce(jsonb_agg(interno.pedido_json(p.id) order by p.criado_em desc), '[]')
          from public.pedidos_site p
          where (lid is null or p.loja_id = lid) and p.loja_id = any (interno.rls_lojas_visiveis())
            and (nullif(p_situacao, '') is null or p.situacao = p_situacao or (p_situacao = 'ativos' and p.situacao not in ('concluido', 'cancelado')))
            and (b = '' or lower(p.codigo) like '%' || b || '%' or interno.normalizar(p.cliente_nome) like '%' || b || '%'));
end
$$;
comment on function public.donos_pedidos(text, text, text) is 'area=loja; telas=O04,H02; situacao=pronta; Pedidos do site (PNZ, LEM ou ALL), filtro por situação (ou ativos) e busca por código ou cliente.';

create or replace function public.donos_pedido(p_pedido_id uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  r jsonb;
begin
  if not (interno.tem_permissao(u.id, 'loja.painel') or interno.tem_permissao(u.id, 'loja.pedidos')) then
    perform interno.erro('sem_permissao', 'Você não tem permissão para esta função');
  end if;
  r := interno.pedido_json(p_pedido_id);
  if r is null then perform interno.erro('pedido_inexistente', 'Pedido não encontrado'); end if;
  perform interno.exigir_loja(u.id, (r ->> 'loja_id')::uuid);
  return r || jsonb_build_object('mensagem_whatsapp', interno.mensagem_pedido(p_pedido_id));
end
$$;
comment on function public.donos_pedido(uuid) is 'area=loja; telas=O05; situacao=pronta; retorno=PedidoSite; Pedido aberto com itens, histórico e a mensagem do WhatsApp.';

create or replace function public.atualizar_pedido(p_pedido_id uuid, p_situacao text default null, p_colaborador_id uuid default null, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  p public.pedidos_site;
begin
  if not (interno.tem_permissao(u.id, 'loja.painel') or interno.tem_permissao(u.id, 'loja.pedidos')) then
    perform interno.erro('sem_permissao', 'Você não tem permissão para esta função');
  end if;
  select * into p from public.pedidos_site where id = p_pedido_id;
  if not found then perform interno.erro('pedido_inexistente', 'Pedido não encontrado'); end if;
  perform interno.exigir_loja(u.id, p.loja_id);
  if p_colaborador_id is not null then
    if not exists (select 1 from public.colaboradores c where c.id = p_colaborador_id and c.loja_id = p.loja_id) then
      perform interno.erro('colaborador_invalido', 'Colaborador de outra loja');
    end if;
    update public.pedidos_site set colaborador_id = p_colaborador_id where id = p.id;
    update public.vendas set colaborador_id = p_colaborador_id where id = p.venda_id;
  end if;
  if p_situacao is not null then
    perform interno.mudar_situacao_pedido(p.id, p_situacao, u.id, null, p_motivo);
  end if;
end
$$;
comment on function public.atualizar_pedido(uuid, text, uuid, text) is 'area=loja; telas=O05,O04; situacao=pronta; Gestão/donos: muda a situação (mesmas regras do colaborador; concluir baixa a Frente) e/ou o responsável.';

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
      'vendido', (select coalesce(sum(p.total), 0) from public.pedidos_site p where p.colaborador_id = c.id and p.situacao = 'concluido'
                  and interno.data_local(p.concluido_em) between d1 and d2),
      'pedidos', (select count(*) from public.pedidos_site p where p.colaborador_id = c.id and interno.data_local(p.criado_em) between d1 and d2),
      'comissao_a_pagar', (select coalesce(sum(cm.valor), 0) from public.comissoes cm where cm.colaborador_id = c.id and cm.situacao = 'a_receber'),
      'tarefas', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'texto', t.texto, 'feita', t.feita) order by t.feita, t.criado_em), '[]')
                  from public.tarefas t where t.colaborador_id = c.id)) order by l.codigo, c.nome), '[]')
    from public.colaboradores c join public.lojas l on l.id = c.loja_id join public.loja_config lc on lc.loja_id = c.loja_id
    where c.loja_id = any (interno.rls_lojas_visiveis()));
end
$$;
comment on function public.donos_equipe(text) is 'area=loja; telas=O06; situacao=pronta; Colaboradores com loja, meta, comissão, vendido e pedidos no período, comissão a pagar e tarefas.';

create or replace function public.salvar_colaborador(p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v_loja uuid;
  v_nome text := trim(coalesce(p_dados ->> 'nome', ''));
  v_slug text := lower(trim(coalesce(p_dados ->> 'slug', '')));
  v_pin text := p_dados ->> 'pin';
  rid uuid;
begin
  perform interno.exigir_permissao(u.id, 'loja.equipe');
  v_loja := coalesce((select id from public.lojas where codigo = upper(p_dados ->> 'loja')), (p_dados ->> 'loja_id')::uuid,
                     (select loja_id from public.colaboradores where id = p_id));
  perform interno.exigir_loja(u.id, v_loja);
  if v_nome = '' then perform interno.erro('nome_obrigatorio', 'Informe o nome'); end if;
  if v_slug = '' then v_slug := regexp_replace(interno.normalizar(v_nome), '[^a-z0-9]+', '-', 'g'); end if;
  if v_slug !~ '^[a-z0-9-]{2,30}$' then perform interno.erro('slug_invalido', 'Link com 2 a 30 letras, números ou traço'); end if;
  if exists (select 1 from public.colaboradores c where c.loja_id = v_loja and c.slug = v_slug and c.id is distinct from p_id) then
    perform interno.erro('slug_repetido', 'Já existe colaborador com esse link nesta loja');
  end if;
  if v_pin is not null and v_pin !~ '^\d{4,6}$' then perform interno.erro('pin_invalido', 'PIN com 4 a 6 números'); end if;
  if p_id is null then
    if v_pin is null then perform interno.erro('pin_obrigatorio', 'Informe o PIN'); end if;
    insert into public.colaboradores (loja_id, usuario_id, nome, slug, pin_hash, meta_mensal, comissao_pct, cor, ativo)
    values (v_loja, (p_dados ->> 'usuario_id')::uuid, v_nome, v_slug, extensions.crypt(v_pin, extensions.gen_salt('bf')),
            coalesce((p_dados ->> 'meta_mensal')::numeric, 2500), (p_dados ->> 'comissao_pct')::numeric, p_dados ->> 'cor', coalesce((p_dados ->> 'ativo')::boolean, true))
    returning id into rid;
  else
    update public.colaboradores set loja_id = v_loja, usuario_id = case when p_dados ? 'usuario_id' then (p_dados ->> 'usuario_id')::uuid else usuario_id end,
      nome = v_nome, slug = v_slug, pin_hash = case when v_pin is not null then extensions.crypt(v_pin, extensions.gen_salt('bf')) else pin_hash end,
      meta_mensal = coalesce((p_dados ->> 'meta_mensal')::numeric, meta_mensal),
      comissao_pct = case when p_dados ? 'comissao_pct' then (p_dados ->> 'comissao_pct')::numeric else comissao_pct end,
      cor = coalesce(p_dados ->> 'cor', cor), ativo = coalesce((p_dados ->> 'ativo')::boolean, ativo)
    where id = p_id returning id into rid;
    if rid is null then perform interno.erro('colaborador_inexistente', 'Colaborador não encontrado'); end if;
  end if;
  return rid;
end
$$;
comment on function public.salvar_colaborador(uuid, jsonb) is 'area=loja; telas=O06,O08; situacao=pronta; Nome, loja (PNZ/LEM), link (slug), PIN 4-6 números (guardado com bcrypt), meta, comissão própria, cor, ativo, usuário do PDV.';

create or replace function public.pagar_comissoes(p_colaborador_id uuid)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  total numeric;
begin
  perform interno.exigir_permissao(u.id, 'loja.equipe');
  perform interno.exigir_loja(u.id, (select loja_id from public.colaboradores where id = p_colaborador_id));
  select coalesce(sum(valor), 0) into total from public.comissoes where colaborador_id = p_colaborador_id and situacao = 'a_receber';
  update public.comissoes set situacao = 'paga', pago_em = public.agora(), pago_por = u.id where colaborador_id = p_colaborador_id and situacao = 'a_receber';
  return total;
end
$$;
comment on function public.pagar_comissoes(uuid) is 'area=loja; telas=O06,O03; situacao=pronta; Marca como pagas as comissões a receber do colaborador e devolve o total.';

create or replace function public.donos_agenda(p_de date, p_ate date, p_loja text default null)
returns table (id uuid, loja text, titulo text, tipo text, data date, hora time, responsavel text)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  lid uuid := case when nullif(p_loja, '') is null or upper(p_loja) = 'ALL' then null else interno.loja_por_codigo(p_loja) end;
begin
  perform interno.exigir_permissao(u.id, 'loja.painel');
  return query select e.id, coalesce(l.codigo, 'ALL'), e.titulo, e.tipo, e.data, e.hora, e.responsavel
  from public.agenda_eventos e left join public.lojas l on l.id = e.loja_id
  where e.data between p_de and p_ate and (lid is null or e.loja_id is null or e.loja_id = lid)
  order by e.data, e.hora nulls first;
end
$$;
comment on function public.donos_agenda(date, date, text) is 'area=loja; telas=O07,O02; situacao=pronta; Compromissos do período (tipos: captacao, reuniao, fornecedor, pagamento, campanha, folga).';

create or replace function public.salvar_evento_agenda(p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  rid uuid;
  lid uuid := case when nullif(p_dados ->> 'loja', '') is null or upper(p_dados ->> 'loja') = 'ALL' then null else interno.loja_por_codigo(p_dados ->> 'loja') end;
begin
  perform interno.exigir_permissao(u.id, 'loja.painel');
  if nullif(trim(coalesce(p_dados ->> 'titulo', '')), '') is null then perform interno.erro('titulo_obrigatorio', 'Informe o título'); end if;
  if (p_dados ->> 'data') is null then perform interno.erro('data_obrigatoria', 'Informe a data'); end if;
  if p_id is null then
    insert into public.agenda_eventos (loja_id, titulo, tipo, data, hora, responsavel, criado_por)
    values (lid, trim(p_dados ->> 'titulo'), coalesce(p_dados ->> 'tipo', 'reuniao'), (p_dados ->> 'data')::date, nullif(p_dados ->> 'hora', '')::time,
            nullif(trim(coalesce(p_dados ->> 'responsavel', '')), ''), u.id) returning id into rid;
  else
    update public.agenda_eventos set loja_id = lid, titulo = trim(p_dados ->> 'titulo'), tipo = coalesce(p_dados ->> 'tipo', tipo), data = (p_dados ->> 'data')::date,
      hora = nullif(p_dados ->> 'hora', '')::time, responsavel = nullif(trim(coalesce(p_dados ->> 'responsavel', '')), '')
    where id = p_id returning id into rid;
  end if;
  return rid;
end
$$;
comment on function public.salvar_evento_agenda(uuid, jsonb) is 'area=loja; telas=O07; situacao=pronta; Novo compromisso ou edição: titulo, tipo, data, hora, loja (PNZ, LEM, ALL), responsável.';

create or replace function public.excluir_evento_agenda(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_permissao(u.id, 'loja.painel');
  delete from public.agenda_eventos where id = p_id;
end
$$;
comment on function public.excluir_evento_agenda(uuid) is 'area=loja; telas=O07; situacao=pronta; Exclui o compromisso.';

create or replace function public.salvar_tarefa(p_id uuid, p_colaborador_id uuid, p_texto text, p_excluir boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  rid uuid;
begin
  perform interno.exigir_permissao(u.id, 'loja.equipe');
  if coalesce(p_excluir, false) then delete from public.tarefas where id = p_id; return p_id; end if;
  if nullif(trim(coalesce(p_texto, '')), '') is null then perform interno.erro('texto_obrigatorio', 'Descreva a tarefa'); end if;
  if p_id is null then
    insert into public.tarefas (colaborador_id, texto, criado_por) values (p_colaborador_id, trim(p_texto), u.id) returning id into rid;
  else
    update public.tarefas set texto = trim(p_texto) where id = p_id returning id into rid;
  end if;
  return rid;
end
$$;
comment on function public.salvar_tarefa(uuid, uuid, text, boolean) is 'area=loja; telas=O06; situacao=pronta; Nova tarefa para o colaborador, edição ou exclusão.';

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
      horarios = coalesce(p_dados -> 'horarios', horarios), eta = case when p_dados ? 'eta' then p_dados ->> 'eta' else eta end
    where loja_id = lid;
  exception when check_violation then
    perform interno.erro('valor_fora_do_limite', 'Valor fora do limite (comissão até 50%, Pix até 30%)');
  end;
end
$$;
comment on function public.salvar_ajustes_loja(text, jsonb) is 'area=loja; telas=O08; situacao=pronta; Comissão %, margem estimada, desconto Pix, 3 por 2, horários e prazo de entrega da loja.';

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
  if p_id is null then
    insert into public.bairros_entrega (loja_id, nome, taxa, ativo) values (lid, trim(p_nome), round(p_taxa, 2), coalesce(p_ativo, true)) returning id into rid;
  else
    update public.bairros_entrega set nome = trim(p_nome), taxa = round(p_taxa, 2), ativo = coalesce(p_ativo, true) where id = p_id and loja_id = lid returning id into rid;
  end if;
  return rid;
end
$$;
comment on function public.salvar_bairro_entrega(uuid, text, text, numeric, boolean) is 'area=loja; telas=O08; situacao=pronta; Bairro atendido e taxa de entrega.';

-- RLS ---------------------------------------------------------------------------
alter table public.loja_config enable row level security;
alter table public.bairros_entrega enable row level security;
alter table public.colaboradores enable row level security;
alter table public.colaborador_sessoes enable row level security;    -- sem política
alter table public.colaborador_tentativas enable row level security; -- sem política
alter table public.pedidos_site enable row level security;
alter table public.pedido_eventos enable row level security;
alter table public.comissoes enable row level security;
alter table public.agenda_eventos enable row level security;
alter table public.tarefas enable row level security;
create policy loja_config_ler on public.loja_config for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy bairros_entrega_ler on public.bairros_entrega for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy colaboradores_ler on public.colaboradores for select to authenticated
  using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]) and ((select interno.rls_tem_permissao('loja.equipe')) or (select interno.rls_tem_permissao('loja.pedidos'))));
create policy pedidos_site_ler on public.pedidos_site for select to authenticated
  using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]) and ((select interno.rls_tem_permissao('loja.pedidos')) or (select interno.rls_tem_permissao('loja.painel'))));
create policy pedido_eventos_ler on public.pedido_eventos for select to authenticated
  using (exists (select 1 from public.pedidos_site p where p.id = pedido_id and p.loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]))
         and ((select interno.rls_tem_permissao('loja.pedidos')) or (select interno.rls_tem_permissao('loja.painel'))));
create policy comissoes_ler on public.comissoes for select to authenticated using ((select interno.rls_tem_permissao('loja.equipe')));
create policy agenda_eventos_ler on public.agenda_eventos for select to authenticated using ((select interno.rls_tem_permissao('loja.painel')));
create policy tarefas_ler on public.tarefas for select to authenticated using ((select interno.rls_tem_permissao('loja.equipe')));

insert into interno.tabelas_privadas values ('colaborador_sessoes'), ('colaborador_tentativas') on conflict do nothing;
select interno.marcar_tabela_teste(t) from unnest(array['public.bairros_entrega', 'public.colaboradores', 'public.colaborador_sessoes',
  'public.colaborador_tentativas', 'public.pedidos_site', 'public.pedido_eventos', 'public.comissoes', 'public.agenda_eventos', 'public.tarefas']::regclass[]) t;

insert into interno.rpc_acesso (nome, nivel) values
  ('loja_lojas', 'publico'), ('loja_categorias', 'publico'), ('loja_catalogo', 'publico'), ('loja_bairros', 'publico'),
  ('loja_colaborador_link', 'publico'), ('loja_criar_pedido', 'publico'),
  ('colaborador_entrar', 'publico'), ('colaborador_sair', 'publico'), ('colaborador_inicio', 'publico'), ('colaborador_pedidos', 'publico'),
  ('colaborador_assumir_pedido', 'publico'), ('colaborador_avancar_pedido', 'publico'), ('colaborador_estoque', 'publico'),
  ('colaborador_comissoes', 'publico'), ('colaborador_tarefa', 'publico'), ('colaborador_venda_balcao', 'publico')
on conflict (nome) do update set nivel = excluded.nivel;

do $$ begin perform interno.aplicar_grants(); end $$;
