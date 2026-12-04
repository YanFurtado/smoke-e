/*
  Demonstrativo do período (O03), só com o que o banco devolve (donos_financeiro): vendas brutas, descontos, receita,
  custo REAL dos produtos (custo gravado em cada item vendido, não mais a margem estimada do protótipo), despesas
  (contas a pagar com vencimento no período). As contas em centavos inteiros, para a soma não sair com 0,0000001.
  Comissões a pagar ficam de fora do resultado: o banco devolve o que está a pagar hoje, de qualquer período.
*/
import type { DonosFinanceiro } from '@/lib/rpc'

const cent = (n: unknown) => Math.round(Number(n) * 100)
const reais = (c: number) => c / 100

const CAMPOS_DINHEIRO = ['receita_bruta', 'descontos', 'receita', 'custo_produtos', 'despesas', 'comissoes_a_pagar'] as const

/**
 * Confere o que o banco devolveu antes de mostrar: dinheiro que não é número, ou lista que não veio, é erro de leitura
 * (a tela mostra o erro e "Tentar de novo"), nunca R$ 0,00.
 */
export function validarFinanceiro(f: DonosFinanceiro | null | undefined): DonosFinanceiro {
  const ruim = () => new Error('O banco devolveu o financeiro incompleto. Tente de novo')
  if (!f || typeof f !== 'object') throw ruim()
  for (const c of CAMPOS_DINHEIRO) if (typeof f[c] !== 'number' || !Number.isFinite(f[c])) throw ruim()
  if (!Array.isArray(f.despesas_por_categoria) || !Array.isArray(f.a_pagar)) throw ruim()
  if (f.a_pagar.some((c) => typeof c.valor !== 'number' || !Number.isFinite(c.valor) || !c.id || !c.vencimento)) throw ruim()
  if (f.despesas_por_categoria.some((c) => typeof c.total !== 'number' || !Number.isFinite(c.total))) throw ruim()
  return f
}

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
