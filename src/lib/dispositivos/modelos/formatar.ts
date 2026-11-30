// Formatação para a bobina (pt-BR, fuso das lojas).

const FUSO = 'America/Recife'

/** 1234.5 → "1.234,50". Aceita número ou texto numérico (numeric do Postgres chega como texto). */
export function valor(v: number | string): string {
  const n = typeof v === 'string' ? Number(v) : v
  if (!Number.isFinite(n)) return '0,00'
  const negativo = n < 0
  const [inteiro, dec] = Math.abs(n).toFixed(2).split('.')
  return (negativo ? '-' : '') + inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + dec
}

/** "R$ 95,00". */
export function dinheiro(v: number | string): string {
  return 'R$ ' + valor(v)
}

/** Data e hora do SERVIDOR (ISO) em "24/11/2026 17:46", no fuso das lojas. Nunca use a hora do aparelho. */
export function dataHora(iso: string, opcoes: { segundos?: boolean } = {}): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const partes = new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(opcoes.segundos ? { second: '2-digit' } : {}),
    hourCycle: 'h23',
  }).formatToParts(d)
  const p = (t: string) => partes.find((x) => x.type === t)?.value ?? ''
  return `${p('day')}/${p('month')}/${p('year')} ${p('hour')}:${p('minute')}${opcoes.segundos ? ':' + p('second') : ''}`
}

/** 482 → "000482". */
export function numero(n: number | string, digitos = 6): string {
  return String(n).padStart(digitos, '0')
}

/** 1 → "Terminal 01". */
export function terminal(n: number | string): string {
  return `Terminal ${String(n).padStart(2, '0')}`
}
