/*
  Datas e horas da área do colaborador. Tudo no fuso da loja (America/Recife, o mesmo do servidor) e, para
  "hoje" e "ontem", contado pela hora do SERVIDOR: o relógio do aparelho pode estar errado. A hora do servidor
  chega junto com a C02 (colaborador_inicio.agora); sincronizarRelogio guarda a diferença para as outras telas.
*/

const FUSO = 'America/Recife'
const DIA_MS = 86_400_000

let deslocamento = 0

/** Guarda a diferença entre a hora do servidor e a do aparelho. Chame com o `agora` que o banco devolveu. */
export function sincronizarRelogio(agoraDoServidor: string | null | undefined) {
  const t = agoraDoServidor ? new Date(agoraDoServidor).getTime() : NaN
  if (!Number.isNaN(t)) deslocamento = t - Date.now()
}

/** Para testes. */
export function zerarRelogio() {
  deslocamento = 0
}

/** "Agora" pelo servidor. */
export const agoraDoServidor = () => new Date(Date.now() + deslocamento)

interface Partes {
  ano: number
  mes: number
  dia: number
  hora: number
  minuto: number
}

const formatador = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSO,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function partesNoFuso(quando: Date | string): Partes {
  const d = typeof quando === 'string' ? new Date(quando) : quando
  const p = Object.fromEntries(formatador.formatToParts(d).map((x) => [x.type, x.value]))
  return { ano: Number(p.year), mes: Number(p.month), dia: Number(p.day), hora: Number(p.hour), minuto: Number(p.minute) }
}

const dois = (n: number) => String(n).padStart(2, '0')

/** 'AAAA-MM-DD' no fuso da loja. */
export function diaNoFuso(quando: Date | string): string {
  const p = partesNoFuso(quando)
  return `${p.ano}-${dois(p.mes)}-${dois(p.dia)}`
}

/** Dias inteiros entre dois instantes, pelo calendário da loja (hoje = 0, ontem = 1). */
function diasAtras(quando: Date | string, agora: Date): number {
  const a = diaNoFuso(quando).split('-').map(Number)
  const b = diaNoFuso(agora).split('-').map(Number)
  return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / DIA_MS)
}

const hhmm = (p: Partes) => `${dois(p.hora)}:${dois(p.minuto)}`

/** "hoje, 16:24" · "ontem, 09:52" · "23/11, 09:56" */
export function quando(iso: string | null | undefined, agora: Date = agoraDoServidor()): string {
  if (!iso) return '—'
  const p = partesNoFuso(iso)
  const dias = diasAtras(iso, agora)
  if (dias === 0) return `hoje, ${hhmm(p)}`
  if (dias === 1) return `ontem, ${hhmm(p)}`
  return `${dois(p.dia)}/${dois(p.mes)}, ${hhmm(p)}`
}

/** "25/11/2026" */
export function dataCompleta(iso: string | null | undefined): string {
  if (!iso) return '—'
  const p = partesNoFuso(iso)
  return `${dois(p.dia)}/${dois(p.mes)}/${p.ano}`
}

/** "25/11" */
export function diaMes(chave: string): string {
  const [, m, d] = chave.split('-')
  return `${Number(d)}/${Number(m)}`
}

export const saudacao = (agora: Date = agoraDoServidor()) => {
  const h = partesNoFuso(agora).hora
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const nomeDoMes = (agora: Date = agoraDoServidor()) => MESES[partesNoFuso(agora).mes - 1]

/** O mês de `iso` é o mesmo de `agora` (pelo calendário da loja)? */
export function mesmoMes(iso: string | null | undefined, agora: Date = agoraDoServidor()): boolean {
  if (!iso) return false
  const a = partesNoFuso(iso)
  const b = partesNoFuso(agora)
  return a.ano === b.ano && a.mes === b.mes
}

/** Os últimos `n` dias (do mais antigo para hoje), como 'AAAA-MM-DD' no fuso da loja. */
export function ultimosDias(n: number, agora: Date = agoraDoServidor()): string[] {
  const p = partesNoFuso(agora)
  const hoje = Date.UTC(p.ano, p.mes - 1, p.dia)
  return Array.from({ length: n }, (_, i) => new Date(hoje - (n - 1 - i) * DIA_MS).toISOString().slice(0, 10))
}
