// N08 · regras puras de Importar DAV no NFC-e (testadas em N08.test.tsx).
import type { RespostaEmissao } from '../N07/dados'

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

export type Desfecho =
  /** Autorizada ou em contingência: a venda segue, DANFE disponível. */
  | { tipo: 'emitida'; situacao: 'autorizada' | 'contingencia' }
  /** SEFAZ rejeitou, denegou, não respondeu, ou o serviço fiscal recusou por cadastro: a N07 assume (emitir de novo ou abandonar). */
  | { tipo: 'rejeicao'; erros?: string[] }
  /** Recusa que não é de cadastro (sem certificado, transmissão desligada, permissão): mensagem e tentar de novo. */
  | { tipo: 'erro'; mensagem: string }

/** O que fazer com a resposta da função fiscal-emitir depois de importar o DAV. */
export function desfechoDaEmissao(r: RespostaEmissao): Desfecho {
  if (r.status === 200 && (r.situacao === 'autorizada' || r.situacao === 'contingencia')) return { tipo: 'emitida', situacao: r.situacao }
  if (r.status === 200 && (r.situacao === 'rejeitada' || r.situacao === 'denegada')) return { tipo: 'rejeicao' }
  if (r.status === 422 && r.codigo === 'cadastro') return { tipo: 'rejeicao', erros: r.erros }
  if (r.status === 0 || r.status === 504 || r.situacao === 'sem_resposta') return { tipo: 'rejeicao' }
  const detalhe = [r.erro, ...(r.erros ?? [])].filter(Boolean).join(': ')
  return { tipo: 'erro', mensagem: detalhe || 'Serviço fiscal indisponível. Tente de novo' }
}
