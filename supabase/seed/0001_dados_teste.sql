-- Dados de teste (BD-08). Rode com scripts/db/semear.sh (ele cria as tabelas temporárias seed_senhas e seed_pins antes).
-- Tudo o que é inserido aqui fica registrado em interno.dados_teste (app.seed = on) e sai com supabase/seed/limpar.sql.
-- As vendas passam pelas RPCs reais (abrir_venda, lancar_item, finalizar_venda…), com o relógio do servidor
-- (app.agora) andando de 01/08/2026 até agora: DAV em ordem de data nos dois terminais de cada loja.
-- Dados provisórios: produtos, clientes e valores são de exemplo; as lojas reais ainda não mandaram os dados (P3).

set local app.seed = 'on';
set local client_min_messages = notice;
select setseed(0.4242);

-- Recusa rodar duas vezes por cima.
do $$ begin
  if exists (select 1 from interno.dados_teste) then
    raise exception 'Já há dados de teste. Rode supabase/seed/limpar.sql antes.';
  end if;
end $$;

-- Ajudantes (só nesta sessão) --------------------------------------------------
create function pg_temp.em(p timestamptz) returns void language sql as $$ select set_config('app.agora', p::text, true) $$;
create function pg_temp.como(p_login text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select auth_id from public.usuarios where login = p_login), 'role', 'authenticated')::text, true)
$$;
create function pg_temp.ts(p_dia date, p_hora text) returns timestamptz language sql as $$ select (p_dia + p_hora::time) at time zone 'America/Recife' $$;
create function pg_temp.dv_cpf(b text) returns text language plpgsql as $$
declare s int; r1 int; r2 int; i int;
begin
  s := 0; for i in 1..9 loop s := s + substr(b, i, 1)::int * (11 - i); end loop; r1 := (s * 10) % 11 % 10;
  s := 0; for i in 1..9 loop s := s + substr(b, i, 1)::int * (12 - i); end loop; s := s + r1 * 2; r2 := (s * 10) % 11 % 10;
  return b || r1 || r2;
end $$;
create function pg_temp.dv_cnpj(b text) returns text language plpgsql as $$
declare p1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2]; p2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2]; s int; r1 int; r2 int; i int;
begin
  s := 0; for i in 1..12 loop s := s + substr(b, i, 1)::int * p1[i]; end loop; r1 := case when s % 11 < 2 then 0 else 11 - s % 11 end;
  s := 0; for i in 1..12 loop s := s + substr(b, i, 1)::int * p2[i]; end loop; s := s + r1 * 2; r2 := case when s % 11 < 2 then 0 else 11 - s % 11 end;
  return b || r1 || r2;
end $$;
create function pg_temp.ean(b text) returns text language plpgsql as $$
declare s int := 0; i int;
begin
  for i in 1..12 loop s := s + substr(b, i, 1)::int * (case when i % 2 = 0 then 3 else 1 end); end loop;
  return b || ((10 - s % 10) % 10);
end $$;

-- Usuários de teste ------------------------------------------------------------
-- auth_id: a conta do Auth com esse e-mail, se já existir; senão um id reservado (scripts/db/usuarios-teste.mjs --criar-no-auth liga depois).
insert into public.usuarios (auth_id, nome, login, email, perfil_id, loja_id, senha_hash)
select coalesce((select au.id from auth.users au where lower(au.email) = u.login || '@teste.smokehouse.local'), gen_random_uuid()),
       u.nome, u.login, u.login || '@teste.smokehouse.local', (select id from public.perfis where nome = u.perfil),
       (select id from public.lojas where codigo = u.loja), extensions.crypt(s.senha, extensions.gen_salt('bf'))
from (values
  ('admin.teste', 'Admin Teste', 'Administrador', null),
  ('gerente', 'Gerente Teste', 'Gerente', null),
  ('arthur', 'Arthur', 'Operador de caixa', 'PNZ'),
  ('ana', 'Ana', 'Operador de caixa', 'PNZ'),
  ('bruno', 'Bruno', 'Supervisor de caixa', 'PNZ'),
  ('faturista', 'Fátima', 'Faturista', 'PNZ'),
  ('beatriz', 'Beatriz', 'Operador de caixa', 'LEM'),
  ('diego', 'Diego', 'Operador de caixa', 'LEM'),
  ('sofia', 'Sofia', 'Supervisor de caixa', 'LEM')
) as u(login, nome, perfil, loja)
join seed_senhas s on s.login = u.login;

update public.usuarios set terminal_fixo_id = t.id
from public.terminais t join public.lojas l on l.id = t.loja_id
where (usuarios.login, l.codigo, t.numero) in (('arthur', 'PNZ', 1), ('ana', 'PNZ', 2), ('beatriz', 'LEM', 1), ('diego', 'LEM', 2));
update public.terminais t set usuario_fixo_id = u.id from public.usuarios u where u.terminal_fixo_id = t.id;

