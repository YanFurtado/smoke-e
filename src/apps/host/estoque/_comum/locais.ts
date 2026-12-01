// Comum às telas do estoque (dono: pdv-estoque). D1: só Frente de loja e Fundo de loja.
export type LocalEstoque = 'frente' | 'fundo'

export const NOME_LOCAL: Record<LocalEstoque, string> = { frente: 'Frente de loja', fundo: 'Fundo de loja' }
export const CURTO_LOCAL: Record<LocalEstoque, string> = { frente: 'Frente', fundo: 'Fundo' }
export const outroLocal = (l: LocalEstoque): LocalEstoque => (l === 'frente' ? 'fundo' : 'frente')
export const lerLocal = (v: string | null | undefined, padrao: LocalEstoque = 'frente'): LocalEstoque =>
  v === 'frente' || v === 'fundo' ? v : padrao

/** Data e hora do banco na hora da loja (America/Recife). */
export function dataHora(iso: string | null | undefined, comAno = false): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const p: Record<string, string> = {}
  for (const x of new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Recife',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d))
    p[x.type] = x.value
  return `${p.day}/${p.month}${comAno ? `/${p.year}` : ''} ${p.hour}:${p.minute}`
}

// Frente de loja é feminino, Fundo de loja é masculino: "na Frente", "no Fundo".
export const noLocal = (l: LocalEstoque) => `${l === 'frente' ? 'na' : 'no'} ${NOME_LOCAL[l]}`
export const doLocal = (l: LocalEstoque) => `${l === 'frente' ? 'da' : 'do'} ${NOME_LOCAL[l]}`
export const paraLocal = (l: LocalEstoque) => `para ${l === 'frente' ? 'a' : 'o'} ${NOME_LOCAL[l]}`

/** 'AAAA-MM-DD' → 'DD/MM/AAAA'. */
export const dataBr = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : d)
