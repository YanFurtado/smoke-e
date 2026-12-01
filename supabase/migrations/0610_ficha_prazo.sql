-- 0610 · Ficha do cliente a prazo (H14): limite, em aberto, vencido, bloqueios e disponível, calculados no servidor.
-- O limite é do cliente e vale para as duas lojas: em aberto e vencido somam os títulos de todas as lojas (como a venda a prazo confere
-- em finalizar_venda), não só os da loja que o usuário vê. Quem abre a ficha só recebe totais, nunca os títulos de outra loja.
-- Em aberto e vencido são o principal em aberto (sem multa e juros), igual ao contas_receber_lista e à conferência do limite na venda.
-- Disponível = limite − em aberto (nunca negativo) e 0 quando o cliente está bloqueado para prazo ou com vendas bloqueadas:
-- a tela só mostra o número, não refaz a conta.

create or replace function public.ficha_prazo(p_cliente_id uuid)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  c public.clientes;
  h date := public.hoje();
  v_aberto numeric;
  v_vencido numeric;
  v_bloqueado boolean;
begin
  perform interno.exigir_permissao(u.id, 'financeiro.receber_ver');
  select * into c from public.clientes where id = p_cliente_id;
  if not found then perform interno.erro('cliente_inexistente', 'Cliente não encontrado'); end if;
  select coalesce(sum(t.principal_aberto), 0), coalesce(sum(t.principal_aberto) filter (where t.vencimento < h), 0)
    into v_aberto, v_vencido
  from public.titulos t where t.cliente_id = c.id and t.situacao = 'aberto';
  v_bloqueado := c.bloqueado_prazo or c.bloqueado;
  return jsonb_build_object(
    'cliente_id', c.id,
    'nome', c.nome,
    'limite', c.limite_prazo,
    'em_aberto', v_aberto,
    'vencido', v_vencido,
    'bloqueado_prazo', c.bloqueado_prazo,
    'bloqueado_vendas', c.bloqueado,
    'bloqueado', v_bloqueado,
    'disponivel', case when v_bloqueado then 0 else greatest(c.limite_prazo - v_aberto, 0) end,
    'situacao', case when v_bloqueado then 'bloqueado' when v_vencido > 0 then 'em_atraso' else 'em_dia' end,
    'agora', public.agora());
end
$$;
comment on function public.ficha_prazo(uuid) is 'area=prazo; telas=H14; situacao=pronta; retorno=FichaPrazo; Cabeçalho da ficha a prazo: limite, em aberto e vencido (principal, somando todas as lojas), bloqueio a prazo e de vendas, disponível (limite − em aberto, 0 se bloqueado) e situação (bloqueado, em_atraso, em_dia). Permissão financeiro.receber_ver.';

do $$ begin perform interno.aplicar_grants(); end $$;
