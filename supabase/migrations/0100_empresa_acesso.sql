-- 0100 · Empresa e acesso: lojas, terminais, configurações, perfis, permissões, usuários,
-- autorizações por senha (token de uso único de 2 minutos), log de acessos e numeração por loja.
-- Cartões BD-01 e BD-02.

-- Empresa -------------------------------------------------------------------
create table public.lojas (
  id             uuid primary key default gen_random_uuid(),
  codigo         text not null unique check (codigo ~ '^[A-Z]{3}$'),
  nome           text not null,                 -- nome curto na tela: "Smoke House PNZ"
  nome_fantasia  text not null,                 -- sai no cupom e nos relatórios
  razao_social   text,
  cnpj           text check (cnpj is null or cnpj ~ '^\d{14}$'),
  ie             text,
  regime         text not null default 'simples_nacional' check (regime in ('simples_nacional', 'simples_excesso', 'normal')),
  uf             char(2) not null,
  cidade         text not null,
  codigo_ibge    char(7) not null check (codigo_ibge ~ '^\d{7}$'),
  endereco       text,
  numero         text,
  bairro         text,
  cep            text,
  telefone       text,
  whatsapp       text,
  tabela_ibpt    text,
  provisorio     boolean not null default true,  -- dados fiscais ainda não confirmados pelo cliente (P3)
  ativa          boolean not null default true,
  criado_em      timestamptz not null default public.agora(),
  atualizado_em  timestamptz not null default public.agora()
);
comment on column public.lojas.provisorio is 'true enquanto razão social, CNPJ e IE não vierem do cliente (pendência P3).';

create table public.terminais (
  id              uuid primary key default gen_random_uuid(),
  loja_id         uuid not null references public.lojas(id),
  numero          smallint not null check (numero between 1 and 99),
  nome            text generated always as ('Terminal ' || lpad(numero::text, 2, '0')) stored,
  usuario_fixo_id uuid,  -- FK abaixo, depois de usuarios
  serie_nfce      smallint not null check (serie_nfce between 1 and 999),  -- P8: série 1 = Terminal 01, 2 = Terminal 02
  ativo           boolean not null default true,
  criado_em       timestamptz not null default public.agora(),
  unique (loja_id, numero),
  unique (loja_id, serie_nfce)
);

-- Regras por loja (HOST › Configurações). Valores padrão da especificação.
create table public.configuracoes (
  loja_id                      uuid primary key references public.lojas(id),
  -- Regras do caixa
  fechamento_cego              boolean not null default false,
  fundo_troco_sugerido         numeric(12,2) not null default 100.00 check (fundo_troco_sugerido >= 0),
  desconto_max_sem_senha       numeric(5,2) not null default 5.00 check (desconto_max_sem_senha between 0 and 100),
  cancelar_item_pede_senha     boolean not null default false,
  cancelar_cupom_pede_senha    boolean not null default false,
  importar_dav_ao_finalizar    boolean not null default false,  -- P1
  preco_atacado_ativo          boolean not null default false,
  pesquisa_parte_nome          boolean not null default false,
  -- Venda a prazo
  venda_prazo_ligada           boolean not null default true,
  prazo_vencimento_dias        smallint not null default 30 check (prazo_vencimento_dias between 1 and 120),
  prazo_max_parcelas           smallint not null default 3 check (prazo_max_parcelas between 1 and 3),
  multa_pct                    numeric(5,2) not null default 2.00 check (multa_pct between 0 and 2),
  juros_mes_pct                numeric(5,2) not null default 1.00 check (juros_mes_pct between 0 and 10),
  -- Troca e devolução
  troca_prazo_dias             smallint not null default 7 check (troca_prazo_dias between 0 and 365),
  troca_pede_senha             boolean not null default false,
  devolucao_pede_senha         boolean not null default false,
  troca_volta_estoque          boolean not null default true,
  devolucao_forma_reembolso    text not null default 'escolher' check (devolucao_forma_reembolso in ('escolher', 'dinheiro', 'credito_cliente', 'forma_original')),
  sobra_troca_vira_credito     boolean not null default true,
  troca_exige_ticket           boolean not null default false,
  -- Equipamentos (por loja; o terminal pode sobrescrever no app instalado)
  impressora_cupom             text,
  impressora_danfe             text,
  gaveta                       text,
  atualizado_em                timestamptz not null default public.agora(),
  atualizado_por               uuid
);

-- Regras gerais (uma linha só): etiquetas de cliente.
create table public.config_geral (
  id                    boolean primary key default true check (id),
  etiqueta_vip_valor    numeric(12,2) not null default 1000.00 check (etiqueta_vip_valor > 0),
  etiqueta_vip_dias     smallint not null default 30 check (etiqueta_vip_dias > 0),
  etiqueta_recorrente_semanas smallint not null default 4 check (etiqueta_recorrente_semanas between 1 and 12),
  etiqueta_sumido_dias  smallint not null default 30 check (etiqueta_sumido_dias > 0),
  etiqueta_inativo_dias smallint not null default 60 check (etiqueta_inativo_dias > 0),
  etiqueta_aniversario_dias smallint not null default 7 check (etiqueta_aniversario_dias between 0 and 31),
  atualizado_em         timestamptz not null default public.agora(),
  atualizado_por        uuid,
  check (etiqueta_inativo_dias > etiqueta_sumido_dias)  -- "Inativo precisa ter mais dias que Sumido"
);

-- Numeração por loja: contador com trava de linha (sem buraco em rollback e sem repetir).
-- dav: série 0, uma sequência por loja (P8). nfce: uma série por terminal.
create table public.numeracoes (
  loja_id uuid not null references public.lojas(id),
  tipo    text not null check (tipo in ('dav', 'nfce', 'pedido_site', 'recibo', 'transferencia', 'troca', 'devolucao')),
  serie   smallint not null default 0,
  ultimo  bigint not null default 0 check (ultimo >= 0),
  primary key (loja_id, tipo, serie)
);

create or replace function interno.proximo_numero(p_loja uuid, p_tipo text, p_serie smallint default 0)
returns bigint
language sql
security definer
set search_path = ''
as $$
  insert into public.numeracoes as n (loja_id, tipo, serie, ultimo)
  values (p_loja, p_tipo, coalesce(p_serie, 0), 1)
  on conflict (loja_id, tipo, serie) do update set ultimo = n.ultimo + 1
  returning ultimo
$$;

-- Acesso --------------------------------------------------------------------
create table public.perfis (
  id               uuid primary key default gen_random_uuid(),
  codigo           text not null unique check (codigo ~ '^[a-z_]+$'),
  nome             text not null unique,
  eh_administrador boolean not null default false,  -- "senha do administrador"
  autoriza_caixa   boolean not null default false,  -- "senha do supervisor": Administrador, Gerente, Supervisor de caixa
  limite_desconto  numeric(5,2) not null default 5.00 check (limite_desconto between 0 and 100),
  ordem            smallint not null default 0,
  criado_em        timestamptz not null default public.agora()
);

