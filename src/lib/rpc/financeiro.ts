// Gerado por scripts/db/gerar-rpc.mjs a partir dos comentários das funções no banco. Não editar à mão.
/* eslint-disable */
import { chamar, primeira, ErroRpc, type Args, type Retorno } from './_base'

void ErroRpc
void primeira

/** Lançamentos do caixa geral e fluxo no período (fechamentos por forma, sangrias, suprimentos, baixas, contas pagas). Filtro opcional por operador.
 * Telas: H23 · situação: pronta */
export async function caixaGeral(args: Args<'caixa_geral'>): Promise<Retorno<'caixa_geral'>> {
  return await chamar('caixa_geral', args)
}

/** Contas a pagar (fornecedor, nota, vencimento, valor, quanto falta). Situação: aberta, paga, cancelada, todas.
 * Telas: D20b,O03,H23 · situação: pronta */
export async function contasPagarLista(args: Args<'contas_pagar_lista'>): Promise<Retorno<'contas_pagar_lista'>> {
  return await chamar('contas_pagar_lista', args)
}

/** Formas ativas da loja com a conta onde o dinheiro entra (conta_nome, conta_tipo); PRAZO só com venda a prazo ligada; Crédito do cliente só com saldo (mostra o saldo).
 * Telas: D07,D08,D20,D21,H15,N01 · situação: pronta */
export async function formasPagamentoCaixa(args: Args<'formas_pagamento_caixa'>): Promise<Retorno<'formas_pagamento_caixa'>> {
  return await chamar('formas_pagamento_caixa', args)
}

/** Paga (ou paga parte de) uma conta a pagar, saindo da conta escolhida, na data de hoje.
 * Telas: O03,H23 · situação: pronta */
export async function pagarConta(args: Args<'pagar_conta'>): Promise<Retorno<'pagar_conta'>> {
  return await chamar('pagar_conta', args)
}

/** Nova conta a pagar ou edição (descrição, categoria, fornecedor, documento, valor, vencimento).
 * Telas: O03,H23 · situação: pronta */
export async function salvarContaPagar(args: Args<'salvar_conta_pagar'>): Promise<Retorno<'salvar_conta_pagar'>> {
  return await chamar('salvar_conta_pagar', args)
}

/** Tipo (credito, debito, pix, dinheiro, vale, outro), nome no caixa, maquininha ou conta (obrigatória em crédito/débito/PIX), taxa 0-30%, recebe em, troco, parcelamento, ativa. Nome + conta sem repetir. PRAZO e Crédito do cliente só ligam/desligam.
 * Telas: H17 · situação: pronta */
export async function salvarFormaPagamento(args: Args<'salvar_forma_pagamento'>): Promise<Retorno<'salvar_forma_pagamento'>> {
  return await chamar('salvar_forma_pagamento', args)
}
