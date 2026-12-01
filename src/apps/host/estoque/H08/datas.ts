// Datas que chegam do banco (ISO com fuso), mostradas na hora da loja (America/Recife).
const FUSO = 'America/Recife'

function partes(iso: string, opcoes: Intl.DateTimeFormatOptions): Record<string, string> {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return {}
  const r: Record<string, string> = {}
  for (const p of new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, ...opcoes }).formatToParts(d)) r[p.type] = p.value
  return r
}

/** "18/11/2026" */
export function dataCurta(iso: string | null | undefined): string {
  if (!iso) return ''
  const p = partes(iso, { day: '2-digit', month: '2-digit', year: 'numeric' })
  return p.day ? `${p.day}/${p.month}/${p.year}` : ''
}

/** "24/11 10:12" */
export function diaHora(iso: string | null | undefined): string {
  if (!iso) return ''
  const p = partes(iso, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return p.day ? `${p.day}/${p.month} ${p.hour}:${p.minute}` : ''
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** "nov/26" */
export function mesAno(iso: string | null | undefined): string {
  if (!iso) return ''
  const p = partes(iso, { month: 'numeric', year: '2-digit' })
  return p.month ? `${MESES[Number(p.month) - 1]}/${p.year}` : ''
}
