-- 0230 · salvar_fornecedor valida telefone, e-mail e UF no banco (a H21 já avisa, mas só a tela barrava).
--  * telefone: 10 ou 11 dígitos com DDD (11 a 99); com 11 dígitos, o terceiro é 9 (celular). Vazio = sem telefone. telefone_invalido
--  * e-mail: formato usuario@dominio.ext, até 254 caracteres, gravado em minúsculas. email_invalido
--  * UF: uma das 27 (maiúsculas). uf_invalida
-- O resto é igual ao da 0200.

create or replace function public.salvar_fornecedor(p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.usuarios := interno.usuario_atual();
  doc text := interno.so_digitos(p_dados ->> 'cnpj');
  nome text := trim(coalesce(p_dados ->> 'razao_social', ''));
  tel text := interno.so_digitos(p_dados ->> 'telefone');
  mail text := nullif(lower(trim(coalesce(p_dados ->> 'email', ''))), '');
  uf_ text := upper(nullif(trim(coalesce(p_dados ->> 'uf', '')), ''));
  rid uuid;
begin
  perform interno.exigir_permissao(u.id, 'fornecedores.editar');
  if nome = '' then perform interno.erro('razao_social_obrigatoria', 'Informe a razão social'); end if;
  if doc is not null and not interno.cnpj_valido(doc) then perform interno.erro('cnpj_invalido', 'CNPJ inválido'); end if;
  if tel is not null and (length(tel) not in (10, 11) or substr(tel, 1, 2)::int < 11 or (length(tel) = 11 and substr(tel, 3, 1) <> '9')) then
    perform interno.erro('telefone_invalido', 'Telefone com DDD, 10 ou 11 dígitos');
  end if;
  if mail is not null and (mail !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(mail) > 254) then perform interno.erro('email_invalido', 'E-mail inválido'); end if;
  if uf_ is not null and uf_ <> all (array['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO']) then
    perform interno.erro('uf_invalida', 'UF inválida');
  end if;
  if doc is not null and exists (select 1 from public.fornecedores where cnpj = doc and excluido_em is null and id is distinct from p_id) then
    perform interno.erro('cnpj_repetido', 'Já existe um fornecedor com esse CNPJ');
  end if;
  if p_id is null then
    insert into public.fornecedores (razao_social, cnpj, contato, telefone, email, cidade, uf, criado_por)
    values (nome, doc, p_dados ->> 'contato', tel, mail, p_dados ->> 'cidade', uf_, u.id) returning id into rid;
  else
    update public.fornecedores set razao_social = nome, cnpj = doc, contato = p_dados ->> 'contato', telefone = tel,
      email = mail, cidade = p_dados ->> 'cidade', uf = uf_
    where id = p_id and excluido_em is null returning id into rid;
    if rid is null then perform interno.erro('fornecedor_inexistente', 'Fornecedor não encontrado'); end if;
  end if;
  return rid;
end
$$;
comment on function public.salvar_fornecedor(uuid, jsonb) is 'area=retaguarda; telas=H21,H12; situacao=pronta; Razão social, CNPJ (dígitos conferidos, sem repetir), contato, telefone (10 ou 11 dígitos com DDD), e-mail, cidade, UF (as 27).';

do $$ begin perform interno.aplicar_grants(); end $$;