-- Cadastros --------------------------------------------------------------------
insert into public.categorias (nome, ncm_sugerido, cest_sugerido, cfop_padrao, csosn_padrao, ordem, visivel_site) values
  ('Sedas', '48131000', null, '5102', '102', 1, true),
  ('Piteiras', '48139000', null, '5102', '102', 2, true),
  ('Isqueiros', '96131000', null, '5102', '102', 3, true),
  ('Acessórios', '96149000', null, '5102', '102', 4, true),
  ('Tattoo Supply', '90189099', null, '5102', '102', 5, true),
  ('Vinhos', '22042100', null, '5102', '102', 6, true),
  ('Presentes', '96149000', null, '5102', '102', 7, true),
  ('Atacado', '48131000', null, '5102', '102', 8, true),
  ('Cigarros', '24022000', '0400100', '5405', '500', 9, false),
  ('Charutos e cigarrilhas', '24021000', '0400200', '5405', '500', 10, false),
  ('Fumo e essências', '24031990', '0400300', '5405', '500', 11, false),
  ('Narguilé', '96142000', null, '5102', '102', 12, true);

insert into public.marcas (nome)
select distinct m from unnest(array['Zomo','Aleda','Papelito','Bem Bolado','OCB','Smoking','Lion Rolling Circus','Raw','Pure Hemp','Clipper','Zippo',
  'Squadafum','Linha Tattoo','Vinhos selecionados','Smoke House','Incensos','Outras marcas','Marlboro','Dunhill','Lucky Strike','Dona Flor','Café Creme','Hi-Fi']) m;

insert into public.fornecedores (razao_social, cnpj, contato, telefone, email, cidade, uf) values
  ('Distribuidora Sedas do Vale Ltda (teste)', pg_temp.dv_cnpj('112223330001'), 'Marcos', '87988880001', 'pedidos@sedasdovale.teste', 'Petrolina', 'PE'),
  ('Tabacos Nordeste Comércio (teste)', pg_temp.dv_cnpj('445556660001'), 'Rita', '81977770002', 'vendas@tabacosne.teste', 'Recife', 'PE'),
  ('Oeste Baiano Acessórios ME (teste)', pg_temp.dv_cnpj('778889990001'), 'Paulo', '77966660003', 'contato@oestebaiano.teste', 'Barreiras', 'BA');

-- Produtos (P5: tabaco com CSOSN 500, CFOP 5405 e CEST; acessórios CSOSN 102, CFOP 5102). cClassTrib/CST IBS-CBS de exemplo.
do $$
declare
  r record; pid uuid; i int := 0; c public.categorias;
