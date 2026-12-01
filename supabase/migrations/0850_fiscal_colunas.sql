-- 0850 · Fiscal: colunas novas para transmissão, hora de recebimento, prazo de cancelamento parametrizável e NFC-e denegada.
--  * nfce.transmitindo_desde: a emissão em andamento (fiscal_preparar_emissao marca; nfce_atualizar limpa). Uma segunda emissão
--    concorrente é recusada até passar fiscal_config.transmissao_expira_seg (padrão 120 s), para o caso de o serviço cair no meio.
--  * nfce.dh_recbto: hora de recebimento do lote (dhRecbto do protocolo) gravada do XML autorizado; dh_emi também vem do XML.
--  * fiscal_config.cancelamento_prazo_base: o prazo de cancelamento conta da 'emissao' (padrão) ou da 'autorizacao'. O contador ainda
--    vai confirmar qual vale; trocar é só mudar esta coluna (salvar_config_fiscal aceita) e o prazo em minutos segue em cancelamento_prazo_min.
--  * eventos_fiscais.tipo aceita 'denegacao' (registro de NFC-e denegada) e a permissão fiscal.tratar_denegada (senha do administrador).

alter table public.nfce
  add column if not exists transmitindo_desde timestamptz,
  add column if not exists dh_recbto timestamptz;

alter table public.fiscal_config
  add column if not exists transmissao_expira_seg smallint not null default 120 check (transmissao_expira_seg between 30 and 900),
  add column if not exists cancelamento_prazo_base text not null default 'emissao' check (cancelamento_prazo_base in ('emissao', 'autorizacao'));

alter table public.eventos_fiscais drop constraint if exists eventos_fiscais_tipo_check;
alter table public.eventos_fiscais add constraint eventos_fiscais_tipo_check
  check (tipo in ('cancelamento', 'cancelamento_substituicao', 'inutilizacao', 'consulta', 'denegacao'));

insert into public.permissoes (chave, area, descricao, tipo_senha, ordem)
values ('fiscal.tratar_denegada', 'fiscal', 'NFC-e denegada: cancelar a venda (provisório)', 'administrador', 703)
on conflict (chave) do nothing;
insert into public.perfil_permissoes (perfil_id, chave)
select p.id, 'fiscal.tratar_denegada' from public.perfis p where p.codigo = 'administrador'
on conflict do nothing;

do $$ begin perform interno.aplicar_grants(); end $$;
