// Gerado por scripts/db/gerar-rpc.mjs a partir dos comentários das funções no banco. Não editar à mão.
/* eslint-disable */
import { chamar, primeira, ErroRpc, type Args, type Retorno } from './_base'
import type { ResumoCaixa, TerminalInfo } from './tipos-retorno'

void ErroRpc
void primeira

/** Abre o caixa do usuário fixo do terminal conferindo a senha dele ("Usuário inativo"). Senha errada devolve null e grava a tentativa (o wrapper vira ErroRpc senha_incorreta, "Senha incorreta"). Mesmo limite de tentativas do autorizar (muitas_tentativas). Fundo de troco: o informado ou o sugerido em Regras do caixa.
 * Telas: D01,D23 · situação: pronta */
export async function abrirCaixa(args: Args<'abrir_caixa'>): Promise<Retorno<'abrir_caixa'>> {
  const caixaId = await chamar('abrir_caixa', args)
  if (caixaId == null) throw new ErroRpc('senha_incorreta', 'Senha incorreta')
  return caixaId
}

/** Caixas do dia (e os abertos, só hoje) com terminal, operador, abertura, fechamento, vendido (PRAZO líquido) e situação.
 * Telas: H03,H02 · situação: pronta */
export async function caixasDoDia(args: Args<'caixas_do_dia'>): Promise<Retorno<'caixas_do_dia'>> {
  return await chamar('caixas_do_dia', args)
}

/** Só no mesmo dia em que foi lançada (hora do servidor). O caixa volta a mostrar os valores do sistema.
 * Telas: H03 · situação: pronta */
export async function desfazerDivergencia(args: Args<'desfazer_divergencia'>): Promise<Retorno<'desfazer_divergencia'>> {
  return await chamar('desfazer_divergencia', args)
}

/** Fecha o caixa com a hora do servidor e lança no Caixa geral um registro por forma. Recusa "Há venda em andamento". Fechamento cego: p_valores_informados {"forma_id": valor}.
 * Telas: D22 · situação: pronta */
export async function fecharCaixa(args: Args<'fechar_caixa'>): Promise<ResumoCaixa> {
  return (await chamar('fechar_caixa', args)) as unknown as ResumoCaixa
}

/** Valor vira saldo do cliente e entra no fechamento do caixa (em dinheiro soma na gaveta). Token de caixa.credito_cliente (senha do administrador). Idempotente por p_uuid_local: repetir o mesmo uuid devolve o lançamento já feito, sem creditar de novo e sem pedir o token outra vez; o uuid com outros dados é recusado (uuid_local_em_uso).
 * Telas: D21 · situação: pronta */
export async function lancarCreditoCliente(args: Args<'lancar_credito_cliente'>): Promise<Retorno<'lancar_credito_cliente'>> {
  return await chamar('lancar_credito_cliente', args)
}

/** Grava forma, valor do sistema, valor contado, motivo, observação, quem e quando. Dinheiro compara com a gaveta.
 * Telas: D22 · situação: pronta */
export async function lancarDivergencia(args: Args<'lancar_divergencia'>): Promise<Retorno<'lancar_divergencia'>> {
  return await chamar('lancar_divergencia', args)
}

/** Recebido por forma, vendido no DAV e no NFC-e, recebido de clientes, devoluções, sangrias, suprimentos, total, dinheiro na gaveta, divergências, vendas abertas e DAVs sem nota. Fechamento cego: por forma esperado, informado e diferença (dinheiro compara com a gaveta) e informado_total, esperado_total, diferenca_total.
 * Telas: D22,H03,H24 · situação: pronta */
export async function resumoCaixa(args: Args<'resumo_caixa'>): Promise<ResumoCaixa> {
  return (await chamar('resumo_caixa', args)) as unknown as ResumoCaixa
}

/** Valor + justificativa, marcada no caixa. Não passa do dinheiro na gaveta. Destino conta_banco ou pagamento_fornecedor (dá baixa na conta a pagar, P9). Entra no Caixa geral. Idempotente por p_uuid_local: repetir o mesmo uuid devolve a sangria já feita, sem lançar de novo e sem pedir o token outra vez; o uuid com outros dados é recusado (uuid_local_em_uso).
 * Telas: D20,D20b · situação: pronta */
export async function sangria(args: Args<'sangria'>): Promise<Retorno<'sangria'>> {
  return await chamar('sangria', args)
}

/** Valor + justificativa, marcado no caixa, com data e operador. Entra no Caixa geral. Idempotente por p_uuid_local: repetir o mesmo uuid devolve o suprimento já feito, sem lançar de novo e sem pedir o token outra vez; o uuid com outros dados é recusado (uuid_local_em_uso).
 * Telas: D20 · situação: pronta */
export async function suprimento(args: Args<'suprimento'>): Promise<Retorno<'suprimento'>> {
  return await chamar('suprimento', args)
}

/** Terminal, loja, usuário fixo, caixa aberto, fundo de troco sugerido e aviso das 23:30.
 * Telas: D01,D02,D22,D23,N01 · situação: pronta */
export async function terminalInfo(args: Args<'terminal_info'>): Promise<TerminalInfo> {
  return (await chamar('terminal_info', args)) as unknown as TerminalInfo
}
