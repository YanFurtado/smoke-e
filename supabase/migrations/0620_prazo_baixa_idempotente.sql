-- 0620 · Prazo: baixa com token de desconto à parte e idempotente; loja_id por parcela.
--  * dar_baixa ganha p_token_dispensa e p_token_desconto: dispensar multa e juros (financeiro.dispensar_juros, p_token_dispensa; p_token
--    continua valendo no lugar dele) e desconto acima do limite (financeiro.desconto_baixa, p_token_desconto) são duas ações, cada uma com a sua senha, para o operador que não tem as duas permissões
--    concluir. Sem p_token_desconto, o p_token continua valendo para o desconto quando não há dispensa (como antes).
--  * dar_baixa ganha p_uuid_local: duplo clique ou resposta perdida devolve o recibo da baixa já feita, sem baixar de novo e sem pedir o
--    token outra vez (baixas.uuid_local único). Mesmo uuid com outras parcelas ou outro usuário é recusado (uuid_local_em_uso).
--  * parcelas_cliente devolve loja_id por parcela; extrato_cliente traz loja_id na compra e em cada parcela.
-- A assinatura de dar_baixa e o retorno de parcelas_cliente mudam: as antigas saem e as novas entram na mesma transação.

alter table public.baixas add column if not exists uuid_local uuid;
create unique index if not exists baixas_uuid_local on public.baixas (uuid_local) where uuid_local is not null;