-- Catálogo de permissões. tipo_senha diz quem pode autorizar quando falta a permissão.
create table public.permissoes (
  chave      text primary key check (chave ~ '^[a-z_]+\.[a-z_]+$'),
  area       text not null,
  descricao  text not null,
  tipo_senha text not null default 'supervisor' check (tipo_senha in ('supervisor', 'administrador')),
  ordem      int not null default 0
);

create table public.perfil_permissoes (
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  chave     text not null references public.permissoes(chave) on delete cascade,
  primary key (perfil_id, chave)
);

create table public.usuarios (
  id               uuid primary key default gen_random_uuid(),
  auth_id          uuid unique,  -- auth.users.id (sem FK para não alterar o esquema auth)
  nome             text not null,
  login            text not null check (login ~ '^[a-z0-9._-]{2,40}$'),
  email            text,
  perfil_id        uuid not null references public.perfis(id),
  loja_id          uuid references public.lojas(id),        -- null = as duas lojas
  terminal_fixo_id uuid references public.terminais(id),
  principal        boolean not null default false,          -- administrador principal: tudo liberado sempre
  ativo            boolean not null default true,
  criado_em        timestamptz not null default public.agora(),
  criado_por       uuid,
  atualizado_em    timestamptz not null default public.agora()
);
create unique index usuarios_nome_unico on public.usuarios (lower(nome));
create unique index usuarios_login_unico on public.usuarios (lower(login));
create unique index usuarios_um_principal on public.usuarios (principal) where principal;

alter table public.terminais
  add constraint terminais_usuario_fixo_fk foreign key (usuario_fixo_id) references public.usuarios(id);

create table public.usuario_permissoes (
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  chave      text not null references public.permissoes(chave) on delete cascade,
  permitido  boolean not null,  -- true = libera além do perfil; false = tira do perfil
  primary key (usuario_id, chave)
);

-- Token de autorização: devolvido por autorizar(), vale 2 minutos e uma vez só.
create table public.autorizacao_tokens (
  id             uuid primary key default gen_random_uuid(),
  acao           text not null references public.permissoes(chave),
  solicitante_id uuid not null references public.usuarios(id),
  autorizador_id uuid not null references public.usuarios(id),
  motivo         text,
  criado_em      timestamptz not null default public.agora(),
  expira_em      timestamptz not null,
  usado_em       timestamptz
);

-- Quem fez e quem autorizou, em toda ação sensível.
create table public.autorizacoes (
  id              uuid primary key default gen_random_uuid(),
  acao            text not null references public.permissoes(chave),
  usuario_id      uuid not null references public.usuarios(id),  -- quem fez
  autorizador_id  uuid not null references public.usuarios(id),  -- quem autorizou (o próprio, quando tinha a permissão)
  direto          boolean not null,                              -- true = tinha a permissão, não pediu senha
  token_id        uuid references public.autorizacao_tokens(id),
  loja_id         uuid references public.lojas(id),
  registro_tabela text,
  registro_id     uuid,
  motivo          text,
  detalhes        jsonb,
  criado_em       timestamptz not null default public.agora()
);
create index autorizacoes_registro on public.autorizacoes (registro_tabela, registro_id);
create index autorizacoes_data on public.autorizacoes (criado_em);

-- Log de acessos do HOST.
create table public.acessos (
  id         uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuarios(id),
  acao       text not null default 'tela' check (acao in ('entrar', 'sair', 'tela')),
  tela       text,
  criado_em  timestamptz not null default public.agora()
);
create index acessos_usuario_data on public.acessos (usuario_id, criado_em desc);

create trigger lojas_atualizado before update on public.lojas for each row execute function interno.tocar_atualizado_em();
create trigger usuarios_atualizado before update on public.usuarios for each row execute function interno.tocar_atualizado_em();
create trigger configuracoes_atualizado before update on public.configuracoes for each row execute function interno.tocar_atualizado_em();

-- Administrador principal: não pode ser desativado, mudar de perfil nem deixar de ser principal.
create or replace function interno.proteger_principal()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.principal and (not new.principal or not new.ativo or new.perfil_id <> old.perfil_id) then
    perform interno.erro('principal_protegido', 'O administrador não pode ser desativado nem mudar de perfil');
  end if;
  return new;
end
$$;
create trigger usuarios_proteger_principal before update on public.usuarios for each row execute function interno.proteger_principal();

-- Funções de sessão e permissão ----------------------------------------------
create or replace function interno.rls_usuario_id()
returns uuid
language sql stable
security definer
set search_path = ''
as $$
  select u.id from public.usuarios u where u.auth_id = auth.uid() and u.ativo
$$;

create or replace function interno.rls_eh_usuario()
returns boolean
language sql stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.usuarios u where u.auth_id = auth.uid() and u.ativo)
$$;

create or replace function interno.tem_permissao(p_usuario uuid, p_chave text)
returns boolean
language sql stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.usuarios u
    where u.id = p_usuario and u.ativo
      and (
        u.principal
        or coalesce(
             (select up.permitido from public.usuario_permissoes up where up.usuario_id = u.id and up.chave = p_chave),
             exists (select 1 from public.perfil_permissoes pp where pp.perfil_id = u.perfil_id and pp.chave = p_chave)
           )
      )
  )
$$;

create or replace function interno.rls_tem_permissao(p_chave text)
returns boolean
language sql stable
security definer
set search_path = ''
as $$
  select interno.tem_permissao(interno.rls_usuario_id(), p_chave)
$$;

-- Lojas que o usuário logado pode ver: a dele, ou as duas (loja_id nulo, principal ou lojas.todas).
create or replace function interno.rls_lojas_visiveis()
returns uuid[]
language sql stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(l.id), '{}')
  from public.lojas l
  join public.usuarios u on u.auth_id = auth.uid() and u.ativo
  where u.principal or u.loja_id is null or u.loja_id = l.id or interno.tem_permissao(u.id, 'lojas.todas')
$$;

create or replace function interno.pode_ver_loja(p_usuario uuid, p_loja uuid)
returns boolean
language sql stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.usuarios u
    where u.id = p_usuario and u.ativo
      and (u.principal or u.loja_id is null or u.loja_id = p_loja or interno.tem_permissao(u.id, 'lojas.todas'))
  )
$$;

-- Usuário logado (exige login e usuário ativo).
create or replace function interno.usuario_atual()
returns public.usuarios
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios;
begin
  if auth.uid() is null then
    perform interno.erro('nao_autenticado', 'Entre no sistema para continuar');
  end if;
  select * into u from public.usuarios where auth_id = auth.uid();
  if not found then
    perform interno.erro('sem_cadastro', 'Usuário sem cadastro no sistema');
  end if;
  if not u.ativo then
    perform interno.erro('usuario_inativo', 'Usuário inativo');
  end if;
  return u;
end
$$;

create or replace function interno.exigir_loja(p_usuario uuid, p_loja uuid)
returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if p_loja is null or not interno.pode_ver_loja(p_usuario, p_loja) then
    perform interno.erro('sem_acesso_loja', 'Sem acesso a esta loja');
  end if;
