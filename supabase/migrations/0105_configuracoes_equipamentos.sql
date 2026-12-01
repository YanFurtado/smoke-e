-- 0105 · Configurações: equipamentos validados no banco.
--  * gaveta: só pino2, pino5 ou nenhuma (ou vazia = padrão pino2).
--  * impressora_cupom e impressora_danfe: só nos formatos
--      windows:NOME · rede:IP[:porta] (IPv4, porta 1 a 65535) · serial:COMn[@baud] · sistema · ou vazia.
--    Um nome solto, sem prefixo (o que a H18 mostra em "Nome no Windows"), é gravado como windows:NOME.
--  * a coluna ganha um check com os mesmos formatos, para nada entrar por outro caminho.
-- Códigos: gaveta_invalida, impressora_invalida.

-- Devolve o texto no formato gravado, ou null se vazio ou inválido (quem chama separa os dois casos).
create or replace function interno.equipamento_normalizar(p text)
returns text
language plpgsql immutable
set search_path = ''
as $$
declare
  t text := trim(coalesce(p, ''));
  v text;
  porta integer;
begin
  if t = '' then return null; end if;
  if t ~ '[[:cntrl:]]' then return null; end if;
  if lower(t) = 'sistema' then return 'sistema'; end if;
  if lower(t) like 'rede:%' then
    v := trim(substr(t, 6));
    if v !~ '^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])(:[0-9]{1,5})?$' then return null; end if;
    if position(':' in v) > 0 then
      porta := split_part(v, ':', 2)::int;
      if porta not between 1 and 65535 then return null; end if;
    end if;
    return 'rede:' || v;
  end if;
  if lower(t) like 'serial:%' then
    v := upper(trim(substr(t, 8)));
    if v !~ '^COM[1-9][0-9]{0,2}(@[0-9]{3,6})?$' then return null; end if;
    return 'serial:' || v;
  end if;
  if lower(t) like 'windows:%' then
    v := trim(substr(t, 9));
    if v = '' or length(v) > 120 then return null; end if;
    return 'windows:' || v;
  end if;
  if position(':' in t) > 0 or length(t) > 120 then return null; end if;
  return 'windows:' || t;
end
$$;

-- O que já estava gravado passa pela mesma regra (vazio vira nulo; nome solto vira windows:NOME; o que não serve vira nulo).
update public.configuracoes set
  impressora_cupom = interno.equipamento_normalizar(impressora_cupom),
  impressora_danfe = interno.equipamento_normalizar(impressora_danfe),
  gaveta = case when gaveta in ('pino2', 'pino5', 'nenhuma') then gaveta end;

alter table public.configuracoes
  add constraint configuracoes_gaveta_check check (gaveta is null or gaveta in ('pino2', 'pino5', 'nenhuma')),
  add constraint configuracoes_impressora_cupom_check check (impressora_cupom is null or impressora_cupom ~
    '^(sistema|windows:[^[:cntrl:]]{1,120}|rede:((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])(:[0-9]{1,5})?|serial:COM[1-9][0-9]{0,2}(@[0-9]{3,6})?)$'),
  add constraint configuracoes_impressora_danfe_check check (impressora_danfe is null or impressora_danfe ~
    '^(sistema|windows:[^[:cntrl:]]{1,120}|rede:((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])(:[0-9]{1,5})?|serial:COM[1-9][0-9]{0,2}(@[0-9]{3,6})?)$');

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
  n text;
begin
  perform interno.exigir_loja(u.id, p_loja_id);
  perform interno.autorizacao('config.editar', p_token, 'configuracoes', null, p_config, p_loja_id);
  select k into extra from jsonb_object_keys(coalesce(p_config, '{}')) k where k <> all (permitidas) limit 1;
  if extra is not null then perform interno.erro('campo_invalido', 'Configuração desconhecida', extra); end if;

  select * into c from public.configuracoes where loja_id = p_loja_id for update;
  c := jsonb_populate_record(c, p_config);

  -- equipamentos: formatos fixos (vazio = sem configuração)
  if coalesce(p_config, '{}') ? 'gaveta' then
    c.gaveta := nullif(trim(coalesce(c.gaveta, '')), '');
    if c.gaveta is not null and c.gaveta not in ('pino2', 'pino5', 'nenhuma') then
      perform interno.erro('gaveta_invalida', 'Gaveta: escolha pino 2, pino 5 ou sem gaveta', c.gaveta);
    end if;
  end if;
  if coalesce(p_config, '{}') ? 'impressora_cupom' then
    n := interno.equipamento_normalizar(c.impressora_cupom);
    if nullif(trim(coalesce(c.impressora_cupom, '')), '') is not null and n is null then
      perform interno.erro('impressora_invalida', 'Impressora do cupom: use o nome no Windows, rede:IP[:porta], serial:COM3[@9600] ou sistema', c.impressora_cupom);
    end if;
    c.impressora_cupom := n;
  end if;
  if coalesce(p_config, '{}') ? 'impressora_danfe' then
    n := interno.equipamento_normalizar(c.impressora_danfe);
    if nullif(trim(coalesce(c.impressora_danfe, '')), '') is not null and n is null then
      perform interno.erro('impressora_invalida', 'Impressora do DANFE: use o nome no Windows, rede:IP[:porta], serial:COM3[@9600] ou sistema', c.impressora_danfe);
    end if;
    c.impressora_danfe := n;
  end if;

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
comment on function public.salvar_configuracoes(uuid, jsonb, uuid) is 'area=retaguarda; telas=H18,D11; situacao=pronta; Grava as regras da loja (só os campos enviados). Limites: vencimento 1-120, parcelas 1-3, multa até 2%, juros até 10%. Equipamentos: gaveta pino2, pino5 ou nenhuma; impressoras em windows:NOME (nome solto vira isso), rede:IP[:porta], serial:COM[@baud] ou sistema (gaveta_invalida, impressora_invalida); a coluna também tem check.';

do $$ begin perform interno.aplicar_grants(); end $$;
