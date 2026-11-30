// Gerado por scripts/db/gerar-rpc.mjs a partir dos comentários das funções no banco. Não editar à mão.
/* eslint-disable */
import { chamar, primeira, ErroRpc, type Args, type Retorno } from './_base'
import type { FichaCliente, HistoricoCliente } from './tipos-retorno'

void ErroRpc
void primeira

/** Adicionar ou Retirar com motivo; não mexe no caixa; não retira mais que o saldo. Token de clientes.credito_ajustar (senha do administrador).
 * Telas: H05 · situação: pronta */
export async function ajustarCreditoCliente(args: Args<'ajustar_credito_cliente'>): Promise<Retorno<'ajustar_credito_cliente'>> {
  return await chamar('ajustar_credito_cliente', args)
}

/** Limite e bloqueio a prazo (senha do administrador). Limite abaixo do que já deve é aceito e devolve o aviso.
 * Telas: H05,H14 · situação: pronta */
export async function alterarLimitePrazo(args: Args<'alterar_limite_prazo'>): Promise<Retorno<'alterar_limite_prazo'>> {
  return await chamar('alterar_limite_prazo', args)
}

/** F1: tipo_busca (cpf, cnpj, telefone, nome, recentes), só nome e telefone; documento_confere quando a busca foi pelo documento. Bolinho: aniversario_dias <= 7.
 * Telas: D13,D07,D21,D19 · situação: pronta */
export async function buscarClientes(args: Args<'buscar_clientes'>): Promise<Retorno<'buscar_clientes'>> {
  return await chamar('buscar_clientes', args)
}

/** F2: nome; CPF 11 ou CNPJ 14; documento ou telefone com DDD; documento sem repetir; nascimento ISO (a tela converte dd/mm/aaaa).
 * Telas: D14 · situação: pronta */
export async function cadastrarCliente(args: Args<'cadastrar_cliente'>): Promise<Retorno<'cadastrar_cliente'>> {
  return await chamar('cadastrar_cliente', args)
}

/** Contagem de cada filtro (círculo à direita do botão).
 * Telas: H04 · situação: pronta */
export async function clientesContagens(): Promise<Retorno<'clientes_contagens'>[number]> {
  return primeira(await chamar('clientes_contagens', undefined))
}

/** Tabela do HOST › Clientes. Filtros: todos, vip, recorrentes, sumidos, inativos, aniversariantes.
 * Telas: H04 · situação: pronta */
export async function clientesLista(args?: Args<'clientes_lista'>): Promise<Retorno<'clientes_lista'>> {
  return await chamar('clientes_lista', args)
}

/** Ativos (30 dias), novos no mês, recorrentes e vendas identificadas hoje.
 * Telas: H04 · situação: pronta */
export async function clientesQuadros(args?: Args<'clientes_quadros'>): Promise<Retorno<'clientes_quadros'>> {
  return await chamar('clientes_quadros', args)
}

/** Movimentos do crédito (data, valor, origem, documento, quem fez).
 * Telas: H05,D15 · situação: pronta */
export async function creditosCliente(args: Args<'creditos_cliente'>): Promise<Retorno<'creditos_cliente'>> {
  return await chamar('creditos_cliente', args)
}

/** Motivo (cadastro_duplicado, cliente_pediu, cadastro_erro, outro) e token de clientes.excluir. Apaga o cadastro; vendas emitidas continuam sem o cliente. Recusa se houver parcela em aberto.
 * Telas: H05 · situação: pronta */
export async function excluirCliente(args: Args<'excluir_cliente'>): Promise<Retorno<'excluir_cliente'>> {
  return await chamar('excluir_cliente', args)
}

/** Etiquetas, cliente desde, compras, total, ticket médio, últimas 5, top 5, observação, crédito, prazo (limite, em aberto, disponível, vencido, bloqueado) e aniversário.
 * Telas: D13,H04,H05,D08 · situação: pronta */
export async function fichaCliente(args: Args<'ficha_cliente'>): Promise<FichaCliente> {
  return (await chamar('ficha_cliente', args)) as unknown as FichaCliente
}

/** Topo, compras por mês com itens, 10 mais comprados, gasto por mês (12 meses) e como paga. Período: 30d, 90d, 12m, tudo.
 * Telas: D15 · situação: pronta */
export async function historicoCliente(args: Args<'historico_cliente'>): Promise<HistoricoCliente> {
  return (await chamar('historico_cliente', args)) as unknown as HistoricoCliente
}

/** Identificação, contato e relacionamento (Sempre VIP, bloquear vendas, observação). Valida e-mail, nome sem repetir, dígitos do documento e nascimento no passado.
 * Telas: H05,H04 · situação: pronta */
export async function salvarCliente(args: Args<'salvar_cliente'>): Promise<Retorno<'salvar_cliente'>> {
  return await chamar('salvar_cliente', args)
}

/** Regras das etiquetas (VIP valor/dias, recorrente semanas, sumido, inativo > sumido, aniversário) e recalcula todos.
 * Telas: H04 · situação: pronta */
export async function salvarRegrasEtiquetas(args: Args<'salvar_regras_etiquetas'>): Promise<Retorno<'salvar_regras_etiquetas'>> {
  return await chamar('salvar_regras_etiquetas', args)
}
