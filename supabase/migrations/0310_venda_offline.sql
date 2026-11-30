-- 0310 · Venda offline (pedido do pdv-dispositivos): a fila do caixa manda a venda feita sem internet e o servidor cria e
-- finaliza numa transação só, idempotente por uuid_local. Recusa PRAZO, crédito do cliente e crédito de troca.
-- Frente insuficiente: vende o que havia, grava a falta (estoque_faltas_offline) e o saldo nunca fica negativo (BD-03).
-- Caixa já fechado (ex.: fechamento da meia-noite) ou outra recusa: a venda vai para vendas_offline_pendentes para alguém decidir.

alter table public.vendas add column if not exists criada_em_local timestamptz;
comment on column public.vendas.criada_em_local is 'Hora do computador do caixa na venda offline (só informação; as datas valem pelo servidor).';

create table public.estoque_faltas_offline (
  id                  uuid primary key default gen_random_uuid(),
  venda_id            uuid not null references public.vendas(id),
  loja_id             uuid not null references public.lojas(id),
  produto_id          uuid not null references public.produtos(id),
  quantidade_vendida  integer not null,
  quantidade_faltante integer not null check (quantidade_faltante > 0),
  resolvida_em        timestamptz,
  resolvida_por       uuid references public.usuarios(id),
  criado_em           timestamptz not null default public.agora()
);

create table public.vendas_offline_pendentes (
  id              uuid primary key default gen_random_uuid(),
  uuid_local      uuid not null unique,
  loja_id         uuid references public.lojas(id),
  terminal_id     uuid references public.terminais(id),
  payload         jsonb not null,
  motivo          text not null,
  codigo          text,
  criada_em_local timestamptz,
  tentativas      integer not null default 1,
  recebida_em     timestamptz not null default public.agora(),
  recebida_por    uuid references public.usuarios(id),
  resolvida_em    timestamptz,
  resolvida_por   uuid references public.usuarios(id),
  decisao         text
);

alter table public.estoque_faltas_offline enable row level security;
alter table public.vendas_offline_pendentes enable row level security;
create policy estoque_faltas_offline_ler on public.estoque_faltas_offline for select to authenticated using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]));
create policy vendas_offline_pendentes_ler on public.vendas_offline_pendentes for select to authenticated
  using (loja_id = any ((select interno.rls_lojas_visiveis())::uuid[]) and (select interno.rls_tem_permissao('host.caixas')));