begin
  perform pg_temp.em(pg_temp.ts('2026-07-31', '09:00'));
  perform pg_temp.como('admin.teste');
  for r in select * from (values
    ('Sedas','Zomo','Seda Zomo King Size Brown',5.00,true,true), ('Sedas','Zomo','Seda Zomo King Size Rosa',5.00,true,false),
    ('Sedas','Aleda','Seda Aleda KS Clássica Vermelha',6.00,false,false), ('Sedas','Papelito','Seda Papelito King Size Brown Large',7.00,true,false),
    ('Sedas','Papelito','Papelito Marrom c/ Piteira + Bandeja',15.00,false,true), ('Sedas','Bem Bolado','Seda Bem Bolado KS Large Hemp',8.00,true,false),
    ('Sedas','OCB','OCB King Size Slim Premium',8.00,true,true), ('Sedas','OCB','OCB King Size Slim Ultimate',10.00,false,false),
    ('Sedas','Smoking','Seda Smoking King Size Deluxe',8.00,false,false), ('Sedas','Lion Rolling Circus','Lion Rolling Circus KS Alfafa',9.00,false,false),
    ('Sedas','Raw','Seda Raw King Size Classic',10.00,true,true), ('Sedas','Raw','Seda Raw KS Slim Organic Hemp',12.00,false,false),
    ('Sedas','Pure Hemp','Seda Pure Hemp King Size',9.00,false,false),
    ('Atacado','Zomo','Caixa c/50 Seda Zomo KS Brown',120.00,false,false), ('Atacado','Zomo','Caixa c/50 Seda Zomo KS Branca',100.00,false,false),
    ('Atacado','Zomo','Caixa c/25 Seda Zomo Monster KS',50.00,false,false), ('Atacado','Zomo','Caixa c/25 Seda Zomo Mini Brown',40.00,false,false),
    ('Piteiras','Squadafum','Piteira de vidro 6 mm',25.00,false,false), ('Piteiras','Bem Bolado','Piteira de papel Large bloco c/50',6.00,false,false),
    ('Isqueiros','Clipper','Isqueiro Clipper Grande',18.00,false,true), ('Isqueiros','Zippo','Isqueiro Zippo Clássico',289.00,false,true),
    ('Isqueiros','Smoking','Isqueiro maçarico Smoking',45.00,false,false),
    ('Acessórios','Squadafum','Dichavador de metal 4 partes 55 mm',79.00,false,true), ('Acessórios','Raw','Bandeja Raw média',69.00,false,false),
    ('Acessórios','Outras marcas','Bolador King Size 110 mm',15.00,false,false), ('Acessórios','Outras marcas','Pote hermético de vidro 120 ml',29.00,false,false),
    ('Tattoo Supply','Linha Tattoo','Cartucho tattoo RL caixa c/20',89.00,false,false), ('Tattoo Supply','Linha Tattoo','Pele artificial para treino',29.00,false,false),
    ('Tattoo Supply','Linha Tattoo','Filme protetor pós-tattoo 15 cm x 2 m',49.00,false,false), ('Tattoo Supply','Linha Tattoo','Pomada cicatrizante 50 g',35.00,false,false),
    ('Vinhos','Vinhos selecionados','Vinho tinto seco 750 ml',59.00,false,false), ('Vinhos','Vinhos selecionados','Vinho branco suave 750 ml',49.00,false,false),
    ('Presentes','Smoke House','Kit presente Smoke House',99.00,false,true), ('Presentes','Incensos','Incenso Massala sortido 15 varetas',12.00,false,false),
    ('Cigarros','Marlboro','Cigarro Marlboro Red maço 20',13.00,false,false), ('Cigarros','Dunhill','Cigarro Dunhill Carlton maço 20',12.50,false,false),
    ('Cigarros','Lucky Strike','Cigarro Lucky Strike maço 20',11.00,false,false),
    ('Charutos e cigarrilhas','Dona Flor','Charuto Dona Flor Corona',25.00,false,false), ('Charutos e cigarrilhas','Café Creme','Cigarrilha Café Creme caixa c/10',32.00,false,false),
    ('Fumo e essências','Hi-Fi','Fumo para cachimbo Hi-Fi 50 g',45.00,false,false), ('Fumo e essências','Zomo','Essência Zomo 50 g Menta',18.00,false,false),
    ('Narguilé','Outras marcas','Narguilé médio completo',189.00,false,false), ('Narguilé','Outras marcas','Carvão de coco 1 kg',22.00,false,false)
  ) as t(cat, marca, descricao, preco, promo, destaque) loop
    i := i + 1;
    select * into c from public.categorias where nome = r.cat;
    pid := public.salvar_produto(null, jsonb_build_object(
      'descricao', r.descricao, 'codigo_barras', pg_temp.ean('2' || lpad((100000000 + i * 7919)::text, 11, '0')),
      'categoria_id', c.id, 'marca_id', (select id from public.marcas where nome = r.marca),
      'fornecedor_id', (select id from public.fornecedores order by razao_social offset (i % 3) limit 1),
      'unidade', case when r.cat = 'Atacado' then 'CX' when r.descricao like 'Kit%' then 'KIT' else 'UN' end,
      'custo', round(r.preco * 0.55, 2), 'preco_venda', r.preco,
      'preco_atacado', case when r.cat = 'Sedas' then round(r.preco * 0.85, 2) end, 'qtd_min_atacado', case when r.cat = 'Sedas' then 10 end,
      'desconto_max_pct', 0, 'ncm', c.ncm_sugerido, 'cest', c.cest_sugerido, 'cfop', c.cfop_padrao, 'csosn', c.csosn_padrao, 'origem', 0,
      'cclass_trib', '000001', 'cst_ibscbs', '000', 'visivel_site', c.visivel_site, 'site_promocao', r.promo, 'site_destaque', r.destaque));
    -- estoque inicial nas duas lojas (Frente e Fundo), mínimos por local
    perform interno.mover_estoque(l.id, pid, 'frente', case when r.preco > 150 then 6 else 25 + (i * 7) % 30 end, 'estoque_inicial', 'Estoque inicial', null,
                                  'produtos', pid, null, null, (select id from public.usuarios where login = 'admin.teste'), round(r.preco * 0.55, 2))
    from public.lojas l;
    perform interno.mover_estoque(l.id, pid, 'fundo', case when r.preco > 150 then 10 else 60 + (i * 11) % 60 end, 'estoque_inicial', 'Estoque inicial', null,
                                  'produtos', pid, null, null, (select id from public.usuarios where login = 'admin.teste'), round(r.preco * 0.55, 2))
    from public.lojas l;
    update public.estoque_saldos set minimo = case local when 'frente' then case when r.preco > 150 then 2 else 6 end else 10 end where produto_id = pid;
  end loop;
end $$;

