// Gerado por scripts/db/gerar-rpc.mjs a partir dos comentários das funções no banco. Não editar à mão.
/* eslint-disable */
import { chamar, primeira, ErroRpc, type Args, type Retorno } from './_base'
import type { ExtratoCliente, FichaPrazo, Recibo, SimulacaoBaixa } from './tipos-retorno'

void ErroRpc
void primeira

/** Clientes a prazo: limite, em aberto, vencido, próximo vencimento, uso do limite e situação. Filtros: todos, em_atraso, vence_semana, bloqueados.
 * Telas: H13 · situação: pronta */
export async function contasReceberLista(args: Args<'contas_receber_lista'>): Promise<Retorno<'contas_receber_lista'>> {
  return await chamar('contas_receber_lista', args)
}

/** Em aberto e Vencido (principal), Vence em 7 dias e Recebido em 30 dias.
 * Telas: H13 · situação: pronta */
export async function contasReceberQuadros(args: Args<'contas_receber_quadros'>): Promise<Retorno<'contas_receber_quadros'>> {
  return await chamar('contas_receber_quadros', args)
}

/** Baixa na data de hoje: encargos e depois principal, da mais antiga para a mais nova; parcial deixa o resto com o vencimento original, multa não volta e juros recomeçam hoje. Formas somam exatamente o valor pago e entram na conta de cada forma. Devolve o recibo. Dispensar multa e juros usa p_token_dispensa (ou p_token, como antes); desconto acima do limite usa p_token_desconto (duas ações, duas senhas). Idempotente por p_uuid_local: repetir devolve o recibo já emitido. O mesmo uuid com outras parcelas, valor, desconto ou dispensa é recusado (uuid_local_em_uso).
 * Telas: H15,H16 · situação: pronta */
export async function darBaixa(args: Args<'dar_baixa'>): Promise<Retorno<'dar_baixa'>> {
  return await chamar('dar_baixa', args)
}

/** Só no mesmo dia (hora do servidor), com motivo e senha do administrador. Todas as parcelas do recibo voltam com saldo, multa e juros de antes; o dinheiro sai da conta; recibo fica "Baixa desfeita".
 * Telas: H14,H16 · situação: pronta */
export async function desfazerBaixa(args: Args<'desfazer_baixa'>): Promise<Retorno<'desfazer_baixa'>> {
  return await chamar('desfazer_baixa', args)
}

/** Compras a prazo com produtos e parcelas (vencida com multa e juros) e o total em aberto hoje. Cada compra e cada parcela trazem loja_id. Também serve a aba Compras a prazo e a mensagem de cobrança.
 * Telas: H14 · situação: pronta */
export async function extratoCliente(args: Args<'extrato_cliente'>): Promise<ExtratoCliente> {
  return (await chamar('extrato_cliente', args)) as unknown as ExtratoCliente
}

/** Cabeçalho da ficha a prazo: limite, em aberto e vencido (principal, somando todas as lojas), bloqueio a prazo e de vendas, disponível (limite − em aberto, 0 se bloqueado) e situação (bloqueado, em_atraso, em_dia). Permissão financeiro.receber_ver.
 * Telas: H14 · situação: pronta */
export async function fichaPrazo(args: Args<'ficha_prazo'>): Promise<FichaPrazo> {
  return (await chamar('ficha_prazo', args)) as unknown as FichaPrazo
}

/** Parcelas com venda, vencimento, dias de atraso, valor, pago, multa, juros, total hoje e loja_id. Filtros: aberto, vencidas, quitadas, todas.
 * Telas: H14,H15,D08 · situação: pronta */
export async function parcelasCliente(args: Args<'parcelas_cliente'>): Promise<Retorno<'parcelas_cliente'>> {
  return await chamar('parcelas_cliente', args)
}

/** Recibo com os valores do dia em que foi feito, "SUBSTITUI O RECIBO Nº" e "SUBSTITUÍDO PELO RECIBO Nº".
 * Telas: H16 · situação: pronta */
export async function recibo(args: Args<'recibo'>): Promise<Recibo> {
  return (await chamar('recibo', args)) as unknown as Recibo
}

/** Aba Pagamentos e recibos: parcelas pagas, forma, valor, quem deu baixa e se ainda pode desfazer (mesmo dia). Traz também loja_id, substitui_recibo_id e desfeito_em (quando a baixa foi desfeita).
 * Telas: H14 · situação: pronta */
export async function recibosCliente(args: Args<'recibos_cliente'>): Promise<Retorno<'recibos_cliente'>> {
  return await chamar('recibos_cliente', args)
}

/** Valores de hoje e como fica cada parcela (quitada ou resta). Sem valor: usa o total devido.
 * Telas: H15 · situação: pronta */
export async function simularBaixa(args: Args<'simular_baixa'>): Promise<SimulacaoBaixa> {
  return (await chamar('simular_baixa', args)) as unknown as SimulacaoBaixa
}
