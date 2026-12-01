-- 0940 · loja_criar_pedido devolve também o que o servidor gravou: criado_em (hora do servidor), subtotal, descontos, taxa e os itens
-- (a E12 monta o resumo com isso, não com o carrinho do navegador). O retorno muda: a função antiga sai e a nova entra na mesma transação.
-- Corpo igual ao da 0930; a repetição por uuid_local devolve os mesmos campos do pedido já gravado.

-- Itens gravados do pedido (da venda aberta que reserva a Frente), na ordem em que entraram.
create or replace function interno.itens_pedido(p_venda uuid)
returns jsonb
language sql stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('produto_id', i.produto_id, 'codigo', i.codigo, 'descricao', i.descricao, 'unidade', i.unidade,
                                               'quantidade', i.quantidade, 'preco_unitario', i.preco_unitario, 'total', i.total)
                           order by i.criado_em, i.id), '[]'::jsonb)
  from public.venda_itens i where i.venda_id = p_venda and not i.cancelado
$$;

drop function if exists public.loja_criar_pedido(text, jsonb);

create or replace function public.loja_criar_pedido(p_loja text, p_pedido jsonb)
returns table (pedido_id uuid, codigo text, total numeric, mensagem_whatsapp text, whatsapp_loja text,
               criado_em timestamptz, subtotal numeric, desconto_promocao numeric, desconto_pix numeric, taxa_entrega numeric, itens jsonb)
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
      return query select ps.id, ps.codigo, ps.total, interno.mensagem_pedido(ps.id), (select lj.whatsapp from public.lojas lj where lj.id = ps.loja_id),
                          ps.criado_em, ps.subtotal, ps.desconto_promocao, ps.desconto_pix, ps.taxa_entrega, interno.itens_pedido(ps.venda_id)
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
  -- colaborador: pelo id guardado pela E15 (eco_colaborador_do_link) ou pelo link; validado aqui (ativo e da loja), senão fica sem
  if nullif(p_pedido ->> 'colaborador_id', '') is not null then
    begin
      select c.id into v_colab from public.colaboradores c where c.id = (p_pedido ->> 'colaborador_id')::uuid and c.loja_id = lid and c.ativo;
    exception when invalid_text_representation then v_colab := null;
    end;
  end if;
  if v_colab is null and nullif(p_pedido ->> 'colaborador', '') is not null then
    v_colab := interno.colaborador_do_link(lid, p_pedido ->> 'colaborador');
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
  return query select ps.id, ps.codigo, ps.total, interno.mensagem_pedido(ps.id), l.whatsapp,
                      ps.criado_em, ps.subtotal, ps.desconto_promocao, ps.desconto_pix, ps.taxa_entrega, interno.itens_pedido(ps.venda_id)
               from public.pedidos_site ps where ps.id = v_pid;
end
$$;
comment on function public.loja_criar_pedido(text, jsonb) is 'area=loja; telas=E08,E09,E10,E11,E12,E15; situacao=pronta; retorno=PedidoCriado; Público (anon): registra o pedido como venda aberta com reserva da Frente (P6). Valida 18+, WhatsApp, bairro, estoque; calcula 3 por 2, 5% no Pix e taxa no servidor; sem boleto (P7). Colaborador por colaborador_id (de eco_colaborador_do_link) ou pelo link (slug ou login), validado de novo aqui. Devolve código, a mensagem do WhatsApp e o que foi gravado: criado_em (hora do servidor), subtotal, descontos (3 por 2 e Pix), taxa de entrega e os itens (produto, quantidade, preço unitário e total).';


do $$ begin perform interno.aplicar_grants(); end $$;