end
$$;

-- Exige a permissão sem pedir senha (telas e cadastros). Para ação que aceita senha de outro, use interno.autorizacao.
create or replace function interno.exigir_permissao(p_usuario uuid, p_chave text)
returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if not interno.tem_permissao(p_usuario, p_chave) then
    perform interno.erro('sem_permissao', 'Você não tem permissão para esta função', p_chave);
  end if;
end
$$;

-- Confere a senha do usuário com a do Auth (bcrypt do GoTrue). A senha do sistema é a mesma do login.
create or replace function interno.senha_confere(p_usuario uuid, p_senha text)
returns boolean
language sql stable
security definer
set search_path = ''
as $$
  select coalesce((
    select au.encrypted_password = extensions.crypt(p_senha, au.encrypted_password)
    from public.usuarios u
    join auth.users au on au.id = u.auth_id
    where u.id = p_usuario
      and p_senha is not null and p_senha <> ''
      and coalesce(au.encrypted_password, '') <> ''
  ), false)
$$;

-- Autorização de ação sensível.
-- * Com token (de autorizar()): confere ação, dono, validade e uso único; grava quem autorizou.
-- * Sem token: passa direto se o usuário tem a permissão (grava ele mesmo como autorizador).
-- * Senão: recusa pedindo a senha (supervisor ou administrador, conforme a permissão).
-- Devolve o id da linha gravada em autorizacoes (o chamador pode completar registro_id depois).
create or replace function interno.autorizacao(
  p_acao text,
  p_token uuid,
  p_registro_tabela text default null,
  p_registro_id uuid default null,
  p_detalhes jsonb default null,
  p_loja uuid default null,
  p_motivo text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  t public.autorizacao_tokens;
  perm public.permissoes;
  id_aut uuid;
begin
  select * into perm from public.permissoes where chave = p_acao;
  if not found then
    perform interno.erro('acao_invalida', 'Ação de autorização desconhecida', p_acao);
  end if;

  if p_token is not null then
    select * into t from public.autorizacao_tokens where id = p_token for update;
    if not found or t.acao <> p_acao or t.solicitante_id <> u.id then
      perform interno.erro('token_invalido', 'Autorização inválida. Peça a senha de novo');
    end if;
    if t.usado_em is not null then
      perform interno.erro('token_usado', 'Esta autorização já foi usada. Peça a senha de novo');
    end if;
    if t.expira_em < public.agora() then
      perform interno.erro('token_expirado', 'A autorização expirou. Peça a senha de novo');
    end if;
    update public.autorizacao_tokens set usado_em = public.agora() where id = t.id;
    insert into public.autorizacoes (acao, usuario_id, autorizador_id, direto, token_id, loja_id, registro_tabela, registro_id, motivo, detalhes)
    values (p_acao, u.id, t.autorizador_id, false, t.id, p_loja, p_registro_tabela, p_registro_id, coalesce(p_motivo, t.motivo), p_detalhes)
    returning id into id_aut;
    return id_aut;
  end if;

  if interno.tem_permissao(u.id, p_acao) then
    insert into public.autorizacoes (acao, usuario_id, autorizador_id, direto, loja_id, registro_tabela, registro_id, motivo, detalhes)
    values (p_acao, u.id, u.id, true, p_loja, p_registro_tabela, p_registro_id, p_motivo, p_detalhes)
    returning id into id_aut;
    return id_aut;
  end if;

  if perm.tipo_senha = 'administrador' then
    perform interno.erro('senha_administrador', 'Esta função pede a senha do administrador', p_acao);
  else
    perform interno.erro('senha_supervisor', 'Esta função pede a senha do supervisor', p_acao);
  end if;
  return null;
end
$$;

-- Completa o registro afetado numa autorização gravada antes de o registro existir.
create or replace function interno.ligar_autorizacao(p_autorizacao uuid, p_tabela text, p_registro uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.autorizacoes set registro_tabela = p_tabela, registro_id = p_registro where id = p_autorizacao
$$;

create or replace function interno.autorizador_de(p_autorizacao uuid)
returns uuid
language sql stable
security definer
set search_path = ''
as $$
  select autorizador_id from public.autorizacoes where id = p_autorizacao
$$;

-- RLS -------------------------------------------------------------------------
alter table public.lojas enable row level security;
alter table public.terminais enable row level security;
alter table public.configuracoes enable row level security;
alter table public.config_geral enable row level security;
alter table public.numeracoes enable row level security;
alter table public.perfis enable row level security;
alter table public.permissoes enable row level security;
alter table public.perfil_permissoes enable row level security;
alter table public.usuarios enable row level security;
alter table public.usuario_permissoes enable row level security;
alter table public.autorizacao_tokens enable row level security;  -- sem política: só RPC
alter table public.autorizacoes enable row level security;
alter table public.acessos enable row level security;

create policy lojas_ler on public.lojas for select to authenticated using (id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy terminais_ler on public.terminais for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy configuracoes_ler on public.configuracoes for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy config_geral_ler on public.config_geral for select to authenticated using ((select interno.rls_eh_usuario()));
create policy numeracoes_ler on public.numeracoes for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy perfis_ler on public.perfis for select to authenticated using ((select interno.rls_eh_usuario()));
create policy permissoes_ler on public.permissoes for select to authenticated using ((select interno.rls_eh_usuario()));
create policy perfil_permissoes_ler on public.perfil_permissoes for select to authenticated using ((select interno.rls_eh_usuario()));
-- Usuários: todos os logados veem nome/perfil/terminal (Abrir caixa, Senha do supervisor, relatórios).
create policy usuarios_ler on public.usuarios for select to authenticated using ((select interno.rls_eh_usuario()));
create policy usuario_permissoes_ler on public.usuario_permissoes for select to authenticated
  using (usuario_id = (select interno.rls_usuario_id()) or (select interno.rls_tem_permissao('usuarios.gerenciar')));
create policy autorizacoes_ler on public.autorizacoes for select to authenticated
  using ((loja_id is null or loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]))
         and (usuario_id = (select interno.rls_usuario_id()) or autorizador_id = (select interno.rls_usuario_id())
              or (select interno.rls_tem_permissao('relatorios.ver'))));
create policy acessos_ler on public.acessos for select to authenticated
  using (usuario_id = (select interno.rls_usuario_id()) or (select interno.rls_tem_permissao('usuarios.gerenciar')));

-- Dados base ------------------------------------------------------------------
-- Lojas reais com os dados que já são públicos (UF, cidade, IBGE, endereço do site).
-- Razão social, CNPJ e IE: pendência P3 (cliente). Ficam nulos e provisorio = true.
insert into public.lojas (codigo, nome, nome_fantasia, uf, cidade, codigo_ibge, endereco, numero, bairro, cep, telefone, whatsapp, provisorio)
values
  ('PNZ', 'Smoke House PNZ', 'Smoke House Tabacaria', 'PE', 'Petrolina', '2611101', 'R. Joaquim Nabuco', '78', 'Centro', '56302140', '87988257595', '5587988257595', true),
  ('LEM', 'Smoke House LEM', 'Smoke House Tabacaria', 'BA', 'Luís Eduardo Magalhães', '2919553', 'Av. Juscelino Kubitschek', '2063', 'Lot. Mimoso D''Oeste I', '47850013', '77999879210', '5577999879210', true);

insert into public.terminais (loja_id, numero, serie_nfce)
select l.id, t.n, t.n from public.lojas l cross join (values (1::smallint), (2::smallint)) as t(n);

insert into public.configuracoes (loja_id) select id from public.lojas;
insert into public.config_geral (id) values (true);

insert into public.perfis (codigo, nome, eh_administrador, autoriza_caixa, limite_desconto, ordem) values
  ('administrador',    'Administrador',      true,  true,  100.00, 1),
  ('gerente',          'Gerente',            false, true,   20.00, 2),
  ('supervisor_caixa', 'Supervisor de caixa', false, true,  10.00, 3),
  ('operador_caixa',   'Operador de caixa',  false, false,   5.00, 4),
  ('faturista',        'Faturista',          false, false,   5.00, 5);

-- Catálogo de permissões (as telas usam estas chaves em rota.tsx).
insert into public.permissoes (chave, area, descricao, tipo_senha, ordem) values
  -- Caixa (DAV e NFC-e)
  ('caixa.abrir',                  'caixa',       'Abrir caixa',                                         'supervisor', 100),
  ('caixa.fechar',                 'caixa',       'Fechar caixa',                                        'supervisor', 101),
  ('caixa.vender',                 'caixa',       'Vender no DAV (Frente de caixa)',                     'supervisor', 102),
  ('nfce.vender',                  'caixa',       'Vender no NFC-e (Cupom fiscal)',                      'supervisor', 103),
  ('caixa.sangria',                'caixa',       'Sangria',                                             'supervisor', 104),
  ('caixa.suprimento',             'caixa',       'Suprimento',                                          'supervisor', 105),
  ('caixa.divergencia',            'caixa',       'Lançar divergência no fechamento',                    'supervisor', 106),
  ('caixa.desfazer_divergencia',   'caixa',       'Desfazer divergência (HOST › Caixas, mesmo dia)',     'supervisor', 107),
  ('caixa.configuracoes',          'caixa',       'Configurações do caixa',                              'supervisor', 108),
  ('caixa.credito_cliente',        'caixa',       'Lançar crédito do cliente no caixa',                  'administrador', 109),
  -- Venda
  ('venda.cancelar_item',          'venda',       'Cancelar item (quando a configuração pede senha)',    'supervisor', 200),
  ('venda.cancelar_cupom',         'venda',       'Cancelar cupom em andamento (quando pede senha)',     'supervisor', 201),
  ('venda.desconto_acima_limite',  'venda',       'Desconto ou preço abaixo do limite sem senha',        'supervisor', 202),
  ('venda.ver_emitidas',           'venda',       'DAVs emitidos e notas emitidas',                      'supervisor', 203),
  ('venda.cancelar_finalizada',    'venda',       'Cancelar venda finalizada',                           'supervisor', 204),
  ('venda.alterar_pagamento',      'venda',       'Alterar forma de pagamento de venda finalizada',      'supervisor', 205),
  ('venda.prazo',                  'venda',       'Vender a prazo',                                      'supervisor', 206),
  ('venda.prazo_cliente_vencido',  'venda',       'Liberar prazo para cliente com parcela vencida',      'supervisor', 207),
  ('venda.troca',                  'venda',       'Troca',                                               'supervisor', 208),
  ('venda.devolucao',              'venda',       'Devolução',                                           'supervisor', 209),
  ('venda.devolucao_autorizar',    'venda',       'Autorizar devolução (quando a configuração pede senha)', 'supervisor', 210),
  ('venda.troca_fora_prazo',       'venda',       'Troca ou devolução fora do prazo',                    'supervisor', 211),
  ('venda.importar_nfce',          'venda',       'Importar DAV no NFC-e',                               'supervisor', 212),
  -- Clientes
  ('clientes.ver',                 'clientes',    'Ver clientes (F1 e HOST › Clientes)',                 'supervisor', 300),
  ('clientes.editar',              'clientes',    'Cadastrar e editar cliente',                          'supervisor', 301),
  ('clientes.credito_ajustar',     'clientes',    'Ajustar crédito do cliente',                          'administrador', 302),
  ('clientes.limite_prazo',        'clientes',    'Alterar limite e bloqueio a prazo',                   'administrador', 303),
  ('clientes.excluir',             'clientes',    'Excluir cliente',                                     'administrador', 304),
  ('clientes.regras_etiquetas',    'clientes',    'Regras das etiquetas',                                'administrador', 305),
  -- Estoque e produtos
  ('estoque.ver',                  'estoque',     'Ver estoque (HOST › Estoque)',                        'supervisor', 400),
  ('produtos.editar',              'estoque',     'Cadastrar e editar produto',                          'supervisor', 401),
  ('estoque.entrada',              'estoque',     'Entrada manual de estoque',                           'supervisor', 402),
  ('estoque.saida',                'estoque',     'Saída manual de estoque',                             'supervisor', 403),
  ('estoque.transferir',           'estoque',     'Transferir entre Frente e Fundo',                     'supervisor', 404),
  ('estoque.desfazer_transferencia','estoque',    'Desfazer transferência',                              'administrador', 405),
  ('estoque.importar_xml',         'estoque',     'Importar XML de compra',                              'supervisor', 406),
  ('estoque.rastrear',             'estoque',     'Rastrear produto',                                    'supervisor', 407),
  -- Financeiro
  ('financeiro.receber_ver',       'financeiro',  'Contas a receber (ver)',                              'supervisor', 500),
  ('financeiro.baixa',             'financeiro',  'Dar baixa em parcelas',                               'supervisor', 501),
  ('financeiro.desfazer_baixa',    'financeiro',  'Desfazer baixa (mesmo dia)',                          'administrador', 502),
  ('financeiro.dispensar_juros',   'financeiro',  'Dispensar multa e juros',                             'supervisor', 503),
  ('financeiro.desconto_baixa',    'financeiro',  'Desconto na baixa acima do limite',                   'supervisor', 504),
  ('financeiro.pagar',             'financeiro',  'Contas a pagar',                                      'supervisor', 505),
  ('financeiro.caixa_geral',       'financeiro',  'Caixa geral e fluxo de caixa',                        'supervisor', 506),
  -- HOST
  ('host.acessar',                 'host',        'Entrar no HOST',                                      'supervisor', 600),
  ('host.inicio',                  'host',        'HOST › Início',                                       'supervisor', 601),
  ('host.caixas',                  'host',        'HOST › Caixas',                                       'supervisor', 602),
  ('config.editar',                'host',        'HOST › Configurações',                                'administrador', 603),
  ('config.formas_pagamento',      'host',        'Formas de pagamento',                                 'administrador', 604),
  ('usuarios.gerenciar',           'host',        'Usuários e permissões',                               'administrador', 605),
  ('chamados.usar',                'host',        'Chamados',                                            'supervisor', 606),
  ('fornecedores.editar',          'host',        'Fornecedores',                                        'supervisor', 607),
  ('integracoes.editar',           'host',        'Integrações',                                         'administrador', 608),
  ('relatorios.ver',               'host',        'Relatórios',                                          'supervisor', 609),
  ('backup.fazer',                 'host',        'Fazer backup',                                        'administrador', 610),
  ('lojas.todas',                  'host',        'Ver e operar as duas lojas',                          'administrador', 611),
  -- Fiscal
  ('fiscal.configurar',            'fiscal',      'HOST › Fiscal',                                       'administrador', 700),
  ('fiscal.cancelar_nfce',         'fiscal',      'Cancelar NFC-e',                                      'supervisor', 701),
  ('fiscal.inutilizar',            'fiscal',      'Inutilizar numeração',                                'administrador', 702),
  -- Loja (e-commerce)
  ('loja.painel',                  'loja',        'Painel dos donos',                                    'administrador', 800),
  ('loja.pedidos',                 'loja',        'Pedidos do site',                                     'supervisor', 801),
  ('loja.equipe',                  'loja',        'Colaboradores, metas e comissões',                    'administrador', 802);

-- Padrões por perfil.
insert into public.perfil_permissoes (perfil_id, chave)
select p.id, pm.chave from public.perfis p cross join public.permissoes pm where p.codigo = 'administrador';

insert into public.perfil_permissoes (perfil_id, chave)
select p.id, pm.chave from public.perfis p join public.permissoes pm on pm.tipo_senha = 'supervisor' or pm.chave in ('config.formas_pagamento', 'clientes.regras_etiquetas', 'loja.equipe')
where p.codigo = 'gerente';

insert into public.perfil_permissoes (perfil_id, chave)
select p.id, c from public.perfis p cross join unnest(array[
  'caixa.abrir','caixa.fechar','caixa.vender','nfce.vender','caixa.sangria','caixa.suprimento','caixa.divergencia',
  'caixa.desfazer_divergencia','caixa.configuracoes',
  'venda.cancelar_item','venda.cancelar_cupom','venda.desconto_acima_limite','venda.ver_emitidas','venda.cancelar_finalizada',
  'venda.alterar_pagamento','venda.prazo','venda.prazo_cliente_vencido','venda.troca','venda.devolucao','venda.devolucao_autorizar',
  'venda.troca_fora_prazo','venda.importar_nfce',
  'clientes.ver','clientes.editar','estoque.ver','estoque.rastrear',
  'financeiro.receber_ver','financeiro.dispensar_juros','financeiro.desconto_baixa',
  'host.acessar','host.inicio','host.caixas','chamados.usar','fiscal.cancelar_nfce','loja.pedidos'
]) as c where p.codigo = 'supervisor_caixa';

insert into public.perfil_permissoes (perfil_id, chave)
select p.id, c from public.perfis p cross join unnest(array[
  'caixa.abrir','caixa.fechar','caixa.vender','nfce.vender','caixa.sangria','caixa.suprimento','caixa.divergencia',
  'venda.ver_emitidas','venda.prazo','venda.troca','venda.devolucao','venda.importar_nfce',
  'clientes.ver','clientes.editar','chamados.usar'
]) as c where p.codigo = 'operador_caixa';

insert into public.perfil_permissoes (perfil_id, chave)
select p.id, c from public.perfis p cross join unnest(array[
  'nfce.vender','venda.ver_emitidas','venda.importar_nfce',
  'clientes.ver','clientes.editar','estoque.ver','estoque.entrada','estoque.importar_xml','estoque.rastrear',
  'financeiro.receber_ver','financeiro.baixa','financeiro.pagar',
  'host.acessar','host.inicio','relatorios.ver','chamados.usar','fornecedores.editar'
]) as c where p.codigo = 'faturista';

-- Administrador principal: liga o usuário que já existe no Auth (direcaosmokehouse@gmail.com),
-- procurando pelo e-mail, sem criar outro nem trocar a senha.
insert into public.usuarios (auth_id, nome, login, email, perfil_id, loja_id, principal, ativo)
select au.id,
       coalesce(nullif(au.raw_user_meta_data ->> 'name', ''), nullif(au.raw_user_meta_data ->> 'full_name', ''), 'Administrador'),
       'admin',
       au.email,
       (select id from public.perfis where codigo = 'administrador'),
       null, true, true
from auth.users au
where lower(au.email) = 'direcaosmokehouse@gmail.com'
on conflict do nothing;

-- RPCs ------------------------------------------------------------------------

-- H01: login por "usuário". Devolve o e-mail do Auth para o signInWithPassword (anon).
create or replace function public.email_do_login(p_login text)
returns text
language sql stable
security definer
set search_path = ''
as $$
  select u.email from public.usuarios u
  where lower(u.login) = lower(trim(p_login)) and u.ativo and u.auth_id is not null
  limit 1
$$;
comment on function public.email_do_login(text) is 'area=acesso; telas=H01,C01,O01; situacao=pronta; Login por nome de usuário: devolve o e-mail do Auth (null se não existe ou inativo).';

-- Sessão do usuário logado: perfil, lojas, terminal fixo e permissões efetivas.
create or replace function public.minha_sessao()
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  r jsonb;
begin
  select jsonb_build_object(
    'usuario', jsonb_build_object('id', u.id, 'nome', u.nome, 'login', u.login, 'email', u.email, 'principal', u.principal),
    'perfil', (select jsonb_build_object('id', p.id, 'codigo', p.codigo, 'nome', p.nome, 'eh_administrador', p.eh_administrador,
                                          'autoriza_caixa', p.autoriza_caixa, 'limite_desconto', p.limite_desconto)
               from public.perfis p where p.id = u.perfil_id),
    'loja_id', u.loja_id,
    'lojas', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'codigo', l.codigo, 'nome', l.nome, 'uf', l.uf) order by l.codigo), '[]')
              from public.lojas l where interno.pode_ver_loja(u.id, l.id)),
    'terminal_fixo', (select jsonb_build_object('id', t.id, 'numero', t.numero, 'nome', t.nome, 'loja_id', t.loja_id, 'serie_nfce', t.serie_nfce)
                      from public.terminais t where t.id = u.terminal_fixo_id),
    'permissoes', (select coalesce(jsonb_agg(pm.chave order by pm.ordem), '[]') from public.permissoes pm where interno.tem_permissao(u.id, pm.chave)),
    'agora', public.agora()
  ) into r;
  return r;