-- Clientes com perfis de compra para as etiquetas ---------------------------------
create temp table seed_clientes (id uuid primary key, perfil text, desde date, ate date);
do $$
declare
  nomes text[] := array['Mariana Souza','Pedro Henrique Lima','Juliana Alves','Rafael Costa','Camila Ribeiro','Lucas Martins','Fernanda Rocha',
    'Gabriel Santos','Patrícia Gomes','Thiago Barbosa','Aline Ferreira','Bruno Carvalho','Larissa Mendes','Diego Araújo','Natália Pires',
    'Rodrigo Teixeira','Vanessa Moura','Felipe Cardoso','Bianca Nunes','Gustavo Freitas','Renata Dias','Leonardo Batista','Carolina Lopes',
    'Matheus Correia','Isabela Pinto','Vinícius Ramos','Tatiane Azevedo','André Monteiro','Priscila Duarte','Eduardo Vieira','Sabrina Castro',
    'Marcelo Fonseca','Débora Cunha','Ricardo Moreira','Letícia Farias','Fábio Nogueira','Jéssica Tavares','Alexandre Reis','Daniela Melo',
    'Caio Andrade','Paula Siqueira','Henrique Brito','Michele Prado','Otávio Leal','Kelly Sampaio','Samuel Rezende','Bruna Aguiar','Igor Peixoto'];
  perfis text[] := array['vip','vip','vip','recorrente','recorrente','recorrente','recorrente','sumido','sumido','sumido','sumido','sumido',
    'inativo','inativo','inativo','inativo','inativo','novo','novo','novo','novo','novo','prazo','prazo','prazo','prazo','prazo','prazo',
    'aniversario','aniversario','aniversario'];
  i int; cid uuid; pf text; criado date; nasc date; desde date; ate date;
begin
  for i in 1..array_length(nomes, 1) loop
    pf := coalesce(perfis[i], 'regular');
    criado := case when pf = 'novo' then date '2026-11-02' + (i % 20) else date '2026-06-01' + (i * 3) % 55 end;
    nasc := case when pf = 'aniversario' then (date '1990-12-01' + (i % 5)) - make_interval(years => i % 15)
                 else date '1975-01-15' + (i * 197) % 9000 end;
    perform pg_temp.em(pg_temp.ts(criado, '10:00'));
    insert into public.clientes (nome, documento, telefone, email, nascimento, cidade, uf, aceita_ofertas, limite_prazo, loja_cadastro_id)
    values (nomes[i], case when i % 3 <> 0 then pg_temp.dv_cpf(lpad((123456000 + i * 4111)::text, 9, '0')) end,
            case when i % 2 = 0 then '87' else '77' end || '9' || lpad((81000000 + i * 1373)::text, 8, '0'),
            case when i % 4 = 0 then lower(split_part(nomes[i], ' ', 1)) || '@exemplo.teste' end, nasc,
            case when i % 2 = 0 then 'Petrolina' else 'Luís Eduardo Magalhães' end, case when i % 2 = 0 then 'PE' else 'BA' end,
            i % 3 = 0, case when pf = 'prazo' then 500 + (i % 4) * 250 else 0 end,
            (select id from public.lojas where codigo = case when i % 2 = 0 then 'PNZ' else 'LEM' end))
    returning id into cid;
    desde := criado;
    ate := case pf when 'sumido' then date '2026-10-22' when 'inativo' then date '2026-09-15' else date '2026-12-31' end;
    insert into seed_clientes values (cid, pf, desde, ate);
  end loop;
  update public.clientes set bloqueado = true, observacao = 'Cliente de teste bloqueado' where id = (select id from seed_clientes where perfil = 'regular' limit 1);
  update public.clientes set sempre_vip = true, observacao = 'Prefere sedas brown' where id = (select id from seed_clientes where perfil = 'regular' offset 1 limit 1);
end $$;

-- Simulação das vendas, dia a dia ----------------------------------------------
do $$
declare
  d date;
  fim date := (now() at time zone 'America/Recife')::date;
  agora_real time := (now() at time zone 'America/Recife')::time;
  lj record; vt record; cx record; it record;
  n int; k int; q int; vid uuid; pid uuid; total numeric; forma record; pag jsonb; cli uuid; disp numeric; r record;
  v_tipo text; nvendas int := 0;