drop function if exists public.dar_baixa(uuid[], numeric, jsonb, numeric, boolean, uuid, uuid);
drop function if exists public.dar_baixa(uuid[], numeric, jsonb, numeric, boolean, uuid, uuid, uuid, uuid);
create or replace function public.dar_baixa(
  p_titulo_ids uuid[], p_valor_pago numeric, p_pagamentos jsonb, p_desconto numeric default 0, p_dispensar_multa_juros boolean default false,
  p_token uuid default null, p_substitui_recibo_id uuid default null, p_token_desconto uuid default null, p_uuid_local uuid default null, p_token_dispensa uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  aloc jsonb;
  l jsonb;
  lj uuid;
  cli uuid;
  cfg public.configuracoes;
  soma numeric;
  bid uuid;
  rid uuid;
  num bigint;
  aut uuid;
  t public.titulos;
  pg record;
  h date := public.hoje();
  conteudo jsonb;
  devido numeric;
  ex public.baixas;
begin
  perform interno.exigir_permissao(u.id, 'financeiro.baixa');
  -- repetição (duplo clique ou resposta perdida): devolve o recibo da baixa já feita, sem baixar de novo e sem pedir o token outra vez
  if p_uuid_local is not null then
    perform pg_advisory_xact_lock(hashtextextended('dar_baixa:' || p_uuid_local::text, 0));
    select b.* into ex from public.baixas b where b.uuid_local = p_uuid_local;
    if found then
      perform interno.exigir_loja(u.id, ex.loja_id);
      if ex.usuario_id <> u.id or (select array_agg(distinct bp.titulo_id order by bp.titulo_id) from public.baixa_parcelas bp where bp.baixa_id = ex.id)
         is distinct from (select array_agg(distinct x order by x) from unnest(p_titulo_ids) x) then
        perform interno.erro('uuid_local_em_uso', 'Esta baixa já foi registrada com outros dados');
      end if;
      return ex.recibo_id;
    end if;
  end if;
  select min(loja_id::text)::uuid, min(cliente_id::text)::uuid into lj, cli from public.titulos where id = any (p_titulo_ids);
  if lj is null then perform interno.erro('sem_parcelas', 'Marque as parcelas em aberto'); end if;
  if (select count(distinct loja_id) from public.titulos where id = any (p_titulo_ids)) > 1
     or (select count(distinct cliente_id) from public.titulos where id = any (p_titulo_ids)) > 1 then
    perform interno.erro('parcelas_misturadas', 'Marque parcelas de um só cliente e uma só loja');
  end if;
  perform interno.exigir_loja(u.id, lj);
  select * into cfg from public.configuracoes where loja_id = lj;
  perform 1 from public.titulos where id = any (p_titulo_ids) order by id for update;
  p_desconto := coalesce(p_desconto, 0);
  if p_desconto < 0 or coalesce(p_valor_pago, -1) < 0 then perform interno.erro('valor_invalido', 'Valores não podem ser negativos'); end if;

  if p_dispensar_multa_juros then
    aut := interno.autorizacao('financeiro.dispensar_juros', coalesce(p_token_dispensa, p_token), 'titulos', p_titulo_ids[1], null, lj, 'Dispensar multa e juros');
  end if;
  aloc := interno.alocar_baixa(p_titulo_ids, p_valor_pago, p_desconto, coalesce(p_dispensar_multa_juros, false));
  devido := (aloc ->> 'total_devido')::numeric + p_desconto;
  if p_desconto > 0 and devido > 0 and p_desconto / devido * 100 > cfg.desconto_max_sem_senha then
    -- dispensar e desconto acima do limite são duas ações: cada uma com o seu token (p_token_desconto); sem ele, o p_token vale para o desconto quando não há dispensa
    aut := interno.autorizacao('financeiro.desconto_baixa', coalesce(p_token_desconto, case when p_dispensar_multa_juros then null else p_token end), 'titulos', p_titulo_ids[1],
                               jsonb_build_object('desconto', p_desconto), lj, 'Desconto acima do limite');
  end if;
  if (aloc ->> 'sobra')::numeric > 0 or (aloc ->> 'desconto_sobra')::numeric > 0 then
    perform interno.erro('valor_acima_devido', 'O valor passa do total devido (R$ ' || to_char((aloc ->> 'total_devido')::numeric, 'FM999G990D00') || ')');
  end if;
  if p_valor_pago + p_desconto <= 0 then perform interno.erro('valor_invalido', 'Informe o valor que o cliente está pagando'); end if;
  select coalesce(sum(round((e ->> 'valor')::numeric, 2)), 0) into soma from jsonb_array_elements(coalesce(p_pagamentos, '[]')) e;
  if soma <> p_valor_pago then perform interno.erro('soma_formas', 'A soma das formas tem que dar exatamente o valor pago'); end if;

  insert into public.baixas (loja_id, cliente_id, valor_pago, multa, juros, desconto, dispensou_multa_juros, usuario_id, autorizador_id, uuid_local)
  values (lj, cli, p_valor_pago, 0, 0, p_desconto, coalesce(p_dispensar_multa_juros, false), u.id,
          case when aut is not null then interno.autorizador_de(aut) end, p_uuid_local)
  returning id into bid;

  for l in select * from jsonb_array_elements(aloc -> 'parcelas') loop
    select * into t from public.titulos where id = (l ->> 'titulo_id')::uuid;
    insert into public.baixa_parcelas (baixa_id, titulo_id, principal_antes, multa_cobrada_antes, multa_pendente_antes, juros_pendente_antes, juros_desde_antes,
      situacao_antes, multa_paga, juros_pago, principal_pago, desconto, multa_dispensada, juros_dispensado, principal_depois)
    values (bid, t.id, t.principal_aberto, t.multa_cobrada, t.multa_pendente, t.juros_pendente, t.juros_desde, t.situacao,
      (l ->> 'multa_paga')::numeric, (l ->> 'juros_pago')::numeric, (l ->> 'principal_pago')::numeric, (l ->> 'desconto')::numeric,
      (l ->> 'multa_dispensada')::numeric, (l ->> 'juros_dispensado')::numeric, (l ->> 'principal_depois')::numeric);
    update public.titulos set
      principal_aberto = (l ->> 'principal_depois')::numeric,
      multa_cobrada = multa_cobrada or (l ->> 'dias_atraso')::int > 0,
      multa_pendente = (l ->> 'multa')::numeric - (l ->> 'multa_paga')::numeric,
      juros_pendente = (l ->> 'juros')::numeric - (l ->> 'juros_pago')::numeric,
      juros_desde = greatest(h, juros_desde),
      situacao = case when (l ->> 'principal_depois')::numeric = 0 then 'quitado' else 'aberto' end,
      quitado_em = case when (l ->> 'principal_depois')::numeric = 0 then public.agora() end
    where id = t.id;
  end loop;
  update public.baixas set multa = (select coalesce(sum((x ->> 'multa_paga')::numeric), 0) from jsonb_array_elements(aloc -> 'parcelas') x),
    juros = (select coalesce(sum((x ->> 'juros_pago')::numeric), 0) from jsonb_array_elements(aloc -> 'parcelas') x)
  where id = bid;

  for pg in select f.id as forma_id, f.conta_id, f.nome, round((e ->> 'valor')::numeric, 2) as valor
            from jsonb_array_elements(coalesce(p_pagamentos, '[]')) e join public.formas_pagamento f on f.id = (e ->> 'forma_id')::uuid
            where f.loja_id = lj and f.ativa and f.tipo not in ('prazo', 'credito_cliente') loop
    insert into public.baixa_pagamentos (baixa_id, forma_id, conta_id, valor) values (bid, pg.forma_id, pg.conta_id, pg.valor);
    insert into public.lancamentos (loja_id, conta_id, tipo, categoria, descricao, valor, data, origem_tabela, origem_id, forma_id, usuario_id)
    values (lj, pg.conta_id, 'entrada', 'Recebimento a prazo', 'Baixa de parcela · ' || pg.nome, pg.valor, h, 'baixas', bid, pg.forma_id, u.id);
  end loop;
  if (select coalesce(sum(valor), 0) from public.baixa_pagamentos where baixa_id = bid) <> p_valor_pago then
    perform interno.erro('forma_invalida', 'Forma de pagamento inválida para a baixa');
  end if;

  -- Recibo (retrato do dia).
  num := interno.proximo_numero(lj, 'recibo');
  conteudo := jsonb_build_object(
    'numero', num, 'data', public.agora(), 'operador', u.nome,
    'cliente', (select jsonb_build_object('id', c.id, 'nome', c.nome, 'documento', c.documento, 'telefone', c.telefone) from public.clientes c where c.id = cli),
    'parcelas', (select jsonb_agg(jsonb_build_object(
        'titulo_id', bp.titulo_id, 'parcela', ti.parcela, 'total_parcelas', ti.total_parcelas, 'vencimento', ti.vencimento,
        'compra', jsonb_build_object('venda_id', v.id, 'tipo', v.tipo, 'numero', v.numero, 'data', v.finalizada_em, 'total', v.total,
          'produtos', (select jsonb_agg(jsonb_build_object('descricao', i.descricao, 'quantidade', i.quantidade, 'total', i.total) order by i.criado_em)
                       from public.venda_itens i where i.venda_id = v.id and not i.cancelado)),
        'multa', bp.multa_paga, 'juros', bp.juros_pago, 'principal', bp.principal_pago, 'desconto', bp.desconto,
        'multa_dispensada', bp.multa_dispensada, 'juros_dispensado', bp.juros_dispensado, 'principal_depois', bp.principal_depois,
        'falta_da_compra', (select coalesce(sum(t2.principal_aberto), 0) from public.titulos t2 where t2.venda_id = v.id and t2.situacao = 'aberto'))
        order by ti.vencimento, ti.parcela)
      from public.baixa_parcelas bp join public.titulos ti on ti.id = bp.titulo_id join public.vendas v on v.id = ti.venda_id where bp.baixa_id = bid),
    'formas', (select jsonb_agg(jsonb_build_object('forma', f.nome, 'valor', bp.valor)) from public.baixa_pagamentos bp join public.formas_pagamento f on f.id = bp.forma_id where bp.baixa_id = bid),
    'valor_pago', p_valor_pago, 'desconto', p_desconto, 'dispensou_multa_juros', coalesce(p_dispensar_multa_juros, false),
    'saldo_devedor', (select coalesce(sum(principal_aberto), 0) from public.titulos where cliente_id = cli and situacao = 'aberto'),
    'substitui_numero', (select numero from public.recibos where id = p_substitui_recibo_id));
  if p_substitui_recibo_id is not null and not exists (select 1 from public.recibos r where r.id = p_substitui_recibo_id and r.desfeito
                                                       and r.substituido_por_id is null and r.cliente_id = cli) then
    perform interno.erro('recibo_invalido', 'O recibo a substituir precisa estar desfeito e ser do mesmo cliente');
  end if;
  insert into public.recibos (loja_id, numero, cliente_id, conteudo, substitui_recibo_id) values (lj, num, cli, conteudo, p_substitui_recibo_id) returning id into rid;
  if p_substitui_recibo_id is not null then update public.recibos set substituido_por_id = rid where id = p_substitui_recibo_id; end if;
  update public.baixas set recibo_id = rid where id = bid;
  return rid;
end
$$;
comment on function public.dar_baixa(uuid[], numeric, jsonb, numeric, boolean, uuid, uuid, uuid, uuid, uuid) is 'area=prazo; telas=H15,H16; situacao=pronta; Baixa na data de hoje: encargos e depois principal, da mais antiga para a mais nova; parcial deixa o resto com o vencimento original, multa não volta e juros recomeçam hoje. Formas somam exatamente o valor pago e entram na conta de cada forma. Devolve o recibo. Dispensar multa e juros usa p_token_dispensa (ou p_token, como antes); desconto acima do limite usa p_token_desconto (duas ações, duas senhas). Idempotente por p_uuid_local: repetir devolve o recibo já emitido.';

drop function if exists public.parcelas_cliente(uuid, text);
create or replace function public.parcelas_cliente(p_cliente_id uuid, p_filtro text default 'aberto')
returns table (
  titulo_id uuid, venda_id uuid, venda_numero bigint, venda_tipo text, compra_em timestamptz, parcela smallint, total_parcelas smallint,
  vencimento date, dias_atraso integer, valor numeric, pago numeric, multa numeric, juros numeric, total_hoje numeric, situacao text, venda_cancelada boolean, loja_id uuid
)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  h date := public.hoje();
begin
  perform interno.exigir_permissao(u.id, 'financeiro.receber_ver');
  return query
  select t.id, v.id, v.numero, v.tipo, v.finalizada_em, t.parcela, t.total_parcelas, t.vencimento, x.dias_atraso, t.valor,
         t.valor - t.principal_aberto, x.multa, x.juros, x.total, t.situacao, v.situacao = 'cancelada', t.loja_id
  from public.titulos t join public.vendas v on v.id = t.venda_id
  cross join lateral interno.valores_titulo(t.id, h) x
  where t.cliente_id = p_cliente_id and t.loja_id = any (interno.rls_lojas_visiveis())
    and case coalesce(p_filtro, 'aberto')
          when 'aberto' then t.situacao = 'aberto'
          when 'vencidas' then t.situacao = 'aberto' and t.vencimento < h
          when 'quitadas' then t.situacao = 'quitado'
          else true end
  order by t.vencimento, t.parcela;
end
$$;
comment on function public.parcelas_cliente(uuid, text) is 'area=prazo; telas=H14,H15,D08; situacao=pronta; Parcelas com venda, vencimento, dias de atraso, valor, pago, multa, juros, total hoje e loja_id. Filtros: aberto, vencidas, quitadas, todas.';

create or replace function public.extrato_cliente(p_cliente_id uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_permissao(u.id, 'financeiro.receber_ver');
  return jsonb_build_object(
    'cliente', (select jsonb_build_object('id', c.id, 'nome', c.nome, 'telefone', c.telefone, 'documento', c.documento, 'limite', c.limite_prazo,
                'bloqueado', c.bloqueado_prazo) from public.clientes c where c.id = p_cliente_id),
    'compras', (select coalesce(jsonb_agg(jsonb_build_object('venda_id', v.id, 'loja_id', v.loja_id, 'tipo', v.tipo, 'numero', v.numero, 'data', v.finalizada_em, 'total', v.total,
                'cancelada', v.situacao = 'cancelada',
                'produtos', (select jsonb_agg(jsonb_build_object('descricao', i.descricao, 'quantidade', i.quantidade, 'preco_unitario', i.preco_unitario, 'total', i.total))
                             from public.venda_itens i where i.venda_id = v.id and not i.cancelado),
                'parcelas', (select jsonb_agg(jsonb_build_object('titulo_id', t.id, 'loja_id', t.loja_id, 'parcela', t.parcela, 'total_parcelas', t.total_parcelas, 'vencimento', t.vencimento,
                             'valor', t.valor, 'principal_aberto', t.principal_aberto, 'situacao', t.situacao, 'dias_atraso', x.dias_atraso,
                             'multa', x.multa, 'juros', x.juros, 'total_hoje', x.total) order by t.parcela)
                             from public.titulos t cross join lateral interno.valores_titulo(t.id) x where t.venda_id = v.id)
               ) order by v.finalizada_em), '[]')
               from public.vendas v where exists (select 1 from public.titulos t where t.venda_id = v.id and t.cliente_id = p_cliente_id)
                 and v.loja_id = any (interno.rls_lojas_visiveis())),
    'total_hoje', (select coalesce(sum(x.total), 0) from public.titulos t cross join lateral interno.valores_titulo(t.id) x
                   where t.cliente_id = p_cliente_id and t.situacao = 'aberto' and t.loja_id = any (interno.rls_lojas_visiveis())),
    'agora', public.agora());
end
$$;
comment on function public.extrato_cliente(uuid) is 'area=prazo; telas=H14; situacao=pronta; retorno=ExtratoCliente; Compras a prazo com produtos e parcelas (vencida com multa e juros) e o total em aberto hoje. Cada compra e cada parcela trazem loja_id. Também serve a aba Compras a prazo e a mensagem de cobrança.';

do $$ begin perform interno.aplicar_grants(); end $$;
