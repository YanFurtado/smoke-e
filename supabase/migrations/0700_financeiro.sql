-- 0700 · Financeiro: contas (Caixa da loja, PIX, banco), formas de pagamento, caixa geral (lançamentos) e contas a pagar.

create table public.contas (
  id        uuid primary key default gen_random_uuid(),
  loja_id   uuid not null references public.lojas(id),
  nome      text not null,
  tipo      text not null check (tipo in ('caixa', 'pix', 'banco')),
  ativa     boolean not null default true,
  criado_em timestamptz not null default public.agora(),
  unique (loja_id, nome)
);

create table public.formas_pagamento (
  id               uuid primary key default gen_random_uuid(),
  loja_id          uuid not null references public.lojas(id),
  tipo             text not null check (tipo in ('credito', 'debito', 'pix', 'dinheiro', 'vale', 'outro', 'prazo', 'credito_cliente')),
  nome             text not null,               -- nome no caixa
  maquininha       text,
  conta_id         uuid references public.contas(id),
  taxa_pct         numeric(5,2) not null default 0 check (taxa_pct between 0 and 30),
  recebe_em_dias   smallint not null default 0 check (recebe_em_dias between 0 and 365),
  aceita_troco     boolean not null default false,
  permite_parcelar boolean not null default false,
  max_parcelas     smallint not null default 1 check (max_parcelas between 1 and 24),
  ativa            boolean not null default true,   -- "mostrar no caixa"
  fixa             boolean not null default false,  -- PRAZO e Crédito do cliente
  ordem            smallint not null default 100,
  criado_em        timestamptz not null default public.agora()
);
create unique index formas_nome_conta_unico on public.formas_pagamento (loja_id, lower(nome), coalesce(conta_id, '00000000-0000-0000-0000-000000000000'::uuid));
create unique index formas_fixas_unicas on public.formas_pagamento (loja_id, tipo) where tipo in ('prazo', 'credito_cliente');

-- Caixa geral e fluxo de caixa.
create table public.lancamentos (
  id            uuid primary key default gen_random_uuid(),
  loja_id       uuid not null references public.lojas(id),
  conta_id      uuid references public.contas(id),
  tipo          text not null check (tipo in ('entrada', 'saida')),
  categoria     text not null,
  descricao     text,
  valor         numeric(12,2) not null check (valor > 0),
  data          date not null,   -- competência (data do servidor)
  origem_tabela text,
  origem_id     uuid,
  caixa_id      uuid references public.caixas(id),
  forma_id      uuid references public.formas_pagamento(id),
  usuario_id    uuid references public.usuarios(id),
  criado_em     timestamptz not null default public.agora()
);
create index lancamentos_loja_data on public.lancamentos (loja_id, data);

create table public.contas_pagar (
  id             uuid primary key default gen_random_uuid(),
  loja_id        uuid not null references public.lojas(id),
  fornecedor_id  uuid references public.fornecedores(id),
  descricao      text not null,
  categoria      text not null default 'Outros',  -- Aluguel, Energia, Internet, Fornecedor, Marketing, Salários, Impostos, Manutenção, Outros
  documento      text,
  valor          numeric(12,2) not null check (valor > 0),
  vencimento     date not null,
  pago_valor     numeric(12,2) not null default 0 check (pago_valor >= 0),
  pago_em        timestamptz,
  pago_conta_id  uuid references public.contas(id),
  situacao       text not null default 'aberta' check (situacao in ('aberta', 'paga', 'cancelada')),
  origem         text not null default 'manual' check (origem in ('manual', 'nota_compra')),
  nota_compra_id uuid references public.notas_compra(id),
  criado_em      timestamptz not null default public.agora(),
  criado_por     uuid references public.usuarios(id),
  cancelado_em   timestamptz
);
create index contas_pagar_loja on public.contas_pagar (loja_id, situacao, vencimento);

