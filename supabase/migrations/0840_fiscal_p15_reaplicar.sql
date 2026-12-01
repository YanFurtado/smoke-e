-- 0840 · Reaplica as versões P15 (0320) de fechar_caixa e nfce_atualizar.
-- A 0400 (caixa) e a 0800 (fiscal) trazem versões antigas dessas duas funções. Na VPS a 0320 entrou depois delas e ficou valendo; num banco
-- criado do zero (scripts/db/recriar-teste.sh) a ordem por número faria as antigas vencerem: o caixa fecharia com NFC-e aguardando e a
-- autorização da SEFAZ não finalizaria a venda. Esta migração repete o texto da 0320 para os dois caminhos terminarem iguais.
-- Na VPS é regravar o mesmo corpo (sem efeito); no banco novo corrige.

create or replace function public.fechar_caixa(p_caixa_id uuid, p_valores_informados jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  c public.caixas;
begin
  select * into c from public.caixas where id = p_caixa_id for update;
  if not found then perform interno.erro('caixa_inexistente', 'Caixa não encontrado'); end if;
  perform interno.exigir_loja(u.id, c.loja_id);
  perform interno.exigir_permissao(u.id, 'caixa.fechar');
  if c.fechado_em is not null then perform interno.erro('caixa_fechado', 'Caixa fechado'); end if;
  if exists (select 1 from public.vendas v where v.terminal_id = c.terminal_id and v.situacao = 'aberta'
             and (v.credito_troca > 0 or exists (select 1 from public.venda_itens i where i.venda_id = v.id and not i.cancelado))) then
    perform interno.erro('venda_em_andamento', 'Há venda em andamento');
  end if;
  if exists (select 1 from public.vendas v where v.terminal_id = c.terminal_id and v.situacao = 'aguardando_autorizacao') then
    perform interno.erro('nfce_aguardando', 'Há NFC-e aguardando autorização da SEFAZ: emita de novo ou abandone a venda');
  end if;
  if (select fechamento_cego from public.configuracoes where loja_id = c.loja_id) and p_valores_informados is null then
    perform interno.erro('informe_valores', 'Fechamento cego: informe o que contou em cada forma');
  end if;
  return interno.fechar_caixa(c.id, public.agora(), false, u.id, p_valores_informados);
end
$$;
comment on function public.fechar_caixa(uuid, jsonb) is 'area=caixa; telas=D22; situacao=pronta; retorno=ResumoCaixa; Fecha o caixa com a hora do servidor e lança no Caixa geral um registro por forma. Recusa "Há venda em andamento". Fechamento cego: p_valores_informados {"forma_id": valor}.';

create or replace function public.nfce_atualizar(
  p_nfce_id uuid, p_situacao text, p_chave text default null, p_protocolo text default null, p_cstat text default null,
  p_xmotivo text default null, p_tp_emis smallint default null, p_xml_path text default null, p_danfe_path text default null,
  p_tributos_aprox numeric default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.nfce set situacao = p_situacao, chave = coalesce(p_chave, chave), protocolo = coalesce(p_protocolo, protocolo),
    cstat = coalesce(p_cstat, cstat), xmotivo = coalesce(p_xmotivo, xmotivo), tp_emis = coalesce(p_tp_emis, tp_emis),
    dh_emi = coalesce(dh_emi, public.agora()), dh_cont = case when p_tp_emis = 9 then coalesce(dh_cont, public.agora()) else dh_cont end,
    xml_path = coalesce(p_xml_path, xml_path), danfe_path = coalesce(p_danfe_path, danfe_path), tributos_aprox = coalesce(p_tributos_aprox, tributos_aprox)
  where id = p_nfce_id;
  if not found then perform interno.erro('nfce_inexistente', 'NFC-e não encontrada'); end if;
  -- P15: autorizada (ou emitida em contingência) finaliza a venda; rejeitada deixa a venda aguardando, com o mesmo número.
  if p_situacao in ('autorizada', 'contingencia') then
    update public.vendas set situacao = 'finalizada' where id = (select venda_id from public.nfce where id = p_nfce_id) and situacao = 'aguardando_autorizacao';
  end if;
end
$$;

comment on function public.nfce_atualizar(uuid, text, text, text, text, text, smallint, text, text, numeric) is 'area=fiscal; telas=servico-fiscal; situacao=pronta; Só service_role: grava o retorno da SEFAZ. Autorizada ou contingência finaliza a venda (P15); rejeitada deixa aguardando com o mesmo número.';

do $$ begin perform interno.aplicar_grants(); end $$;
