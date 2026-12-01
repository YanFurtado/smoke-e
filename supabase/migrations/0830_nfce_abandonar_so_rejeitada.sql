-- 0830 · Abandonar NFC-e só quando a SEFAZ rejeitou.
-- Nota "pendente" pode ter sido autorizada pela SEFAZ sem a resposta ter chegado: cancelar a venda e devolver o estoque
-- deixaria uma nota autorizada sem venda. Pendente é recusada com nfce_pendente ("Consulte a nota na SEFAZ antes de abandonar");
-- quando a consulta mostrar rejeição, o serviço fiscal grava rejeitada e aí o abandono vale. Mesma assinatura da 0320.

create or replace function public.abandonar_nfce_rejeitada(p_venda_id uuid, p_motivo text, p_token uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  n public.nfce;
begin
  select * into v from public.vendas where id = p_venda_id for update;
  if not found or v.tipo <> 'nfce' or v.situacao <> 'aguardando_autorizacao' then
    perform interno.erro('nao_se_aplica', 'Só NFC-e aguardando autorização pode ser abandonada');
  end if;
  perform interno.exigir_loja(u.id, v.loja_id);
  select * into n from public.nfce where venda_id = v.id for update;
  if not found then
    perform interno.erro('nfce_inexistente', 'NFC-e não encontrada');
  end if;
  if n.situacao = 'pendente' then
    perform interno.erro('nfce_pendente', 'Consulte a nota na SEFAZ antes de abandonar');
  end if;
  if n.situacao <> 'rejeitada' then
    perform interno.erro('nfce_situacao', 'A NFC-e está ' || n.situacao || ': não dá para abandonar');
  end if;
  if nullif(trim(coalesce(p_motivo, '')), '') is null then perform interno.erro('motivo_obrigatorio', 'Informe o motivo'); end if;
  if v.origem_dav_id is not null then
    -- NFC-e de DAV importado: o DAV volta a finalizado sem nota; a cópia é cancelada (ela não mexeu em estoque nem crédito)
    perform interno.autorizacao('venda.cancelar_finalizada', p_token, 'vendas', v.id, jsonb_build_object('nfce_abandonada', n.numero), v.loja_id, p_motivo);
    update public.vendas set situacao = 'cancelada', cancelada_em = public.agora(), cancelada_por = u.id where id = v.id;
    update public.vendas set situacao = 'finalizada', nfce_importada_id = null where id = v.origem_dav_id;
  else
    update public.vendas set situacao = 'finalizada' where id = v.id;
    perform public.cancelar_venda_finalizada(v.id, 'outro', 'NFC-e rejeitada abandonada: ' || trim(p_motivo), p_token);
  end if;
  update public.nfce set situacao = 'rejeitada', xmotivo = coalesce(xmotivo, 'Abandonada: ' || trim(p_motivo)) where id = n.id;
end
$$;
comment on function public.abandonar_nfce_rejeitada(uuid, text, uuid) is 'area=fiscal; telas=N07; situacao=pronta; P15: desiste da NFC-e rejeitada (senha do supervisor): a venda é cancelada (estoque e crédito voltam; DAV importado volta a finalizado) e o número fica para inutilizar (fiscal_preparar_inutilizacao). Só vale com a nota rejeitada: pendente é recusada (nfce_pendente, "Consulte a nota na SEFAZ antes de abandonar"), porque a SEFAZ pode ter autorizado sem a resposta chegar.';

do $$ begin perform interno.aplicar_grants(); end $$;
