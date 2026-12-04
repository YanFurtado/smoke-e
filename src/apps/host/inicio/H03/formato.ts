// Datas e horas da H03: sempre as que o servidor gravou, no fuso da loja. Nunca o relógio do computador.
const FUSO = 'America/Recife'

const partes = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

function p(iso: string): Record<string, string> {
  return Object.fromEntries(partes.formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
}

/** "07:58" */
export function hora(iso: string): string {
  const x = p(iso)
  return `${x.hour}:${x.minute}`
}

/** Dia do instante no fuso da loja: "2026-11-24" (a mesma conta do banco: data_local). */
export function diaLocal(iso: string): string {
  const x = p(iso)
  return `${x.year}-${x.month}-${x.day}`
}

/** "2026-11-24" ou instante → "24/11/2026" */
export function dataBr(valor: string): string {
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : diaLocal(valor)
  const [a, m, d] = dia.split('-')
  return `${d}/${m}/${a}`
}

/** "24/11 13:08" */
export function dataCurtaHora(iso: string): string {
  const x = p(iso)
  return `${x.day}/${x.month} ${x.hour}:${x.minute}`
}

/** "Terminal 02" */
export function terminal(n: number): string {
  return `Terminal ${String(n).padStart(2, '0')}`
}

/** Dia válido no formato do banco e que existe no calendário. */
export function diaValido(valor: string | null | undefined): valor is string {
  if (!valor || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false
  const [a, m, d] = valor.split('-').map(Number)
  const t = new Date(Date.UTC(a, m - 1, d))
  return t.getUTCFullYear() === a && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
}
