// Regras de exibição da Sangria para pagar fornecedor. Quem decide o que passa é o banco (conta em aberto,
// valor até o que falta pagar, valor até a gaveta); aqui só se avisa antes, em centavos inteiros.
import { reais } from '@/ui'
import type { ContaAPagar } from './banco'

export type DestinoSangria = 'conta_banco' | 'pagamento_fornecedor'

const emCentavos = (n: number) => Math.round(n * 100)

/** "2026-11-26" → "26/11/2026" */
export function dataDoVencimento(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

/** Nome na lista: o fornecedor; sem fornecedor ligado, a descrição da conta. */
export function nomeDaConta(c: ContaAPagar): string {
  return c.fornecedor || c.descricao
}

/** Quando a conta já foi paga em parte: "Já pago R$ 740,00 · falta R$ 500,00". */
export function textoParcial(c: ContaAPagar): string | null {
  return c.pagoValor > 0 ? `Já pago ${reais(c.pagoValor)} · falta ${reais(c.falta)}` : null
}

/** O que a sangria sugere pagar quando a conta é escolhida: o que falta. */
export function valorSugerido(c: ContaAPagar): number {
  return c.falta
}

/** Aviso antes de enviar: valor acima do que falta pagar da conta (o banco também recusa). */
export function erroDoValorNaConta(valor: number | null, c: ContaAPagar | undefined): string | undefined {
  if (valor == null || !c) return undefined
  return emCentavos(valor) > emCentavos(c.falta) ? `O valor passa do que falta pagar da conta (${reais(c.falta)})` : undefined
}

/** Dinheiro que fica na gaveta depois da sangria (só para mostrar; a gaveta e o limite são do banco). */
export function gavetaDepois(gaveta: number, valor: number | null): number | null {
  if (valor == null) return null
  return (emCentavos(gaveta) - emCentavos(valor)) / 100
}

function semAcento(t: string): string {
  return t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}

/** Busca por fornecedor, descrição ou documento (sem acento, sem caixa). */
export function filtrarContas(contas: readonly ContaAPagar[], busca: string): ContaAPagar[] {
  const b = semAcento(busca).trim()
  if (!b) return [...contas]
  return contas.filter((c) => semAcento(`${c.fornecedor ?? ''} ${c.descricao} ${c.documento ?? ''}`).includes(b))
}

/** A partir de quantas contas a busca aparece. */
export const CONTAS_PARA_BUSCAR = 6