end
$$;
comment on function public.minha_sessao() is 'area=acesso; telas=todas; situacao=pronta; retorno=MinhaSessao; Usuário logado, perfil, lojas visíveis, terminal fixo e permissões efetivas.';

-- Situação do terminal (D01, D02, D22, D23): usuário fixo, caixa aberto, fundo sugerido, aviso das 23:30.
create or replace function public.terminal_info(p_terminal_id uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  t public.terminais;
  r jsonb;
  hora_local time := (public.agora() at time zone 'America/Recife')::time;
begin
  select * into t from public.terminais where id = p_terminal_id;
  if not found then perform interno.erro('terminal_inexistente', 'Terminal não encontrado'); end if;
  perform interno.exigir_loja(u.id, t.loja_id);

  select jsonb_build_object(
    'terminal', jsonb_build_object('id', t.id, 'numero', t.numero, 'nome', t.nome, 'serie_nfce', t.serie_nfce, 'ativo', t.ativo),
    'loja', (select jsonb_build_object('id', l.id, 'codigo', l.codigo, 'nome', l.nome, 'nome_fantasia', l.nome_fantasia, 'uf', l.uf)
             from public.lojas l where l.id = t.loja_id),
    'usuario_fixo', (select jsonb_build_object('id', uf.id, 'nome', uf.nome, 'ativo', uf.ativo) from public.usuarios uf where uf.id = t.usuario_fixo_id),
    'caixa', (select jsonb_build_object('id', c.id, 'aberto_em', c.aberto_em, 'usuario_id', c.usuario_id, 'usuario_nome', uc.nome,
                                         'fundo_troco', c.fundo_troco)
              from public.caixas c join public.usuarios uc on uc.id = c.usuario_id
              where c.terminal_id = t.id and c.fechado_em is null),
    'fundo_troco_sugerido', (select cf.fundo_troco_sugerido from public.configuracoes cf where cf.loja_id = t.loja_id),
    'aviso_meia_noite', hora_local >= time '23:30',
    'agora', public.agora()
  ) into r;
  return r;
end
$$;
comment on function public.terminal_info(uuid) is 'area=caixa; telas=D01,D02,D22,D23,N01; situacao=pronta; retorno=TerminalInfo; Terminal, loja, usuário fixo, caixa aberto, fundo de troco sugerido e aviso das 23:30.';

-- BD-02: senha de quem autoriza → token de uso único válido por 2 minutos.
create or replace function public.autorizar(p_acao text, p_autorizador_id uuid, p_senha text, p_motivo text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  a public.usuarios;
  pa public.perfis;
  perm public.permissoes;
  tok uuid;
begin
  select * into perm from public.permissoes where chave = p_acao;
  if not found then perform interno.erro('acao_invalida', 'Ação de autorização desconhecida', p_acao); end if;

  select * into a from public.usuarios where id = p_autorizador_id;
  if not found then perform interno.erro('autorizador_inexistente', 'Escolha quem autoriza'); end if;
  if not a.ativo then perform interno.erro('usuario_inativo', 'Usuário inativo'); end if;

  if not interno.senha_confere(a.id, p_senha) then
    if perm.tipo_senha = 'administrador' then
      perform interno.erro('senha_incorreta', 'Senha do administrador incorreta');
    end if;
    perform interno.erro('senha_incorreta', 'Senha incorreta');
  end if;

  select * into pa from public.perfis where id = a.perfil_id;
  if perm.tipo_senha = 'administrador' and not (a.principal or pa.eh_administrador) then
    perform interno.erro('sem_direito', 'Só o administrador pode autorizar esta função');
  end if;
  if perm.tipo_senha = 'supervisor' and not (a.principal or pa.eh_administrador or pa.autoriza_caixa) then
    perform interno.erro('sem_direito', 'Só Administrador, Gerente ou Supervisor de caixa podem autorizar');
  end if;
  if not interno.tem_permissao(a.id, p_acao) then
    perform interno.erro('sem_direito', 'Quem autoriza não tem permissão para esta função');
  end if;

  insert into public.autorizacao_tokens (acao, solicitante_id, autorizador_id, motivo, expira_em)
  values (p_acao, u.id, a.id, p_motivo, public.agora() + interval '2 minutes')
  returning id into tok;
  return tok;
end
$$;
comment on function public.autorizar(text, uuid, text, text) is 'area=acesso; telas=D09,D12,D17,D21,H03,H05,H10,H15,N06; situacao=pronta; Confere a senha de quem autoriza e devolve um token de uso único válido por 2 minutos.';

-- D09: quem pode autorizar a ação (lista para escolher).
create or replace function public.autorizadores(p_acao text, p_loja_id uuid default null)
returns table (id uuid, nome text, perfil text)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  perm public.permissoes;
begin
  select * into perm from public.permissoes where chave = p_acao;
  if not found then perform interno.erro('acao_invalida', 'Ação de autorização desconhecida', p_acao); end if;
  return query
    select a.id, a.nome, p.nome
    from public.usuarios a join public.perfis p on p.id = a.perfil_id
    where a.ativo and a.auth_id is not null
      and interno.tem_permissao(a.id, p_acao)
      and (case when perm.tipo_senha = 'administrador' then a.principal or p.eh_administrador
                else a.principal or p.eh_administrador or p.autoriza_caixa end)
      and (p_loja_id is null or a.principal or a.loja_id is null or a.loja_id = p_loja_id)
    order by p.ordem, a.nome;
end
$$;
comment on function public.autorizadores(text, uuid) is 'area=acesso; telas=D09; situacao=pronta; Usuários que podem autorizar a ação (Administrador, Gerente, Supervisor de caixa; só Administrador nas de senha do administrador).';

create or replace function public.registrar_acesso(p_tela text default null, p_acao text default 'tela')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  insert into public.acessos (usuario_id, acao, tela) values (u.id, coalesce(p_acao, 'tela'), left(p_tela, 80));
end
$$;
comment on function public.registrar_acesso(text, text) is 'area=acesso; telas=H01,todas-host; situacao=pronta; Grava o acesso ao HOST (entrar, sair, tela).';

create or replace function public.permissoes_efetivas(p_usuario_id uuid default null)
returns table (chave text, area text, descricao text, tipo_senha text, permitido boolean, origem text)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  alvo public.usuarios;
begin
  if p_usuario_id is not null and p_usuario_id <> u.id then
    perform interno.exigir_permissao(u.id, 'usuarios.gerenciar');
  end if;
  select * into alvo from public.usuarios where id = coalesce(p_usuario_id, u.id);
  if not found then perform interno.erro('usuario_inexistente', 'Usuário não encontrado'); end if;
  return query
    select pm.chave, pm.area, pm.descricao, pm.tipo_senha,
           interno.tem_permissao(alvo.id, pm.chave),
           case when alvo.principal then 'principal'
                when up.permitido is not null then 'usuario'
                when pp.chave is not null then 'perfil'
                else 'nenhuma' end
    from public.permissoes pm
    left join public.usuario_permissoes up on up.usuario_id = alvo.id and up.chave = pm.chave
    left join public.perfil_permissoes pp on pp.perfil_id = alvo.perfil_id and pp.chave = pm.chave
    order by pm.ordem;
end
$$;
comment on function public.permissoes_efetivas(uuid) is 'area=acesso; telas=H19; situacao=pronta; Permissões efetivas de um usuário e de onde vêm (perfil, ajuste do usuário, principal).';

-- H19: criar ou editar usuário (a conta do Auth e a senha são feitas pela função de borda usuarios-admin).
create or replace function public.salvar_usuario(
  p_id uuid,
  p_nome text,
  p_login text,
  p_perfil_id uuid,
  p_loja_id uuid default null,
  p_terminal_fixo_id uuid default null,
  p_ativo boolean default true,
  p_email text default null,
  p_token uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  atual public.usuarios;
  novo_id uuid;
  aut uuid;
begin
  aut := interno.autorizacao('usuarios.gerenciar', p_token, 'usuarios', p_id);
  p_nome := trim(coalesce(p_nome, ''));
  p_login := lower(trim(coalesce(p_login, '')));
  if p_nome = '' then perform interno.erro('nome_obrigatorio', 'Informe o nome'); end if;
  if p_login !~ '^[a-z0-9._-]{2,40}$' then perform interno.erro('login_invalido', 'Usuário com 2 a 40 letras, números, ponto ou traço'); end if;
  if exists (select 1 from public.usuarios x where lower(x.nome) = lower(p_nome) and x.id is distinct from p_id) then
    perform interno.erro('nome_repetido', 'Já existe um usuário com esse nome');
  end if;
  if exists (select 1 from public.usuarios x where lower(x.login) = p_login and x.id is distinct from p_id) then
    perform interno.erro('login_repetido', 'Já existe um usuário com esse login');
  end if;
  if not exists (select 1 from public.perfis where id = p_perfil_id) then
    perform interno.erro('perfil_invalido', 'Escolha o perfil');
  end if;
  if p_terminal_fixo_id is not null and p_loja_id is not null
     and not exists (select 1 from public.terminais t where t.id = p_terminal_fixo_id and t.loja_id = p_loja_id) then
    perform interno.erro('terminal_outra_loja', 'O terminal fixo é de outra loja');
  end if;

  if p_id is null then
    insert into public.usuarios (nome, login, email, perfil_id, loja_id, terminal_fixo_id, ativo, criado_por)
    values (p_nome, p_login, nullif(trim(p_email), ''), p_perfil_id, p_loja_id, p_terminal_fixo_id, coalesce(p_ativo, true), u.id)
    returning id into novo_id;
    perform interno.ligar_autorizacao(aut, 'usuarios', novo_id);
  else
    select * into atual from public.usuarios where id = p_id for update;
    if not found then perform interno.erro('usuario_inexistente', 'Usuário não encontrado'); end if;
    if atual.principal and (not coalesce(p_ativo, true) or p_perfil_id <> atual.perfil_id) then
      perform interno.erro('principal_protegido', 'O administrador não pode ser desativado nem mudar de perfil');
    end if;
    if atual.ativo and not coalesce(p_ativo, true)
       and exists (select 1 from public.caixas c where c.usuario_id = atual.id and c.fechado_em is null) then
      perform interno.erro('caixa_aberto', 'Quem está com o caixa aberto não pode ser desativado');
    end if;
    update public.usuarios set nome = p_nome, login = p_login, email = coalesce(nullif(trim(p_email), ''), email),
      perfil_id = p_perfil_id, loja_id = p_loja_id, terminal_fixo_id = p_terminal_fixo_id, ativo = coalesce(p_ativo, true)
    where id = p_id;
    novo_id := p_id;
  end if;

  -- usuário fixo do terminal acompanha o cadastro
  if p_terminal_fixo_id is not null then
    update public.terminais set usuario_fixo_id = novo_id where id = p_terminal_fixo_id;
  end if;
  update public.terminais set usuario_fixo_id = null
  where usuario_fixo_id = novo_id and id is distinct from p_terminal_fixo_id;
  return novo_id;
end
$$;
comment on function public.salvar_usuario(uuid, text, text, uuid, uuid, uuid, boolean, text, uuid) is 'area=acesso; telas=H19; situacao=pronta; Cria ou edita usuário (nome e login sem repetir, principal protegido, não desativa quem está com caixa aberto). A conta do Auth e a senha ficam com definir_senha_usuario.';

create or replace function public.definir_senha_usuario(p_usuario_id uuid, p_senha text, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform interno.erro('nao_implementado', 'nao_implementado: definir_senha_usuario (precisa da função de borda usuarios-admin com a service role para criar a conta no Auth)');
end
$$;
comment on function public.definir_senha_usuario(uuid, text, uuid) is 'area=acesso; telas=H19; situacao=nao_implementada; Cria a conta no Auth ou troca a senha (mínimo do GoTrue: 6). Depende de função de borda com service role.';

create or replace function public.salvar_permissoes_perfil(p_perfil_id uuid, p_chaves text[], p_limite_desconto numeric default null, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pf public.perfis;
begin
  perform interno.autorizacao('usuarios.gerenciar', p_token, 'perfis', p_perfil_id);
  select * into pf from public.perfis where id = p_perfil_id for update;
  if not found then perform interno.erro('perfil_invalido', 'Perfil não encontrado'); end if;
  if exists (select 1 from unnest(coalesce(p_chaves, '{}')) c where c not in (select chave from public.permissoes)) then
    perform interno.erro('acao_invalida', 'Permissão desconhecida na lista');
  end if;
  if pf.eh_administrador then
    p_chaves := array(select chave from public.permissoes);  -- Administrador tem tudo
  end if;
  delete from public.perfil_permissoes where perfil_id = p_perfil_id;
  insert into public.perfil_permissoes (perfil_id, chave) select p_perfil_id, c from unnest(coalesce(p_chaves, '{}')) c on conflict do nothing;
  if p_limite_desconto is not null then
    if p_limite_desconto < 0 or p_limite_desconto > 100 then perform interno.erro('limite_invalido', 'Limite de desconto entre 0 e 100%'); end if;
    update public.perfis set limite_desconto = p_limite_desconto where id = p_perfil_id;
  end if;
end
$$;
comment on function public.salvar_permissoes_perfil(uuid, text[], numeric, uuid) is 'area=acesso; telas=H19; situacao=pronta; Grava as funções liberadas do perfil e o limite de desconto.';

create or replace function public.salvar_permissoes_usuario(p_usuario_id uuid, p_ajustes jsonb, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  k text; v jsonb;
begin
  perform interno.autorizacao('usuarios.gerenciar', p_token, 'usuarios', p_usuario_id);
  if not exists (select 1 from public.usuarios where id = p_usuario_id) then
    perform interno.erro('usuario_inexistente', 'Usuário não encontrado');
  end if;
  for k, v in select * from jsonb_each(coalesce(p_ajustes, '{}')) loop
    if not exists (select 1 from public.permissoes where chave = k) then
      perform interno.erro('acao_invalida', 'Permissão desconhecida', k);
    end if;
    if v is null or jsonb_typeof(v) = 'null' then
      delete from public.usuario_permissoes where usuario_id = p_usuario_id and chave = k;
    else
      insert into public.usuario_permissoes (usuario_id, chave, permitido) values (p_usuario_id, k, (v #>> '{}')::boolean)
      on conflict (usuario_id, chave) do update set permitido = excluded.permitido;
    end if;
  end loop;
end
$$;
comment on function public.salvar_permissoes_usuario(uuid, jsonb, uuid) is 'area=acesso; telas=H19; situacao=pronta; Ajustes por usuário: {"chave": true|false|null} (null volta ao padrão do perfil).';

-- H18: Regras do caixa, troca e devolução, prazo, equipamentos.
create or replace function public.salvar_configuracoes(p_loja_id uuid, p_config jsonb, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  c public.configuracoes;
  permitidas text[] := array['fechamento_cego','fundo_troco_sugerido','desconto_max_sem_senha','cancelar_item_pede_senha',
    'cancelar_cupom_pede_senha','importar_dav_ao_finalizar','preco_atacado_ativo','pesquisa_parte_nome','venda_prazo_ligada',
    'prazo_vencimento_dias','prazo_max_parcelas','multa_pct','juros_mes_pct','troca_prazo_dias','troca_pede_senha',
    'devolucao_pede_senha','troca_volta_estoque','devolucao_forma_reembolso','sobra_troca_vira_credito','troca_exige_ticket',
    'impressora_cupom','impressora_danfe','gaveta'];
  extra text;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.autorizacao('config.editar', p_token, 'configuracoes', null, p_config, p_loja_id);
  select k into extra from jsonb_object_keys(coalesce(p_config, '{}')) k where k <> all (permitidas) limit 1;
  if extra is not null then perform interno.erro('campo_invalido', 'Configuração desconhecida', extra); end if;

  select * into c from public.configuracoes where loja_id = p_loja_id for update;
  c := jsonb_populate_record(c, p_config);
  begin
    update public.configuracoes set
      fechamento_cego = c.fechamento_cego, fundo_troco_sugerido = c.fundo_troco_sugerido,
      desconto_max_sem_senha = c.desconto_max_sem_senha, cancelar_item_pede_senha = c.cancelar_item_pede_senha,
      cancelar_cupom_pede_senha = c.cancelar_cupom_pede_senha, importar_dav_ao_finalizar = c.importar_dav_ao_finalizar,
      preco_atacado_ativo = c.preco_atacado_ativo, pesquisa_parte_nome = c.pesquisa_parte_nome,
      venda_prazo_ligada = c.venda_prazo_ligada, prazo_vencimento_dias = c.prazo_vencimento_dias,
      prazo_max_parcelas = c.prazo_max_parcelas, multa_pct = c.multa_pct, juros_mes_pct = c.juros_mes_pct,
      troca_prazo_dias = c.troca_prazo_dias, troca_pede_senha = c.troca_pede_senha, devolucao_pede_senha = c.devolucao_pede_senha,
      troca_volta_estoque = c.troca_volta_estoque, devolucao_forma_reembolso = c.devolucao_forma_reembolso,
      sobra_troca_vira_credito = c.sobra_troca_vira_credito, troca_exige_ticket = c.troca_exige_ticket,
      impressora_cupom = c.impressora_cupom, impressora_danfe = c.impressora_danfe, gaveta = c.gaveta,
      atualizado_por = u.id
    where loja_id = p_loja_id;
  exception when check_violation then
    perform interno.erro('valor_fora_do_limite', 'Valor fora do limite permitido (vencimento 1 a 120 dias, até 3 parcelas, multa até 2%, juros até 10%)');
  end;
end
$$;
comment on function public.salvar_configuracoes(uuid, jsonb, uuid) is 'area=retaguarda; telas=H18,D11; situacao=pronta; Grava as regras da loja (só os campos enviados). Limites: vencimento 1-120, parcelas 1-3, multa até 2%, juros até 10%.';

-- H18 › Empresa.
create or replace function public.salvar_empresa(p_loja_id uuid, p_dados jsonb, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  l public.lojas;
  doc text;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.autorizacao('config.editar', p_token, 'lojas', p_loja_id, p_dados, p_loja_id);
  select * into l from public.lojas where id = p_loja_id for update;
  if p_dados ? 'cnpj' then
    doc := interno.so_digitos(p_dados ->> 'cnpj');
    if doc is not null and not interno.cnpj_valido(doc) then perform interno.erro('cnpj_invalido', 'CNPJ inválido'); end if;
    l.cnpj := doc;
  end if;
  if p_dados ? 'razao_social' then l.razao_social := nullif(trim(p_dados ->> 'razao_social'), ''); end if;
  if p_dados ? 'nome_fantasia' then
    l.nome_fantasia := coalesce(nullif(trim(p_dados ->> 'nome_fantasia'), ''), l.nome_fantasia);
  end if;
  if p_dados ? 'ie' then l.ie := nullif(trim(p_dados ->> 'ie'), ''); end if;
  if p_dados ? 'regime' then l.regime := p_dados ->> 'regime'; end if;
  if p_dados ? 'tabela_ibpt' then l.tabela_ibpt := nullif(trim(p_dados ->> 'tabela_ibpt'), ''); end if;
  if p_dados ? 'endereco' then l.endereco := p_dados ->> 'endereco'; end if;
  if p_dados ? 'numero' then l.numero := p_dados ->> 'numero'; end if;
  if p_dados ? 'bairro' then l.bairro := p_dados ->> 'bairro'; end if;
  if p_dados ? 'cep' then l.cep := interno.so_digitos(p_dados ->> 'cep'); end if;
  if p_dados ? 'telefone' then l.telefone := interno.so_digitos(p_dados ->> 'telefone'); end if;
  if p_dados ? 'whatsapp' then l.whatsapp := interno.so_digitos(p_dados ->> 'whatsapp'); end if;
  update public.lojas set cnpj = l.cnpj, razao_social = l.razao_social, nome_fantasia = l.nome_fantasia, ie = l.ie,
    regime = l.regime, tabela_ibpt = l.tabela_ibpt, endereco = l.endereco, numero = l.numero, bairro = l.bairro, cep = l.cep,
    telefone = l.telefone, whatsapp = l.whatsapp,
    provisorio = (l.cnpj is null or l.razao_social is null or l.ie is null)
  where id = p_loja_id;
end
$$;
comment on function public.salvar_empresa(uuid, jsonb, uuid) is 'area=retaguarda; telas=H18; situacao=pronta; Razão social, fantasia, CNPJ (dígitos conferidos), IE, regime, IBPT e endereço da loja.';

select interno.marcar_tabela_teste('public.usuarios');
select interno.marcar_tabela_teste('public.autorizacoes');
select interno.marcar_tabela_teste('public.autorizacao_tokens');
select interno.marcar_tabela_teste('public.acessos');

insert into interno.rpc_acesso (nome, nivel) values ('email_do_login', 'publico')
on conflict (nome) do update set nivel = excluded.nivel;

do $$ begin perform interno.aplicar_grants(); end $$;