alter table public.venda_pagamentos add constraint venda_pagamentos_forma_fk foreign key (forma_id) references public.formas_pagamento(id);
alter table public.movimentos_caixa add constraint movimentos_caixa_forma_fk foreign key (forma_id) references public.formas_pagamento(id);
alter table public.movimentos_caixa add constraint movimentos_caixa_conta_pagar_fk foreign key (conta_pagar_id) references public.contas_pagar(id);
alter table public.divergencias add constraint divergencias_forma_fk foreign key (forma_id) references public.formas_pagamento(id);
alter table public.baixa_pagamentos add constraint baixa_pagamentos_forma_fk foreign key (forma_id) references public.formas_pagamento(id);
alter table public.baixa_pagamentos add constraint baixa_pagamentos_conta_fk foreign key (conta_id) references public.contas(id);
alter table public.credito_movimentos add constraint credito_movimentos_forma_fk foreign key (forma_id) references public.formas_pagamento(id);
alter table public.devolucoes add constraint devolucoes_forma_fk foreign key (forma_id) references public.formas_pagamento(id);

-- Dados base: contas e formas de cada loja (P7: sem boleto nem carnê). Maquininha a definir com o cliente.
insert into public.contas (loja_id, nome, tipo)
select l.id, c.nome, c.tipo from public.lojas l cross join (values ('Caixa da loja', 'caixa'), ('Conta PIX', 'pix'), ('Banco', 'banco')) as c(nome, tipo);

insert into public.formas_pagamento (loja_id, tipo, nome, maquininha, conta_id, taxa_pct, recebe_em_dias, aceita_troco, permite_parcelar, max_parcelas, fixa, ordem)
select l.id, f.tipo, f.nome, f.maquininha,
       (select id from public.contas c where c.loja_id = l.id and c.tipo = f.conta),
       f.taxa, f.recebe, f.troco, f.parcela, f.maxp, f.fixa, f.ordem
from public.lojas l cross join (values
  ('dinheiro',        'Dinheiro',           null::text,      'caixa', 0.00, 0,  true,  false, 1, false, 1),
  ('pix',             'PIX',                null,            'pix',   0.00, 0,  false, false, 1, false, 2),
  ('debito',          'Débito',             'A definir',     'banco', 0.00, 1,  false, false, 1, false, 3),
  ('credito',         'Crédito',            'A definir',     'banco', 0.00, 30, false, true,  3, false, 4),
  ('prazo',           'PRAZO',              null,            null,    0.00, 0,  false, false, 3, true,  8),
  ('credito_cliente', 'Crédito do cliente', null,            null,    0.00, 0,  false, false, 1, true,  9)
) as f(tipo, nome, maquininha, conta, taxa, recebe, troco, parcela, maxp, fixa, ordem);

-- RPCs ------------------------------------------------------------------------

-- F3: formas que aparecem no caixa. PRAZO só com venda a prazo ligada; Crédito do cliente só quando o cliente tem saldo.
create or replace function public.formas_pagamento_caixa(p_loja_id uuid, p_cliente_id uuid default null)
returns table (id uuid, tipo text, nome text, aceita_troco boolean, permite_parcelar boolean, max_parcelas smallint, saldo_cliente numeric, ordem smallint)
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
         case when f.tipo = 'credito_cliente' then saldo end, f.ordem
  from public.formas_pagamento f
  where f.loja_id = p_loja_id and f.ativa
    and (f.tipo <> 'prazo' or coalesce(prazo_ligado, false))
    and (f.tipo <> 'credito_cliente' or coalesce(saldo, 0) > 0)
  order by f.ordem, f.nome;
end
$$;
comment on function public.formas_pagamento_caixa(uuid, uuid) is 'area=financeiro; telas=D07,D08,D20,D21,H15,N01; situacao=pronta; Formas ativas da loja; PRAZO só com venda a prazo ligada; Crédito do cliente só com saldo (mostra o saldo).';

