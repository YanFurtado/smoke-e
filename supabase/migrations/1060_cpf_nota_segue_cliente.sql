-- 1060 · definir_cliente_venda: o CPF na nota acompanha a troca de cliente (base: 0944).
-- Antes, cpf_na_nota = coalesce(cpf_na_nota, documento do cliente novo): trocar o cliente da NFC-e (F1 errado, depois o certo) deixava o
-- documento do PRIMEIRO cliente na nota do segundo, e tirar o cliente deixava o documento dele. Agora o documento que veio do cadastro do
-- cliente anterior sai junto com ele; o que o operador digitou (diferente do cadastro) continua na nota.
-- Reverter: recriar a função da 0944.

create or replace function public.definir_cliente_venda(p_venda_id uuid, p_cliente_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  v public.vendas;
  c record;
  cdoc text;
  digitado text;
begin
  v := interno.venda_aberta(p_venda_id, u.id);
  if p_cliente_id is not null then
    select id, bloqueado, documento into c from public.clientes where id = p_cliente_id;
    if not found then perform interno.erro('cliente_inexistente', 'Cliente não encontrado'); end if;
    cdoc := c.documento;
    if c.bloqueado then perform interno.erro('cliente_bloqueado', 'Vendas bloqueadas, fale com o gerente'); end if;
  end if;
  -- o documento da nota que não é o do cadastro do cliente anterior foi digitado pelo operador: esse fica
  digitado := case when v.cpf_na_nota is distinct from (select documento from public.clientes where id = v.cliente_id) then v.cpf_na_nota end;
  update public.vendas set cliente_id = p_cliente_id,
    cpf_na_nota = case when tipo = 'nfce' then coalesce(digitado, cdoc) else cpf_na_nota end
  where id = v.id;
end
$$;

do $$ begin perform interno.aplicar_grants(); end $$;
