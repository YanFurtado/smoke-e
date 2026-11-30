-- 0920 · Loja: dados públicos da loja virtual (E02 e rodapé): nota e avaliações do Google, descrição curta, link do mapa,
-- razão social e CNPJ (obrigatórios na loja virtual, Decreto 7.962/2013). IE e CSC continuam fora.
-- Nota, avaliações e mapa vêm do protótipo (STORES em smokehouse-ecommerce/src/app.js) e são provisórios; CNPJ e razão social: a informar (P3).

alter table public.lojas add column if not exists google_nota numeric(2,1) check (google_nota is null or google_nota between 0 and 5);
alter table public.lojas add column if not exists google_avaliacoes integer check (google_avaliacoes is null or google_avaliacoes >= 0);
alter table public.lojas add column if not exists descricao_curta text;
alter table public.lojas add column if not exists mapa_url text;

update public.lojas set google_nota = 4.6, google_avaliacoes = 88,
  mapa_url = 'https://www.google.com/maps/search/?api=1&query=Tabacaria%20Smoke%20House&query_place_id=ChIJywkeWURwcwcRpd-Y7FuCcsg'
where codigo = 'PNZ' and google_nota is null;
update public.lojas set google_nota = 5.0, google_avaliacoes = 58,
  mapa_url = 'https://www.google.com/maps/search/?api=1&query=Tabacaria%20Smoke%20House%20Lem&query_place_id=ChIJvbZQ37l3SpMRnX-nYZvazKI'
where codigo = 'LEM' and google_nota is null;

drop function if exists public.loja_lojas();
create or replace function public.loja_lojas()
returns table (codigo text, nome text, nome_fantasia text, razao_social text, cnpj text, cidade text, uf text, endereco text, numero text,
               bairro text, cep text, telefone text, whatsapp text, descricao_curta text, mapa_url text, google_nota numeric, google_avaliacoes integer,
               horarios jsonb, eta text, aberta_agora boolean, desconto_pix_pct numeric, promo_3por2 boolean, bairros jsonb, provisorio boolean)
language sql stable
security definer
set search_path = ''
as $$
  select l.codigo, l.nome, l.nome_fantasia, l.razao_social, l.cnpj, l.cidade, l.uf::text, l.endereco, l.numero, l.bairro, l.cep, l.telefone, l.whatsapp,
         l.descricao_curta, l.mapa_url, l.google_nota, l.google_avaliacoes, c.horarios, c.eta,
         (with agora_local as (select (public.agora() at time zone 'America/Recife') as t)
          select extract(hour from t) + extract(minute from t) / 60.0
                 >= ((case when extract(dow from t) = 0 then c.horarios -> 'domingo' else c.horarios -> 'semana' end) ->> 0)::numeric
             and extract(hour from t) + extract(minute from t) / 60.0
                 < ((case when extract(dow from t) = 0 then c.horarios -> 'domingo' else c.horarios -> 'semana' end) ->> 1)::numeric
          from agora_local),
         c.desconto_pix_pct, c.promo_3por2,
         (select coalesce(jsonb_agg(jsonb_build_object('nome', b.nome, 'taxa', b.taxa) order by b.nome), '[]')
          from public.bairros_entrega b where b.loja_id = l.id and b.ativo),
         c.provisorio or l.provisorio or exists (select 1 from public.bairros_entrega b where b.loja_id = l.id and b.provisorio)
  from public.lojas l join public.loja_config c on c.loja_id = l.id
  where l.ativa order by l.codigo
$$;
comment on function public.loja_lojas() is 'area=loja; telas=E02,E03,E10,E13,E15; situacao=pronta; Público (anon): sigla, nome, nome fantasia, razão social e CNPJ (nulos = "a informar"; Decreto 7.962/2013), cidade/UF, endereço, WhatsApp, descrição, mapa, nota e avaliações do Google, horários, prazo, aberta agora, Pix, 3 por 2, bairros com taxa e se os dados ainda são provisórios. Sem IE e CSC.';

-- HOST › Configurações: dados públicos da loja virtual.
create or replace function public.salvar_dados_publicos_loja(p_loja_id uuid, p_dados jsonb, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.autorizacao('config.editar', p_token, 'lojas', p_loja_id, p_dados, p_loja_id);
  begin
    update public.lojas set
      descricao_curta = case when p_dados ? 'descricao_curta' then nullif(left(trim(p_dados ->> 'descricao_curta'), 280), '') else descricao_curta end,
      mapa_url = case when p_dados ? 'mapa_url' then nullif(trim(p_dados ->> 'mapa_url'), '') else mapa_url end,
      google_nota = case when p_dados ? 'google_nota' then (p_dados ->> 'google_nota')::numeric else google_nota end,
      google_avaliacoes = case when p_dados ? 'google_avaliacoes' then (p_dados ->> 'google_avaliacoes')::integer else google_avaliacoes end
    where id = p_loja_id;
  exception when check_violation or invalid_text_representation then
    perform interno.erro('valor_invalido', 'Nota de 0 a 5 e avaliações sem negativo');
  end;
end
$$;
comment on function public.salvar_dados_publicos_loja(uuid, jsonb, uuid) is 'area=loja; telas=H18,O08; situacao=pronta; Descrição curta, link do mapa, nota e avaliações do Google. CNPJ e razão social ficam em salvar_empresa.';

do $$ begin perform interno.aplicar_grants(); end $$;
