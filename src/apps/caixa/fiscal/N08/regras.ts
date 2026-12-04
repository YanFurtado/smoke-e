// N08 · regras puras de Importar DAV no NFC-e (testadas em N08.test.tsx).
export const numeroDav = (n: number) => String(n).padStart(6, '0')

/** CPF (11) ou CNPJ (14) com pontuação, como na prévia: 123.456.789-09. Sem documento: null. */
export function formatarDocumento(doc: string | null | undefined): string | null {
  const d = (doc ?? '').replace(/\D/g, '')
  if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
  return d ? d : null
}

/** "Pix · Dinheiro" (formas distintas, na ordem em que aparecem). */
export function juntarPagamentos(pagamentos: { forma: string; ativo: boolean }[]): string {
  return [...new Set(pagamentos.filter((p) => p.ativo).map((p) => p.forma))].join(' · ')
}

// O que fazer com a resposta do fiscal-emitir depois de importar o DAV: a mesma regra da N02 (um lugar só, em ../_comum/emissao.ts).
export { desfechoDaEmissao, type Desfecho } from '../_comum/emissao'