-- H17: nova forma ou edição.
create or replace function public.salvar_forma_pagamento(p_id uuid, p_loja_id uuid, p_dados jsonb, p_token uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  f public.formas_pagamento;
  rid uuid;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.autorizacao('config.formas_pagamento', p_token, 'formas_pagamento', p_id, p_dados, p_loja_id);
  if p_id is not null then
    select * into f from public.formas_pagamento where id = p_id and loja_id = p_loja_id for update;
    if not found then perform interno.erro('forma_inexistente', 'Forma de pagamento não encontrada'); end if;
  else
    f.tipo := 'outro'; f.taxa_pct := 0; f.recebe_em_dias := 0; f.aceita_troco := false; f.permite_parcelar := false; f.max_parcelas := 1;
    f.ativa := true; f.fixa := false; f.ordem := 50;
  end if;
  if f.fixa then
    -- PRAZO e Crédito do cliente: só liga e desliga
    update public.formas_pagamento set ativa = coalesce((p_dados ->> 'ativa')::boolean, ativa) where id = p_id;
    return p_id;
  end if;
  f := jsonb_populate_record(f, p_dados - array['id', 'loja_id', 'fixa', 'criado_em']);
  f.nome := trim(coalesce(f.nome, ''));
  if f.tipo not in ('credito', 'debito', 'pix', 'dinheiro', 'vale', 'outro') then
    perform interno.erro('tipo_invalido', 'Tipo: Crédito, Débito, PIX, Dinheiro, Vale ou Outro (boleto e carnê não existem)');
  end if;
  if f.nome = '' then perform interno.erro('nome_obrigatorio', 'Informe o nome no caixa'); end if;
  if f.tipo in ('credito', 'debito', 'pix') and f.conta_id is null and nullif(trim(coalesce(f.maquininha, '')), '') is null then
    perform interno.erro('conta_obrigatoria', 'Crédito, Débito e PIX pedem a maquininha ou a conta');
  end if;
  if f.taxa_pct is null or f.taxa_pct < 0 or f.taxa_pct > 30 then perform interno.erro('taxa_invalida', 'Taxa entre 0 e 30%'); end if;
  if exists (select 1 from public.formas_pagamento x where x.loja_id = p_loja_id and lower(x.nome) = lower(f.nome)
             and coalesce(x.conta_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(f.conta_id, '00000000-0000-0000-0000-000000000000'::uuid)
             and x.id is distinct from p_id) then
    perform interno.erro('forma_repetida', 'Já existe forma com esse nome e conta');
  end if;
  if p_id is null then
    insert into public.formas_pagamento (loja_id, tipo, nome, maquininha, conta_id, taxa_pct, recebe_em_dias, aceita_troco, permite_parcelar, max_parcelas, ativa, ordem)
    values (p_loja_id, f.tipo, f.nome, f.maquininha, f.conta_id, f.taxa_pct, f.recebe_em_dias, f.aceita_troco, f.permite_parcelar,
            case when f.permite_parcelar then greatest(f.max_parcelas, 1) else 1 end, f.ativa, f.ordem)
    returning id into rid;
  else
    update public.formas_pagamento set tipo = f.tipo, nome = f.nome, maquininha = f.maquininha, conta_id = f.conta_id, taxa_pct = f.taxa_pct,
      recebe_em_dias = f.recebe_em_dias, aceita_troco = f.aceita_troco, permite_parcelar = f.permite_parcelar,
      max_parcelas = case when f.permite_parcelar then greatest(f.max_parcelas, 1) else 1 end, ativa = f.ativa, ordem = f.ordem
    where id = p_id returning id into rid;
  end if;
  return rid;
end
$$;
comment on function public.salvar_forma_pagamento(uuid, uuid, jsonb, uuid) is 'area=financeiro; telas=H17; situacao=pronta; Tipo (credito, debito, pix, dinheiro, vale, outro), nome no caixa, maquininha ou conta (obrigatória em crédito/débito/PIX), taxa 0-30%, recebe em, troco, parcelamento, ativa. Nome + conta sem repetir. PRAZO e Crédito do cliente só ligam/desligam.';

-- Contas a pagar (Financeiro e D20b).
create or replace function public.contas_pagar_lista(p_loja_id uuid, p_situacao text default 'aberta', p_de date default null, p_ate date default null)
returns table (id uuid, fornecedor text, descricao text, categoria text, documento text, valor numeric, pago_valor numeric, falta numeric, vencimento date, situacao text, vencida boolean)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  if not (interno.tem_permissao(u.id, 'financeiro.pagar') or interno.tem_permissao(u.id, 'caixa.sangria') or interno.tem_permissao(u.id, 'loja.painel')) then
    perform interno.erro('sem_permissao', 'Você não tem permissão para esta função');
  end if;
  return query
  select cp.id, fo.razao_social, cp.descricao, cp.categoria, cp.documento, cp.valor, cp.pago_valor, cp.valor - cp.pago_valor, cp.vencimento, cp.situacao,
         cp.situacao = 'aberta' and cp.vencimento < public.hoje()
  from public.contas_pagar cp left join public.fornecedores fo on fo.id = cp.fornecedor_id
  where cp.loja_id = p_loja_id and (p_situacao is null or p_situacao = 'todas' or cp.situacao = p_situacao)
    and (p_de is null or cp.vencimento >= p_de) and (p_ate is null or cp.vencimento <= p_ate)
  order by cp.vencimento, cp.descricao;
end
$$;
comment on function public.contas_pagar_lista(uuid, text, date, date) is 'area=financeiro; telas=D20b,O03,H23; situacao=pronta; Contas a pagar (fornecedor, nota, vencimento, valor, quanto falta). Situação: aberta, paga, cancelada, todas.';

create or replace function public.salvar_conta_pagar(p_id uuid, p_loja_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  rid uuid;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  if not (interno.tem_permissao(u.id, 'financeiro.pagar') or interno.tem_permissao(u.id, 'loja.painel')) then
    perform interno.erro('sem_permissao', 'Você não tem permissão para esta função');
  end if;
  if nullif(trim(coalesce(p_dados ->> 'descricao', '')), '') is null then perform interno.erro('descricao_obrigatoria', 'Informe a descrição'); end if;
  if coalesce((p_dados ->> 'valor')::numeric, 0) <= 0 then perform interno.erro('valor_invalido', 'Informe um valor maior que zero'); end if;
  if (p_dados ->> 'vencimento') is null then perform interno.erro('vencimento_obrigatorio', 'Informe o vencimento'); end if;
  if p_id is null then
    insert into public.contas_pagar (loja_id, fornecedor_id, descricao, categoria, documento, valor, vencimento, criado_por)
    values (p_loja_id, (p_dados ->> 'fornecedor_id')::uuid, trim(p_dados ->> 'descricao'), coalesce(nullif(p_dados ->> 'categoria', ''), 'Outros'),
            p_dados ->> 'documento', round((p_dados ->> 'valor')::numeric, 2), (p_dados ->> 'vencimento')::date, u.id)
    returning id into rid;
  else
    update public.contas_pagar set fornecedor_id = (p_dados ->> 'fornecedor_id')::uuid, descricao = trim(p_dados ->> 'descricao'),
      categoria = coalesce(nullif(p_dados ->> 'categoria', ''), categoria), documento = p_dados ->> 'documento',
      valor = round((p_dados ->> 'valor')::numeric, 2), vencimento = (p_dados ->> 'vencimento')::date
    where id = p_id and loja_id = p_loja_id and situacao = 'aberta' returning id into rid;
    if rid is null then perform interno.erro('conta_invalida', 'Conta não encontrada ou já paga'); end if;
  end if;
  return rid;
end
$$;
comment on function public.salvar_conta_pagar(uuid, uuid, jsonb) is 'area=financeiro; telas=O03,H23; situacao=pronta; Nova conta a pagar ou edição (descrição, categoria, fornecedor, documento, valor, vencimento).';

create or replace function public.pagar_conta(p_conta_pagar_id uuid, p_conta_id uuid, p_valor numeric default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  cp public.contas_pagar;
  v numeric;
begin
  select * into cp from public.contas_pagar where id = p_conta_pagar_id for update;
  if not found or cp.situacao <> 'aberta' then perform interno.erro('conta_invalida', 'Conta não encontrada ou já paga'); end if;
  perform interno.exigir_loja(u.id, cp.loja_id);
  if not (interno.tem_permissao(u.id, 'financeiro.pagar') or interno.tem_permissao(u.id, 'loja.painel')) then
    perform interno.erro('sem_permissao', 'Você não tem permissão para esta função');
  end if;
  v := round(coalesce(p_valor, cp.valor - cp.pago_valor), 2);
  if v <= 0 or v > cp.valor - cp.pago_valor then perform interno.erro('valor_invalido', 'Valor maior que o que falta pagar'); end if;
  update public.contas_pagar set pago_valor = pago_valor + v, pago_conta_id = p_conta_id,
    situacao = case when pago_valor + v >= valor then 'paga' else 'aberta' end,
    pago_em = case when pago_valor + v >= valor then public.agora() else pago_em end
  where id = cp.id;
  insert into public.lancamentos (loja_id, conta_id, tipo, categoria, descricao, valor, data, origem_tabela, origem_id, usuario_id)
  values (cp.loja_id, p_conta_id, 'saida', cp.categoria, cp.descricao, v, public.hoje(), 'contas_pagar', cp.id, u.id);
end
$$;
comment on function public.pagar_conta(uuid, uuid, numeric) is 'area=financeiro; telas=O03,H23; situacao=pronta; Paga (ou paga parte de) uma conta a pagar, saindo da conta escolhida, na data de hoje.';

create or replace function public.caixa_geral(p_loja_id uuid, p_de date, p_ate date)
returns table (id uuid, data date, conta text, tipo text, categoria text, descricao text, valor numeric, caixa_id uuid, usuario text)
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
  select l.id, l.data, c.nome, l.tipo, l.categoria, l.descricao, l.valor, l.caixa_id, us.nome
  from public.lancamentos l left join public.contas c on c.id = l.conta_id left join public.usuarios us on us.id = l.usuario_id
  where l.loja_id = p_loja_id and l.data between p_de and p_ate
  order by l.data, l.criado_em;
end
$$;
comment on function public.caixa_geral(uuid, date, date) is 'area=financeiro; telas=H23; situacao=pronta; Lançamentos do caixa geral e fluxo no período (fechamentos por forma, sangrias, suprimentos, baixas, contas pagas).';

-- RLS ---------------------------------------------------------------------------
alter table public.contas enable row level security;
alter table public.formas_pagamento enable row level security;
alter table public.lancamentos enable row level security;
alter table public.contas_pagar enable row level security;
create policy contas_ler on public.contas for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy formas_pagamento_ler on public.formas_pagamento for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy lancamentos_ler on public.lancamentos for select to authenticated
  using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]) and (select interno.rls_tem_permissao('financeiro.caixa_geral')));
create policy contas_pagar_ler on public.contas_pagar for select to authenticated
  using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[])
         and ((select interno.rls_tem_permissao('financeiro.pagar')) or (select interno.rls_tem_permissao('caixa.sangria')) or (select interno.rls_tem_permissao('loja.painel'))));

select interno.marcar_tabela_teste(t) from unnest(array['public.lancamentos', 'public.contas_pagar']::regclass[]) t;

do $$ begin perform interno.aplicar_grants(); end $$;
