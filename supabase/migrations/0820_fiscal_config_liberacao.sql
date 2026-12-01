-- 0820 · Fiscal (pedido do H25): config_fiscal devolve quando e por quem a produção foi liberada;
-- fiscal_autorizar_segredos para a função fiscal-segredos registrar quem trocou CSC/certificado (com token, se faltar a permissão).

create or replace function public.config_fiscal(p_loja_id uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.exigir_permissao(u.id, 'fiscal.configurar');
  return (select to_jsonb(f) || jsonb_build_object(
      'producao_liberada_em', f.producao_liberada_em,
      'producao_liberada_por', f.producao_liberada_por,
      'producao_liberada_por_nome', (select nome from public.usuarios where id = f.producao_liberada_por),
      'atualizado_por_nome', (select nome from public.usuarios where id = f.atualizado_por),
      'tem_csc', exists (select 1 from public.fiscal_segredos s where s.loja_id = f.loja_id and s.csc is not null),
      'tem_certificado', exists (select 1 from public.fiscal_segredos s where s.loja_id = f.loja_id and s.certificado_path is not null),
      'series', (select jsonb_agg(jsonb_build_object('terminal', t.nome, 'serie', t.serie_nfce,
                 'ultimo', coalesce((select n.ultimo from public.numeracoes n where n.loja_id = t.loja_id and n.tipo = 'nfce' and n.serie = t.serie_nfce), 0)) order by t.numero)
                 from public.terminais t where t.loja_id = f.loja_id),
      'contingencias_pendentes', (select count(*) from public.nfce n where n.loja_id = f.loja_id and n.situacao = 'contingencia'),
      'aguardando_autorizacao', (select count(*) from public.vendas v where v.loja_id = f.loja_id and v.situacao = 'aguardando_autorizacao'))
    from public.fiscal_config f where f.loja_id = p_loja_id);
end
$$;
comment on function public.config_fiscal(uuid) is 'area=fiscal; telas=H25; situacao=pronta; Configuração fiscal da loja: ambiente, produção liberada (quando e por quem), CSC e certificado (só se existem; nunca o valor), séries por terminal, IBS/CBS, contingências e NFC-e aguardando autorização.';

create or replace function public.fiscal_autorizar_segredos(p_loja_id uuid, p_acao text, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  if p_acao not in ('csc', 'certificado') then perform interno.erro('acao_invalida', 'Ação desconhecida'); end if;
  perform interno.autorizacao('fiscal.configurar', p_token, 'fiscal_segredos', null, jsonb_build_object('acao', p_acao), p_loja_id, 'Troca de ' || p_acao);
end
$$;
comment on function public.fiscal_autorizar_segredos(uuid, text, uuid) is 'area=fiscal; telas=H25,fiscal-segredos; situacao=pronta; Chamada pela função fiscal-segredos com o JWT de quem está logado antes de gravar CSC ou certificado: confere fiscal.configurar (ou token) e grava em autorizacoes quem trocou.';

do $$ begin perform interno.aplicar_grants(); end $$;