begin
  for d in select generate_series(date '2026-08-01', fim, interval '1 day')::date loop
    for lj in select l.id, l.codigo from public.lojas l order by l.codigo loop
      -- reposição de manhã: fundo → frente e compra no fundo
      perform pg_temp.em(pg_temp.ts(d, '07:50'));
      perform pg_temp.como('gerente');
      if exists (select 1 from public.estoque_saldos f join public.estoque_saldos b on b.produto_id = f.produto_id and b.loja_id = f.loja_id and b.local = 'fundo'
                 where f.loja_id = lj.id and f.local = 'frente' and f.quantidade < f.minimo + 4 and b.quantidade >= 12) then
        perform public.estoque_transferir(lj.id, 'fundo', 'frente', (
          select jsonb_agg(jsonb_build_object('produto_id', f.produto_id, 'quantidade', least(b.quantidade - 2, 20)))
          from public.estoque_saldos f join public.estoque_saldos b on b.produto_id = f.produto_id and b.loja_id = f.loja_id and b.local = 'fundo'
          where f.loja_id = lj.id and f.local = 'frente' and f.quantidade < f.minimo + 4 and b.quantidade >= 12), 'Reposição da manhã');
      end if;
      for r in select s.produto_id from public.estoque_saldos s where s.loja_id = lj.id and s.local = 'fundo' and s.quantidade < 12 loop
        perform public.estoque_entrada(lj.id, r.produto_id, 'fundo', 48, 'compra_sem_nota', null, null);
      end loop;

      -- abre os dois caixas às 08:00
      for vt in select t.id, t.usuario_fixo_id from public.terminais t where t.loja_id = lj.id order by t.numero loop
        insert into public.caixas (loja_id, terminal_id, usuario_id, aberto_por, aberto_em, fundo_troco)
        values (lj.id, vt.id, vt.usuario_fixo_id, vt.usuario_fixo_id, pg_temp.ts(d, '08:0' || (random() * 9)::int), 100);
      end loop;

      -- vendas do dia nos dois terminais, em ordem de hora (DAV em ordem de data)
      for vt in
        select t.id as terminal_id, t.usuario_fixo_id, u.login, pg_temp.ts(d, '08:10') + make_interval(mins => (random() * 790)::int) as quando
        from public.terminais t join public.usuarios u on u.id = t.usuario_fixo_id
        cross join generate_series(1, 3 + (random() * 4)::int + case when extract(dow from d) in (5, 6) then 3 else 0 end)
        where t.loja_id = lj.id
        order by 4
      loop
        continue when d = fim and (vt.quando at time zone 'America/Recife')::time > agora_real - interval '10 minutes';
        perform pg_temp.em(vt.quando);
        perform pg_temp.como(vt.login);
        v_tipo := case when random() < 0.2 then 'nfce' else 'dav' end;
        vid := public.abrir_venda(vt.terminal_id, v_tipo);
        -- cliente: 45% identificados (VIP e recorrentes têm compras forçadas mais abaixo)
        cli := null;
        if random() < 0.18 then
          select sc.id into cli from seed_clientes sc join public.clientes c on c.id = sc.id
          where not c.bloqueado and d between sc.desde and sc.ate and sc.perfil not in ('vip', 'recorrente')
          order by random() * case when sc.perfil = 'prazo' then 0.3 else 1 end limit 1;
        end if;
        -- itens
        k := 1 + (random() * 2.4)::int;
        for it in select p.id, p.preco_venda from public.produtos p
                  join public.estoque_saldos s on s.produto_id = p.id and s.loja_id = lj.id and s.local = 'frente'
                  where p.ativo and s.quantidade - interno.reservado(lj.id, p.id) >= 3 and p.preco_venda < 150
                  order by random() limit k loop
          q := case when random() < 0.25 then 2 else 1 end;
          begin
            perform public.lancar_item(vid, it.id, q);
          exception when others then null;
          end;
        end loop;
        if not exists (select 1 from public.venda_itens where venda_id = vid and not cancelado) then
          perform public.cancelar_venda_aberta(vid);
          continue;
        end if;
        if cli is not null then perform public.definir_cliente_venda(vid, cli); end if;
        select v.total into total from public.vendas v where v.id = vid;
        -- forma de pagamento
        disp := random();
        if cli is not null and (select limite_prazo from public.clientes where id = cli) > 0 and disp < 0.75
           and (select coalesce(sum(principal_aberto), 0) from public.titulos where cliente_id = cli and situacao = 'aberto') + total
               <= (select limite_prazo from public.clientes where id = cli)
           and not exists (select 1 from public.titulos where cliente_id = cli and situacao = 'aberto' and vencimento < d) then
          select id into forma from public.formas_pagamento where loja_id = lj.id and tipo = 'prazo';
          begin
            perform public.finalizar_venda(vid, jsonb_build_array(jsonb_build_object('forma_id', forma.id, 'valor', total)), 0, 0,
              jsonb_build_object('parcelas', 1 + (random() * 2)::int, 'primeiro_vencimento', d + 30));
            update public.vendas set situacao = 'finalizada' where id = vid and situacao = 'aguardando_autorizacao';   -- P15: como se a SEFAZ já tivesse autorizado
            nvendas := nvendas + 1;
            continue;
          exception when others then
            raise notice 'prazo recusado em %: %', d, sqlerrm;
          end;
        end if;
        select f.id, f.tipo into forma from public.formas_pagamento f
        where f.loja_id = lj.id and f.tipo = case when disp < 0.35 then 'dinheiro' when disp < 0.65 then 'pix' when disp < 0.82 then 'debito' else 'credito' end;
        pag := jsonb_build_array(jsonb_build_object('forma_id', forma.id,
                 'valor', case when forma.tipo = 'dinheiro' then ceil(total / 10) * 10 else total end));
        perform public.finalizar_venda(vid, pag);
        update public.vendas set situacao = 'finalizada' where id = vid and situacao = 'aguardando_autorizacao';   -- P15: NFC-e fica aguardando; no seed a SEFAZ já autorizou
        nvendas := nvendas + 1;
        -- 2% canceladas depois de finalizadas (supervisor)
        if random() < 0.02 then
          perform pg_temp.em(vt.quando + interval '4 minutes');
          perform pg_temp.como(case lj.codigo when 'PNZ' then 'bruno' else 'sofia' end);
          perform public.cancelar_venda_finalizada(vid, 'cliente_desistiu', null, null);
        end if;
      end loop;

      -- VIP e recorrentes (forçados) na PNZ, Terminal 01
      if lj.codigo = 'PNZ' and (d in (date '2026-11-10', date '2026-11-25') or (d >= date '2026-10-26' and extract(dow from d) = 2)) and d < fim then
        for cli in select sc.id from seed_clientes sc
                   where (sc.perfil = 'vip' and d in (date '2026-11-10', date '2026-11-25')) or (sc.perfil = 'recorrente' and extract(dow from d) = 2) loop
          perform pg_temp.em(pg_temp.ts(d, '19:30') + make_interval(mins => (random() * 60)::int));
          perform pg_temp.como('arthur');
          vid := public.abrir_venda((select id from public.terminais where loja_id = lj.id and numero = 1), 'dav');
          for it in select p.id from public.produtos p join public.estoque_saldos s on s.produto_id = p.id and s.loja_id = lj.id and s.local = 'frente'
                    where p.ativo and s.quantidade - interno.reservado(lj.id, p.id) >= 2
                      and (case when (select perfil from seed_clientes where id = cli) = 'vip' then p.preco_venda >= 89 else p.preco_venda < 20 end)
                    order by p.preco_venda desc limit 2 loop
            begin
              perform public.lancar_item(vid, it.id, case when (select perfil from seed_clientes where id = cli) = 'vip' then 2 else 1 end);
            exception when others then null;
            end;
          end loop;
          if not exists (select 1 from public.venda_itens where venda_id = vid and not cancelado) then
            perform public.cancelar_venda_aberta(vid); continue;
          end if;
          perform public.definir_cliente_venda(vid, cli);
          select v.total into total from public.vendas v where v.id = vid;
          perform public.finalizar_venda(vid, jsonb_build_array(jsonb_build_object('forma_id',
            (select id from public.formas_pagamento where loja_id = lj.id and tipo = 'pix'), 'valor', total)));
          nvendas := nvendas + 1;
        end loop;
      end if;

      -- sangria no fim da tarde e fechamento às 22:00 (hoje os caixas ficam abertos)
      for cx in select c.id, c.terminal_id, u.login from public.caixas c join public.usuarios u on u.id = c.usuario_id
                where c.loja_id = lj.id and c.fechado_em is null loop
        if d < fim or agora_real > time '18:10' then
          perform pg_temp.em(pg_temp.ts(d, '18:00'));
          perform pg_temp.como(cx.login);
          if (public.resumo_caixa(cx.id) ->> 'dinheiro_gaveta')::numeric > 350 then
            perform public.sangria(cx.id, 250, 'Depósito no banco');
          end if;
        end if;
        if d < fim then
          perform interno.fechar_caixa(cx.id, pg_temp.ts(d, '22:00'), false, (select usuario_id from public.caixas where id = cx.id), null);
        end if;
      end loop;
    end loop;
  end loop;
  raise notice 'vendas finalizadas: %', nvendas;
