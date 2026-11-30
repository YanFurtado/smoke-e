// Formatos de número do PDV: sempre "R$ 1.234,50", em Menlo nas tabelas e no cupom.

const NBSP = ' '

function agrupar(inteiro: string): string {
  return inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

export interface OpcoesReais {
  /** Mostra "R$". Padrão: true. */
  simbolo?: boolean
  /** Mostra "+" nos positivos (ex.: acréscimo). Padrão: false. */
  sinal?: boolean
}

/** 1234.5 → "R$ 1.234,50" (espaço que não quebra entre R$ e o número). */
export function reais(valor: number, opcoes: OpcoesReais = {}): string {
  const { simbolo = true, sinal = false } = opcoes
  const centavos = Math.round(Math.abs(valor) * 100)
  const inteiro = agrupar(String(Math.floor(centavos / 100)))
  const frac = String(centavos % 100).padStart(2, '0')
  const pre = valor < 0 && centavos > 0 ? '-' : sinal && centavos > 0 ? '+' : ''
  return `${pre}${simbolo ? `R$${NBSP}` : ''}${inteiro},${frac}`
}

/** 1284 → "1.284"; 2.5 com casas=1 → "2,5". */
export function numero(valor: number, casas = 0): string {
  const fixo = Math.abs(valor).toFixed(casas)
  const [i, f] = fixo.split('.')
  return `${valor < 0 ? '-' : ''}${agrupar(i)}${f ? `,${f}` : ''}`
}

/** Número do item no cupom: 5 → "005". */
export function numeroItem(n: number): string {
  return String(n).padStart(3, '0')
}
