// Formatos do Abrir caixa: data curta no fuso da loja e o valor do fundo de troco ("150,00").
import { FUSO_DA_LOJA } from '@/apps/caixa/_moldura'

const dataCurta = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO_DA_LOJA, day: '2-digit', month: '2-digit', year: 'numeric' })

/** 24/11/2026 (fuso da loja). */
export function formatarDataCurta(ms: number): string {
  return dataCurta.format(new Date(ms))
}

/** 150 → "150,00"; 1500.5 → "1.500,50". */
export function formatarValor(valor: number): string {
  const centavos = Math.round(Math.abs(valor) * 100)
  const inteiro = String(Math.floor(centavos / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${inteiro},${String(centavos % 100).padStart(2, '0')}`
}

/**
 * Lê o que o operador digitou no fundo de troco: "150", "150,5", "1.500,00", "150.00".
 * null = vazio ou inválido.
 */
export function lerValor(texto: string): number | null {
  const limpo = texto.trim().replace(/\s|R\$/g, '')
  if (!limpo) return null
  let normal: string
  if (limpo.includes(',')) normal = limpo.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(limpo)) normal = limpo.replace(/\./g, '')
  else normal = limpo
  if (!/^\d+(\.\d{1,2})?$/.test(normal)) return null
  return Math.round(Number(normal) * 100) / 100
}

/** Só deixa digitar números, vírgula e ponto. */
export function filtrarValor(texto: string): string {
  return texto.replace(/[^\d.,]/g, '')
}