end $$;

-- E-commerce: colaboradores, pedidos do site, agenda, tarefas e despesas ----------
insert into public.colaboradores (loja_id, usuario_id, nome, slug, pin_hash, meta_mensal, cor)
select (select id from public.lojas where codigo = c.loja), null, c.nome, c.slug, extensions.crypt(p.pin, extensions.gen_salt('bf')), 2500, c.cor
from (values ('carla', 'Carla', 'PNZ', null), ('joao', 'João', 'PNZ', 'y'), ('bia', 'Bia', 'LEM', 'p')) as c(slug, nome, loja, cor)
join seed_pins p on p.slug = c.slug;

do $$
declare
  d date; r record; ped record; i int := 0; prods jsonb; fim date := (now() at time zone 'America/Recife')::date; lj text; col record;
begin
  for d in select generate_series(fim - 12, fim, interval '1 day')::date loop
    for lj in select unnest(array['PNZ', 'LEM']) loop
      i := i + 1;
      perform pg_temp.em(pg_temp.ts(d, '11:00') + make_interval(mins => (i * 37) % 300));
      continue when d = fim and (now() at time zone 'America/Recife')::time < time '11:00' + make_interval(mins => (i * 37) % 300) + interval '10 minutes';
      select jsonb_agg(jsonb_build_object('produto_id', x.id, 'quantidade', 1 + (i % 3))) into prods from (
        select p.id from public.produtos p join public.estoque_saldos s on s.produto_id = p.id and s.local = 'frente'
          and s.loja_id = (select id from public.lojas where codigo = lj)
        where p.visivel_site and p.ativo and s.quantidade - interno.reservado(s.loja_id, p.id) > 5 and p.preco_venda < 100
        order by random() limit 1 + i % 3) x;
      select * into col from public.colaboradores c where c.loja_id = (select id from public.lojas where codigo = lj) order by random() limit 1;
      select * into ped from public.loja_criar_pedido(lj, jsonb_build_object(
        'itens', prods,
        'cliente', jsonb_build_object('nome', 'Cliente Site ' || i || ' Teste', 'whatsapp', case lj when 'PNZ' then '879900000' else '779900000' end || lpad((10 + i)::text, 2, '0'),
                                      'nascimento', '1995-03-' || lpad((1 + i % 27)::text, 2, '0')),
        'entrega', case when lj = 'PNZ' and i % 2 = 0 then jsonb_build_object('tipo', 'entrega', 'bairro', 'Centro', 'rua', 'Rua de exemplo', 'numero', (10 + i)::text)
                        else jsonb_build_object('tipo', 'retirada', 'horario', 'O quanto antes') end,
        'pagamento', jsonb_build_object('forma', (array['pix','pix','credito','debito','dinheiro'])[1 + i % 5], 'parcelas', 1),
        'colaborador', case when i % 3 <> 0 then col.slug end));
      if d < fim - 1 then
        perform interno.mudar_situacao_pedido(ped.pedido_id, 'confirmado', null, col.id);
        if i % 9 = 0 then
          perform interno.mudar_situacao_pedido(ped.pedido_id, 'cancelado', null, col.id, 'Cliente não respondeu (teste)');
        else
          perform interno.mudar_situacao_pedido(ped.pedido_id, 'separado', null, col.id);
          perform interno.mudar_situacao_pedido(ped.pedido_id,
            case when (select tipo_entrega from public.pedidos_site where id = ped.pedido_id) = 'entrega' then 'a_caminho' else 'pronto' end, null, col.id);
          perform interno.mudar_situacao_pedido(ped.pedido_id, 'concluido', null, col.id);
        end if;
      elsif i % 2 = 0 then
        perform interno.mudar_situacao_pedido(ped.pedido_id, 'confirmado', null, col.id);
      end if;
    end loop;
  end loop;
