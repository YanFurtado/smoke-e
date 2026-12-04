/*
  Demonstrativo do período (O03), só com o que o banco devolve (donos_financeiro): vendas brutas, descontos, receita,
  custo REAL dos produtos (custo gravado em cada item vendido, não mais a margem estimada do protótipo), despesas
  (contas a pagar com vencimento no período). As contas em centavos inteiros, para a soma não sair com 0,0000001.
  Comissões a pagar ficam de fora do resultado: o banco devolve o que está a pagar hoje, de qualquer período.
*/
import type { DonosFinanceiro } from '@/lib/rpc'

const cent = (n: unknown) => Math.round((Number(n) || 0) * 100)
const reais = (c: number) => c / 100

export interface Demonstrativo {
  bruta: number
  descontos: number
  receita: number
  custo: number
  lucroBruto: number
  despesas: number
  resultado: number
  comissoesAPagar: number
}

export function montarDemonstrativo(f: DonosFinanceiro): Demonstrativo {
  const receita = cent(f.receita)
  const custo = cent(f.custo_produtos)
  const despesas = cent(f.despesas)
  return {
    bruta: reais(cent(f.receita_bruta)),
    descontos: reais(cent(f.descontos)),
    receita: reais(receita),
    custo: reais(custo),
    lucroBruto: reais(receita - custo),
    despesas: reais(despesas),
    resultado: reais(receita - custo - despesas),
    comissoesAPagar: reais(cent(f.comissoes_a_pagar)),
  }
}

/** "10,5" · "1.234,56" · "1234.56" · "R$ 2.150,00" → número; null se não for um valor maior que zero. */
export function lerDinheiro(texto: string): number | null {
  const limpo = texto.replace(/[^\d.,]/g, '')
  if (!limpo) return null
  const temVirgula = limpo.includes(',')
  const normal = temVirgula ? limpo.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(limpo) ? limpo.replace(/\./g, '') : limpo
  const n = Number(normal)
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null
}

/** 2150 → "2150,00" (para encher o campo de valor). */
export function dinheiroParaCampo(valor: number): string {
  return valor.toFixed(2).replace('.', ',')
}
