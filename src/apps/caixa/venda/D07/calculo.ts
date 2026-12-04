// Contas da tela de pagamento, em centavos (sem erro de ponto flutuante). Só para mostrar e recusar cedo:
// quem decide de verdade é finalizar_venda, numa transação (troco só em forma que aceita, saldo do
// cliente, limite de desconto, estoque e número da loja).

export interface PagamentoLancado {
  chave: string
  formaId: string
  nome: string
  tipo: string
  aceitaTroco: boolean
  valor: number
  /** Só no PRAZO (D08): parcelas e 1º vencimento ('AAAA-MM-DD') que vão em p_prazo. */
  prazo?: { parcelas: number; primeiroVencimento: string }
}

export interface FormaCaixa {
  id: string
  nome: string
  tipo: string
  aceita_troco: boolean
  saldo_cliente: number
}

export const centavos = (n: number) => Math.round(Number(n) * 100)
const reaisDe = (c: number) => c / 100

/** "60", "60,5", "60,50", "1.234,50", "R$ 10,00" e "60.50" → número; texto que não é dinheiro → null. */
export function lerDinheiro(texto: string): number | null {
  const s = texto.trim().replace(/^R\$\s*/i, '').replace(/\s/g, '')
  if (!s) return null
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s) || /^\d+(,\d{1,2})?$/.test(s)) return Number(s.replace(/\./g, '').replace(',', '.'))
  if (/^\d+\.\d{1,2}$/.test(s)) return Number(s)
  return null
}

/** Número no campo de valor: "60,00" (sem R$). */
export function textoValor(n: number): string {
  return (centavos(n) / 100).toFixed(2).replace('.', ',')
}

/** Desconto do F8: "5" = R$ 5,00; "5%" = 5% do total; null se inválido. */
export function lerDesconto(texto: string, total: number): number | null {
  const s = texto.trim()
  if (!s) return 0
  const pct = /^(\d+(?:[.,]\d{1,2})?)\s*%$/.exec(s)
  if (pct) return reaisDe(Math.round((centavos(total) * Number(pct[1].replace(',', '.'))) / 100))
  return lerDinheiro(s)
}

export interface Resumo {
  /** Total da venda menos desconto mais acréscimo. */
  aPagar: number
  /** Crédito de troca (P11) aplicado: o banco abate primeiro, até o total. */
  troca: number
  /** Quanto o crédito de troca passa do total e vira crédito do cliente ao finalizar (0 quando a configuração soma ao troco). */
  sobra: number
  /** Crédito de troca aplicado mais os pagamentos lançados. */
  pago: number
  restante: number
  troco: number
}

/**
 * `sobraViraCredito` = Configurações › "sobra da troca vira crédito" (padrão ligado). Desligada, o banco soma a sobra
 * ao troco (finalizar_venda): a tela mostra como troco e não pede o cliente.
 */
export function resumir(v: {
  total: number
  creditoTroca: number
  desconto: number
  acrescimo: number
  pagamentos: PagamentoLancado[]
  sobraViraCredito?: boolean
}): Resumo {
  const aPagar = Math.max(centavos(v.total) - centavos(v.desconto) + centavos(v.acrescimo), 0)
  const trocaTotal = Math.max(centavos(v.creditoTroca), 0)
  const troca = Math.min(trocaTotal, aPagar)
  const devido = aPagar - troca
  const sobra = trocaTotal - troca
  const sobraEmTroco = v.sobraViraCredito === false
  const lancado = v.pagamentos.reduce((s, p) => s + centavos(p.valor), 0)
  return {
    aPagar: reaisDe(aPagar),
    troca: reaisDe(troca),
    sobra: reaisDe(sobraEmTroco ? 0 : sobra),
    pago: reaisDe(troca + lancado),
    restante: reaisDe(Math.max(devido - lancado, 0)),
    troco: reaisDe(Math.max(lancado - devido, 0) + (sobraEmTroco ? sobra : 0)),
  }
}

/** Por que o pagamento não entra (ou null). Mesmas regras de finalizar_venda. */
export function recusaDoPagamento(forma: FormaCaixa, valor: number | null, r: Resumo, lancados: PagamentoLancado[]): string | null {
  if (valor == null || centavos(valor) <= 0) return 'Informe um valor maior que zero'
  if (centavos(r.restante) <= 0) return 'Não falta nada a pagar'
  if (!forma.aceita_troco && centavos(valor) > centavos(r.restante)) return `${forma.nome} não aceita troco: o valor não pode passar do restante`
  if (forma.tipo === 'credito_cliente') {
    const usado = lancados.filter((p) => p.tipo === 'credito_cliente').reduce((s, p) => s + centavos(p.valor), 0)
    if (usado + centavos(valor) > centavos(forma.saldo_cliente)) {
      return `O valor passa do saldo do cliente (R$ ${textoValor(forma.saldo_cliente)})`
    }
  }
  return null
}
