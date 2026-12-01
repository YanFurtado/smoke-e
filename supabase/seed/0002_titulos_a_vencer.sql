-- Dados de teste (BD-08), parte 2: vendas a prazo de hoje com parcela única a vencer nos próximos 30 dias,
-- para H13/H14 terem títulos em dia. Passa pelas RPCs reais no caixa aberto do Terminal 02 (abre um se não houver).
-- Roda depois de 0001_dados_teste.sql (scripts/db/semear.sh roda os arquivos em ordem).

set local app.seed = 'on';
select set_config('app.agora', '', true);

do $$
declare
  i int; lj record; term uuid; fixo uuid; cli uuid; vid uuid; prod uuid; total numeric; prazo uuid; n int := 0;
begin
  -- mais clientes com limite a prazo (os de perfil prazo já usam boa parte do limite)
  update public.clientes set limite_prazo = 800
  where id in (select c.id from public.clientes c where c.limite_prazo = 0 and not c.bloqueado and c.id in (select id from interno.dados_teste where tabela = 'clientes')
               order by c.nome limit 6);
  for i in 1..15 loop
    select l.id, l.codigo into lj from public.lojas l where l.codigo = case when i % 2 = 0 then 'LEM' else 'PNZ' end;
    select t.id, t.usuario_fixo_id into term, fixo from public.terminais t where t.loja_id = lj.id and t.numero = 2;
    if not exists (select 1 from public.caixas c where c.terminal_id = term and c.fechado_em is null) then
      insert into public.caixas (loja_id, terminal_id, usuario_id, aberto_por, fundo_troco) values (lj.id, term, fixo, fixo, 100);
    end if;
    -- supervisor da loja vende (tem venda.prazo e venda.prazo_cliente_vencido)
    perform set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = case lj.codigo when 'PNZ' then 'bruno' else 'sofia' end),
                       'role', 'authenticated')::text, true);
    select c.id into cli from public.clientes c
    where c.limite_prazo > 0 and not c.bloqueado and not c.bloqueado_prazo
      and c.limite_prazo - coalesce((select sum(t.principal_aberto) from public.titulos t where t.cliente_id = c.id and t.situacao = 'aberto'), 0) >= 80
    order by random() limit 1;
    continue when cli is null;
    select p.id into prod from public.produtos p join public.estoque_saldos s on s.produto_id = p.id and s.loja_id = lj.id and s.local = 'frente'
    where p.ativo and p.preco_venda between 15 and 70 and s.quantidade - interno.reservado(lj.id, p.id) >= 2 order by random() limit 1;
    vid := public.abrir_venda(term, 'dav');
    perform public.lancar_item(vid, prod, 1);
    perform public.definir_cliente_venda(vid, cli);
    select v.total into total from public.vendas v where v.id = vid;
    select f.id into prazo from public.formas_pagamento f where f.loja_id = lj.id and f.tipo = 'prazo';
    perform public.finalizar_venda(vid, jsonb_build_array(jsonb_build_object('forma_id', prazo, 'valor', total)), 0, 0,
      jsonb_build_object('parcelas', 1, 'primeiro_vencimento', public.hoje() + 2 + (i * 7) % 27));
    n := n + 1;
  end loop;
  raise notice 'títulos a vencer criados: %', n;
end $$;