end $$;

-- Numeração em ordem de data (as compras forçadas e os pedidos do site entram fora da ordem do laço): DAV por loja, NFC-e por série.
do $$
begin
  create temp table seed_renum on commit drop as
    select v.id, row_number() over (partition by v.loja_id, v.tipo, v.serie order by v.finalizada_em, v.numero) as novo
    from public.vendas v where v.numero is not null;
  update public.vendas v set numero = -r.novo from seed_renum r where r.id = v.id;
  update public.vendas set numero = -numero where numero < 0;
  update public.nfce n set numero = -v.numero from public.vendas v where v.id = n.venda_id;
  update public.nfce set numero = -numero where numero < 0;
  update public.estoque_movimentos m set documento = regexp_replace(m.documento, '^(DAV |NFC-e [0-9]+/)[0-9]+', '\1' || v.numero)
  from public.vendas v where m.origem_tabela = 'vendas' and m.origem_id = v.id and m.documento is not null;
  update public.credito_movimentos m set documento = regexp_replace(m.documento, '^(DAV |NFC-e [0-9]+/)[0-9]+', '\1' || v.numero)
  from public.vendas v where m.venda_id = v.id and m.documento is not null;
  update public.numeracoes nu set ultimo = coalesce((select max(v.numero) from public.vendas v
    where v.loja_id = nu.loja_id and v.tipo = nu.tipo and v.serie = nu.serie), 0) where nu.tipo in ('dav', 'nfce');
end $$;

-- NFC-e de teste: marcadas como autorizadas em homologação, com chave fictícia (começa com 99).
update public.nfce set situacao = 'autorizada', ambiente = 2, tp_emis = 1, dh_emi = criado_em,
  chave = '99' || lpad(serie::text, 3, '0') || lpad(numero::text, 9, '0') || lpad((abs(hashtext(id::text)) % 1000000000000000000)::text, 30, '0'),
  protocolo = '9' || lpad(numero::text, 14, '0'), xmotivo = 'Autorizado o uso da NF-e (teste)'
where id in (select id from interno.dados_teste where tabela = 'nfce') or venda_id in (select id from interno.dados_teste where tabela = 'vendas');

-- Baixas: parte dos títulos vencidos foi paga (inteira ou parcial); o resto fica vencido. Os que vencem depois de hoje ficam em dia.
do $$
declare
  t record; dia date; forma uuid; s jsonb; valor numeric; v_tipo text; fim date := (now() at time zone 'America/Recife')::date;
begin
  for t in select ti.id, ti.loja_id, ti.vencimento, ti.cliente_id from public.titulos ti where ti.situacao = 'aberto' and ti.vencimento < fim - 3
           order by ti.vencimento loop
    continue when random() > 0.6;
    dia := least(t.vencimento + (random() * 12)::int, fim - 1);
    perform pg_temp.em(pg_temp.ts(dia, '15:00'));
    perform pg_temp.como('faturista');
    if (select loja_id from public.usuarios where login = 'faturista') <> t.loja_id then perform pg_temp.como('gerente'); end if;
    s := public.simular_baixa(array[t.id]);
    valor := (s ->> 'total_devido')::numeric;
    if random() < 0.15 then valor := round(valor * 0.6, 2); end if;
    v_tipo := case when random() < 0.5 then 'dinheiro' else 'pix' end;
    select id into forma from public.formas_pagamento where loja_id = t.loja_id and tipo = v_tipo;
    perform public.dar_baixa(array[t.id], valor, jsonb_build_array(jsonb_build_object('forma_id', forma, 'valor', valor)));
  end loop;