-- finalizar_venda com o modo offline (só ligado por registrar_venda_offline, via app.venda_offline na transação).
create or replace function public.finalizar_venda(
  p_venda_id uuid,
  p_pagamentos jsonb,
  p_desconto numeric default 0,
  p_acrescimo numeric default 0,
  p_prazo jsonb default null,
  p_token_desconto uuid default null,
  p_token_prazo uuid default null
)
returns table (venda_id uuid, tipo text, numero bigint, serie smallint, total numeric, troco numeric, sobra_credito numeric, nfce_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  cfg public.configuracoes;
  t public.terminais;
  cli record;
  pg record;
  it record;
  bruto numeric; desc_itens numeric; total_v numeric; pct numeric; limite numeric;
  restante numeric; pago numeric := 0; pago_sem_troco numeric := 0; troco_v numeric := 0; troco_max numeric := 0;
  credito_usado numeric := 0; prazo_valor numeric := 0; prazo_forma uuid; n_prazo integer := 0;
  sobra numeric := 0; troca_aplicada numeric;
  num bigint; ser smallint := 0; doc text;
  parcelas integer; primeiro date; valor_parcela numeric; i integer;
  em_aberto numeric;
  nid uuid;
  perfil_limite numeric;
  aut uuid;
  precisa_aut boolean;
  offline boolean := coalesce(current_setting('app.venda_offline', true), '') = 'on';
  q_off integer;
begin
  v := interno.venda_aberta(p_venda_id, u.id);
  select * into cfg from public.configuracoes where loja_id = v.loja_id;
  select * into t from public.terminais where id = v.terminal_id;
  if v.origem <> 'caixa' then perform interno.erro('origem_invalida', 'Pedido do site é concluído pelo fluxo de pedidos'); end if;
  if not exists (select 1 from public.venda_itens where venda_itens.venda_id = v.id and not cancelado) then
    perform interno.erro('venda_vazia', 'A venda não tem itens');
  end if;

  -- Estoque da frente: trava os saldos em ordem e confere contra as reservas dos outros terminais.
  for it in select i.produto_id, sum(i.quantidade)::int as qtd from public.venda_itens i
            where i.venda_id = v.id and not i.cancelado group by i.produto_id order by i.produto_id loop
    insert into public.estoque_saldos (produto_id, loja_id, local) values (it.produto_id, v.loja_id, 'frente') on conflict do nothing;
    perform 1 from public.estoque_saldos s where s.produto_id = it.produto_id and s.loja_id = v.loja_id and s.local = 'frente' for update;
    if interno.saldo(v.loja_id, it.produto_id, 'frente') - interno.reservado(v.loja_id, it.produto_id, v.id) < it.qtd and not offline then
      perform interno.erro('sem_estoque_frente', (select descricao from public.produtos where id = it.produto_id) || ': ' ||
        interno.mensagem_sem_estoque(v.loja_id, it.produto_id,
          greatest(interno.saldo(v.loja_id, it.produto_id, 'frente') - interno.reservado(v.loja_id, it.produto_id, v.id), 0)));
    end if;
  end loop;

  -- Totais e limite de desconto.
  p_desconto := coalesce(p_desconto, 0); p_acrescimo := coalesce(p_acrescimo, 0);
  if p_desconto < 0 or p_acrescimo < 0 then perform interno.erro('valor_invalido', 'Desconto e acréscimo não podem ser negativos'); end if;
  select coalesce(sum(round(i.quantidade * i.preco_tabela, 2)), 0), coalesce(sum(round(i.quantidade * i.preco_tabela, 2) - i.total), 0)
    into bruto, desc_itens from public.venda_itens i where i.venda_id = v.id and not i.cancelado;
  total_v := bruto - desc_itens - p_desconto + p_acrescimo;
  if total_v < 0 then perform interno.erro('desconto_maior_que_total', 'O desconto não pode passar do total'); end if;
  pct := case when bruto > 0 then round((desc_itens + p_desconto) / bruto * 100, 2) else 0 end;
  limite := cfg.desconto_max_sem_senha;
  precisa_aut := pct > limite and (p_desconto > 0 or exists (
    select 1 from public.venda_itens i where i.venda_id = v.id and not i.cancelado and i.preco_unitario < i.preco_tabela and not i.desconto_autorizado));
  if precisa_aut then
    select pf.limite_desconto into perfil_limite from public.perfis pf where pf.id = u.perfil_id;
    if p_token_desconto is null and interno.tem_permissao(u.id, 'venda.desconto_acima_limite') and pct > perfil_limite and not u.principal then
      perform interno.erro('senha_supervisor', 'Desconto de ' || pct || '% acima do limite do seu perfil (' || perfil_limite || '%)', 'venda.desconto_acima_limite');
    end if;
    perform interno.autorizacao('venda.desconto_acima_limite', p_token_desconto, 'vendas', v.id,
      jsonb_build_object('desconto_pct', pct, 'limite_pct', limite), v.loja_id, 'Desconto de ' || pct || '% acima do limite de ' || limite || '%');
  end if;

  -- Crédito de troca (P11) entra primeiro.
  troca_aplicada := least(v.credito_troca, total_v);
  sobra := v.credito_troca - troca_aplicada;
  restante := total_v - troca_aplicada;

  if v.cliente_id is not null then
    select c.id, c.nome, c.bloqueado, c.bloqueado_prazo, c.limite_prazo, c.credito_saldo into cli from public.clientes c where c.id = v.cliente_id for update;
    if cli.bloqueado then perform interno.erro('cliente_bloqueado', 'Vendas bloqueadas, fale com o gerente'); end if;
  end if;

  -- Pagamentos.
  if jsonb_typeof(coalesce(p_pagamentos, '[]')) <> 'array' then perform interno.erro('pagamentos_invalidos', 'Pagamentos inválidos'); end if;
  for pg in select (e ->> 'forma_id')::uuid as forma_id, round((e ->> 'valor')::numeric, 2) as valor, f.tipo, f.aceita_troco, f.ativa, f.loja_id, f.nome
            from jsonb_array_elements(coalesce(p_pagamentos, '[]')) e
            left join public.formas_pagamento f on f.id = (e ->> 'forma_id')::uuid loop
    if pg.tipo is null or pg.loja_id <> v.loja_id or not pg.ativa then perform interno.erro('forma_invalida', 'Forma de pagamento inválida'); end if;
    if pg.valor is null or pg.valor <= 0 then perform interno.erro('valor_invalido', 'Informe um valor maior que zero em ' || pg.nome); end if;
    if pg.tipo = 'credito_cliente' then
      if v.cliente_id is null then perform interno.erro('cliente_obrigatorio', 'Crédito do cliente exige o cliente identificado (F1)'); end if;
      credito_usado := credito_usado + pg.valor;
      if credito_usado > cli.credito_saldo then
        perform interno.erro('credito_insuficiente', 'O valor passa do saldo do cliente (R$ ' || to_char(cli.credito_saldo, 'FM999G990D00') || ')');
      end if;
    elsif pg.tipo = 'prazo' then
      n_prazo := n_prazo + 1; prazo_valor := prazo_valor + pg.valor; prazo_forma := pg.forma_id;
    end if;
    if pg.aceita_troco then troco_max := troco_max + pg.valor; else pago_sem_troco := pago_sem_troco + pg.valor; end if;
    if pago_sem_troco > restante then
      perform interno.erro('valor_acima_restante', pg.nome || ' não aceita troco: o valor não pode passar do restante');
    end if;
    pago := pago + pg.valor;
  end loop;
  if pago < restante then perform interno.erro('pagamento_incompleto', 'Falta pagar R$ ' || to_char(restante - pago, 'FM999G990D00')); end if;
  troco_v := pago - restante;
  if troco_v > troco_max then perform interno.erro('troco_invalido', 'Troco só em forma que aceita troco'); end if;

  -- PRAZO.
  if n_prazo > 1 then perform interno.erro('prazo_repetido', 'Só um pagamento PRAZO por venda'); end if;
  if n_prazo = 1 then
    if not cfg.venda_prazo_ligada then perform interno.erro('prazo_desligado', 'Venda a prazo desligada'); end if;
    perform interno.exigir_permissao(u.id, 'venda.prazo');
    if v.cliente_id is null then perform interno.erro('cliente_obrigatorio', 'Venda a prazo exige o cliente identificado (F1)'); end if;
    if cli.bloqueado_prazo then perform interno.erro('prazo_bloqueado', 'Cliente bloqueado para venda a prazo'); end if;
    if coalesce(cli.limite_prazo, 0) <= 0 then perform interno.erro('sem_limite', 'Cliente sem limite para venda a prazo'); end if;
    select coalesce(sum(ti.principal_aberto), 0) into em_aberto from public.titulos ti where ti.cliente_id = v.cliente_id and ti.situacao = 'aberto';
    if em_aberto + prazo_valor > cli.limite_prazo then
      perform interno.erro('acima_do_limite', 'Acima do disponível: pode comprar a prazo até R$ ' || to_char(greatest(cli.limite_prazo - em_aberto, 0), 'FM999G990D00'));
    end if;
    if exists (select 1 from public.titulos ti where ti.cliente_id = v.cliente_id and ti.situacao = 'aberto' and ti.vencimento < public.hoje()) then
      perform interno.autorizacao('venda.prazo_cliente_vencido', p_token_prazo, 'vendas', v.id, null, v.loja_id, 'Cliente com parcela vencida');
    end if;
    parcelas := coalesce((p_prazo ->> 'parcelas')::int, 1);
    primeiro := coalesce((p_prazo ->> 'primeiro_vencimento')::date, public.hoje() + cfg.prazo_vencimento_dias);
    if parcelas < 1 or parcelas > cfg.prazo_max_parcelas then
      perform interno.erro('parcelas_invalidas', 'Parcelas: até ' || cfg.prazo_max_parcelas || 'x');
    end if;
    if primeiro <= public.hoje() or primeiro > public.hoje() + 120 then
      perform interno.erro('vencimento_invalido', 'O primeiro vencimento precisa ser depois de hoje e até 120 dias');
    end if;
  end if;

  -- Sobra de troca vira crédito do cliente (exige cliente).
  if sobra > 0 and cfg.sobra_troca_vira_credito and v.cliente_id is null then
    perform interno.erro('cliente_obrigatorio', 'A sobra da troca vira crédito: identifique o cliente (F1)');
  end if;

  -- Numeração (P8): DAV por loja; NFC-e pela série do terminal.
  if v.tipo = 'dav' then
    num := interno.proximo_numero(v.loja_id, 'dav', 0::smallint);
    doc := 'DAV ' || num;
  else
    ser := t.serie_nfce;
    num := interno.proximo_numero(v.loja_id, 'nfce', ser);
    doc := 'NFC-e ' || ser || '/' || num;
  end if;

  -- Baixa da frente.
  for it in select i.produto_id, sum(i.quantidade)::int as qtd from public.venda_itens i
            where i.venda_id = v.id and not i.cancelado group by i.produto_id order by i.produto_id loop
    -- venda offline (registrar_venda_offline): vende o que havia na frente e grava a falta, sem deixar o saldo negativo
    q_off := case when offline then least(it.qtd, interno.saldo(v.loja_id, it.produto_id, 'frente')) else it.qtd end;
    if q_off < it.qtd then
      insert into public.estoque_faltas_offline (venda_id, loja_id, produto_id, quantidade_vendida, quantidade_faltante)
      values (v.id, v.loja_id, it.produto_id, it.qtd, it.qtd - q_off);
    end if;
    if q_off > 0 then
      perform interno.mover_estoque(v.loja_id, it.produto_id, 'frente', -q_off, 'venda', null,
        case when q_off < it.qtd then 'Venda offline: faltaram ' || (it.qtd - q_off) || ' na frente' end, 'vendas', v.id, doc, v.caixa_id, u.id);
    end if;
  end loop;
  delete from public.reservas where reservas.venda_id = v.id;

  -- Pagamentos, crédito do cliente e títulos.
  insert into public.venda_pagamentos (venda_id, forma_id, tipo, valor, parcelas, nsu)
  select v.id, (e ->> 'forma_id')::uuid, f.tipo, round((e ->> 'valor')::numeric, 2), coalesce((e ->> 'parcelas')::smallint, 1), e ->> 'nsu'
  from jsonb_array_elements(coalesce(p_pagamentos, '[]')) e join public.formas_pagamento f on f.id = (e ->> 'forma_id')::uuid;

  if credito_usado > 0 then
    perform interno.mover_credito(v.cliente_id, -credito_usado, 'uso_pagamento', doc, v.id, v.caixa_id, null, null, u.id, null);
  end if;
  if n_prazo = 1 then
    for i in 1..parcelas loop
      valor_parcela := case when i < parcelas then round(prazo_valor / parcelas, 2) else prazo_valor - round(prazo_valor / parcelas, 2) * (parcelas - 1) end;
      insert into public.titulos (loja_id, cliente_id, venda_id, parcela, total_parcelas, vencimento, valor, principal_aberto, juros_desde)
      values (v.loja_id, v.cliente_id, v.id, i, parcelas, (primeiro + make_interval(months => i - 1))::date, valor_parcela, valor_parcela,
              (primeiro + make_interval(months => i - 1))::date);
    end loop;
  end if;

  -- Trocas aplicadas ficam usadas; sobra vira crédito.
  update public.trocas set situacao = 'usada' where venda_destino_id = v.id and situacao = 'aberta';
  if sobra > 0 then
    if cfg.sobra_troca_vira_credito then
      perform interno.mover_credito(v.cliente_id, sobra, 'sobra_troca', doc, v.id, v.caixa_id, null, 'Sobra da troca', u.id, null);
    else
      troco_v := troco_v + sobra;
    end if;
  end if;

  update public.vendas set situacao = 'finalizada', numero = num, serie = ser, desconto_valor = p_desconto, acrescimo_valor = p_acrescimo,
    subtotal = bruto, desconto_itens = desc_itens, total = total_v, troco = troco_v, finalizada_em = public.agora(), finalizada_por = u.id
  where id = v.id;

  if v.tipo = 'nfce' then
    insert into public.nfce (venda_id, loja_id, terminal_id, serie, numero, valor_total, situacao)
    values (v.id, v.loja_id, v.terminal_id, ser, num, total_v, 'pendente') returning id into nid;
  end if;

  if v.cliente_id is not null then
    perform interno.recalcular_etiquetas(v.cliente_id);
  end if;

  return query select v.id, v.tipo, num, ser, total_v, troco_v, case when cfg.sobra_troca_vira_credito then sobra else 0 end, nid;
end
$$;
comment on function public.finalizar_venda(uuid, jsonb, numeric, numeric, jsonb, uuid, uuid) is 'area=vendas; telas=D07,D07b,D08,N01,N02; situacao=pronta; retorno=FinalizarVenda; Numa transação: caixa aberto, estoque da frente, formas (troco só em forma que aceita), crédito do cliente, PRAZO (limite, bloqueio, vencida pede token), desconto acima do limite pede token, número da loja (DAV) ou da série do terminal (NFC-e), baixa da frente, pagamentos, títulos e crédito.';


-- p_venda = {
--   "uuid_local": "...", "terminal_id": "...", "tipo": "dav"|"nfce", "criada_em_local": "2026-11-30T15:02:00-03:00",
--   "cliente_id": null, "cpf_na_nota": null, "observacao": null,
--   "itens": [{"produto_id": "...", "quantidade": 2, "preco_unitario": 5.00}],
--   "pagamentos": [{"forma_id": "...", "valor": 10.00}], "desconto": 0, "acrescimo": 0, "origem_offline": true
-- }
create or replace function public.registrar_venda_offline(p_venda jsonb)
returns table (venda_id uuid, tipo text, numero bigint, serie smallint, total numeric, troco numeric, sobra_credito numeric, nfce_id uuid,
               duplicada boolean, pendente boolean, erro text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v_uuid uuid;
  v_term public.terminais;
  v_tipo text := coalesce(p_venda ->> 'tipo', 'dav');
  v public.vendas;
  vid uuid;
  cid uuid;
  it record;
  r record;
  msg text; cod text;
begin
  begin
    v_uuid := (p_venda ->> 'uuid_local')::uuid;
  exception when others then v_uuid := null;
  end;
  if v_uuid is null then perform interno.erro('uuid_local_obrigatorio', 'Venda offline sem uuid_local'); end if;

  select * into v from public.vendas x where x.uuid_local = v_uuid;
  if v.id is not null and v.situacao <> 'aberta' then
    return query select v.id, v.tipo, v.numero, v.serie, v.total, v.troco, 0::numeric, (select n.id from public.nfce n where n.venda_id = v.id),
                        true, false, null::text;
    return;
  end if;

  select * into v_term from public.terminais t where t.id = coalesce(v.terminal_id, (p_venda ->> 'terminal_id')::uuid);
  if v_term.id is null then perform interno.erro('terminal_inexistente', 'Terminal não encontrado'); end if;
  perform interno.exigir_loja(u.id, v_term.loja_id);
  if v_tipo not in ('dav', 'nfce') then perform interno.erro('tipo_invalido', 'Tipo de venda inválido'); end if;

  -- PRAZO, crédito do cliente e crédito de troca não valem offline
  if exists (select 1 from jsonb_array_elements(coalesce(p_venda -> 'pagamentos', '[]')) e
             join public.formas_pagamento f on f.id = (e ->> 'forma_id')::uuid where f.tipo in ('prazo', 'credito_cliente')) then
    msg := 'Venda offline não aceita PRAZO nem crédito do cliente'; cod := 'forma_offline';
  elsif v.id is not null and v.credito_troca > 0 then
    msg := 'Venda offline não aceita crédito de troca'; cod := 'troca_offline';
  end if;

  select c.id into cid from public.caixas c where c.terminal_id = v_term.id and c.fechado_em is null;
  if msg is null and cid is null then
    msg := 'Caixa já fechado: venda offline pendente de decisão'; cod := 'caixa_fechado_offline';
  end if;

  if msg is null then
    begin
      perform set_config('app.venda_offline', 'on', true);
      if v.id is null then
        insert into public.vendas (loja_id, terminal_id, caixa_id, tipo, usuario_id, uuid_local, cliente_id, cpf_na_nota, observacao, criada_em_local)
        values (v_term.loja_id, v_term.id, cid, v_tipo, u.id, v_uuid, (p_venda ->> 'cliente_id')::uuid, interno.so_digitos(p_venda ->> 'cpf_na_nota'),
                nullif(left(trim(coalesce(p_venda ->> 'observacao', '')), 300), ''), (p_venda ->> 'criada_em_local')::timestamptz)
        returning id into vid;
      else
        vid := v.id;
        update public.vendas set caixa_id = cid, criada_em_local = coalesce(criada_em_local, (p_venda ->> 'criada_em_local')::timestamptz) where id = vid;
      end if;
      if not exists (select 1 from public.venda_itens i where i.venda_id = vid and not i.cancelado) then
        for it in select p.id, p.codigo, p.descricao, p.unidade, p.custo, (e ->> 'quantidade')::int as qtd,
                         coalesce((e ->> 'preco_unitario')::numeric, p.preco_venda) as preco
                  from jsonb_array_elements(coalesce(p_venda -> 'itens', '[]')) e join public.produtos p on p.id = (e ->> 'produto_id')::uuid loop
          if it.qtd is null or it.qtd <= 0 then perform interno.erro('quantidade_invalida', 'Só quantidade inteira maior que zero'); end if;
          insert into public.venda_itens (venda_id, produto_id, codigo, descricao, unidade, quantidade, preco_tabela, preco_unitario, custo_unitario, criado_por)
          values (vid, it.id, it.codigo, it.descricao, it.unidade, it.qtd, it.preco, it.preco, it.custo, u.id);
        end loop;
        perform interno.recalcular_venda(vid);
      end if;
      select * into r from public.finalizar_venda(vid, coalesce(p_venda -> 'pagamentos', '[]'), coalesce((p_venda ->> 'desconto')::numeric, 0),
                                                  coalesce((p_venda ->> 'acrescimo')::numeric, 0), null, null, null);
      perform set_config('app.venda_offline', '', true);
      return query select r.venda_id, r.tipo, r.numero, r.serie, r.total, r.troco, r.sobra_credito, r.nfce_id, false, false, null::text;
      return;
    exception when others then
      get stacked diagnostics msg = message_text, cod = pg_exception_hint;
      perform set_config('app.venda_offline', '', true);
    end;
  end if;

  -- recusada: guarda para decisão (a fila do caixa recebe o erro e para de reenviar)
  insert into public.vendas_offline_pendentes (uuid_local, loja_id, terminal_id, payload, motivo, codigo, criada_em_local, recebida_por)
  values (v_uuid, v_term.loja_id, v_term.id, p_venda, msg, nullif(cod, ''), (p_venda ->> 'criada_em_local')::timestamptz, u.id)
  on conflict (uuid_local) do update set motivo = excluded.motivo, codigo = excluded.codigo, payload = excluded.payload,
    tentativas = public.vendas_offline_pendentes.tentativas + 1;
  return query select null::uuid, v_tipo, null::bigint, null::smallint, null::numeric, null::numeric, null::numeric, null::uuid, false, true, msg;
end
$$;
comment on function public.registrar_venda_offline(jsonb) is 'area=vendas; telas=fila-offline,D04,N01; situacao=pronta; retorno=VendaOffline; Cria e finaliza a venda offline numa transação, idempotente por uuid_local (duplicada = true). Sem PRAZO, crédito do cliente ou de troca. Frente insuficiente: vende o que havia e grava a falta. Caixa fechado ou outra recusa: grava em vendas_offline_pendentes e devolve pendente = true com erro (não lança exceção, para a pendência ficar gravada).';

select interno.marcar_tabela_teste(t) from unnest(array['public.estoque_faltas_offline', 'public.vendas_offline_pendentes']::regclass[]) t;

do $$ begin perform interno.aplicar_grants(); end $$;