end $$;

-- Crédito do cliente, transferência desfeita e chamados ------------------------
do $$
declare
  tr uuid; pnz uuid := (select id from public.lojas where codigo = 'PNZ'); prod uuid;
begin
  perform pg_temp.em(now() - interval '2 days');
  perform pg_temp.como('admin.teste');
  perform public.ajustar_credito_cliente(id, 'adicionar', 40, 'Cortesia (teste)') from seed_clientes where perfil = 'regular' offset 2 limit 2;
  select produto_id into prod from public.estoque_saldos where loja_id = pnz and local = 'fundo' and quantidade > 20 order by produto_id limit 1;
  tr := public.estoque_transferir(pnz, 'fundo', 'frente', jsonb_build_array(jsonb_build_object('produto_id', prod, 'quantidade', 5)), 'Transferência errada (teste)');
  perform public.estoque_desfazer_transferencia(tr, null, 'Lançada no produto errado');
  perform pg_temp.como('arthur');
  perform public.abrir_chamado('Estoque', 'Repor sedas brown na frente', 'Acabou no balcão', (select id from public.usuarios where login = 'bruno'));
  perform pg_temp.como('bruno');
  perform public.abrir_chamado('Equipamento', 'Impressora do Terminal 02 falhando', null, null, (select id from public.perfis where codigo = 'gerente'));
end $$;

do $$
declare
  fim date := (now() at time zone 'America/Recife')::date; m date := date_trunc('month', (now() at time zone 'America/Recife')::date)::date; d date;
begin
  perform pg_temp.em(now() - interval '1 hour');
  insert into public.contas_pagar (loja_id, descricao, categoria, valor, vencimento, situacao, pago_valor, pago_em)
  select (select id from public.lojas where codigo = x.loja), x.descricao, x.categoria, x.valor, m + x.dia, case when x.paga then 'paga' else 'aberta' end,
         case when x.paga then x.valor else 0 end, case when x.paga then now() end
  from (values ('PNZ', 'Aluguel da loja (teste)', 'Aluguel', 3500, 9, true), ('LEM', 'Aluguel da loja (teste)', 'Aluguel', 3200, 9, true),
               ('PNZ', 'Energia (teste)', 'Energia', 640, 14, false), ('LEM', 'Energia (teste)', 'Energia', 580, 14, false),
               ('PNZ', 'Internet e sistema (teste)', 'Internet', 189, 19, false), ('PNZ', 'Tráfego pago (teste)', 'Marketing', 1076, 24, false),
               ('PNZ', 'Material de limpeza (teste)', 'Manutenção', 86, 1, true), ('LEM', 'Reposição Tattoo Supply (teste)', 'Fornecedor', 1780, 11, false),
               ('PNZ', 'Aluguel da loja (teste)', 'Aluguel', 3500, 39, false), ('LEM', 'Aluguel da loja (teste)', 'Aluguel', 3200, 39, false)
  ) as x(loja, descricao, categoria, valor, dia, paga);
  for d in select generate_series(m, m + 40, interval '1 day')::date loop
    if extract(dow from d) = 1 then
      insert into public.agenda_eventos (loja_id, titulo, tipo, data, hora, responsavel) values (null, 'Reunião de equipe (teste)', 'reuniao', d, '08:30', 'Todos');
    end if;
  end loop;
  insert into public.agenda_eventos (loja_id, titulo, tipo, data, hora, responsavel) values
    ((select id from public.lojas where codigo = 'PNZ'), 'Captação de conteúdo (teste)', 'captacao', fim + 3, '10:00', 'Equipe PNZ'),
    ((select id from public.lojas where codigo = 'LEM'), 'Entrega do distribuidor (teste)', 'fornecedor', fim + 2, '14:00', 'Bia'),
    (null, 'Pagamento de comissões (teste)', 'pagamento', (date_trunc('month', fim) + interval '1 month - 1 day')::date, '17:00', 'Donos');
  insert into public.tarefas (colaborador_id, texto, feita)
  select c.id, t.texto, t.feita from public.colaboradores c
  join (values ('carla', 'Conferir validade das pomadas (teste)', false), ('carla', 'Repor vitrine de isqueiros (teste)', true),
               ('joao', 'Receber o distribuidor de sedas (teste)', false), ('bia', 'Fotografar a seleção de vinhos (teste)', false)) as t(slug, texto, feita)
    on t.slug = c.slug;
end $$;

-- Etiquetas com a data de hoje
select set_config('app.agora', '', true);
select interno.recalcular_etiquetas(null);

select 'vendas' as o, count(*) from public.vendas where id in (select id from interno.dados_teste where tabela = 'vendas')
union all select 'titulos', count(*) from public.titulos
union all select 'clientes', count(*) from public.clientes
union all select 'pedidos_site', count(*) from public.pedidos_site;
