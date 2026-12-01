// Datas da H02 sempre a partir da hora do servidor (agora de inicio_hoje), no fuso da loja.
const FUSO = 'America/Recife'
const SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

interface Partes {
  ano: number
  mes: number
  dia: number
  hora: string
  minuto: string
  semana: number
}

export function partes(iso: string): Partes {
  const d = new Date(iso)
  const f = new Intl.DateTimeFormat('en-US', { timeZone: FUSO, year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' })
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]))
  const semana = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday)
  return { ano: Number(p.year), mes: Number(p.month), dia: Number(p.day), hora: p.hour.padStart(2, '0'), minuto: p.minute.padStart(2, '0'), semana }
}

/** "Segunda, 24 de novembro de 2026" */
export function dataPorExtenso(iso: string): string {
  const p = partes(iso)
  return `${SEMANA[p.semana]}, ${p.dia} de ${MESES[p.mes - 1]} de ${p.ano}`
}

/** "17:42" */
export function hora(iso: string): string {
  const p = partes(iso)
  return `${p.hora}:${p.minuto}`
}

const diaNum = (p: Partes) => Date.UTC(p.ano, p.mes - 1, p.dia) / 86400000

/** "hoje 09:12", "ontem 18:40", "22/11 21:05" (relativo ao dia do servidor). */
export function quando(iso: string, agoraServidor: string): string {
  const p = partes(iso)
  const diff = diaNum(partes(agoraServidor)) - diaNum(p)
  const h = `${p.hora}:${p.minuto}`
  if (diff === 0) return `hoje ${h}`
  if (diff === 1) return `ontem ${h}`
  return `${String(p.dia).padStart(2, '0')}/${String(p.mes).padStart(2, '0')} ${h}`
}

export function terminal(n: number): string {
  return `Terminal ${String(n).padStart(2, '0')}`
}

/** 36,9% */
export function porcento(parte: number, total: number): string {
  if (!total) return '0,0%'
  return `${((parte / total) * 100).toFixed(1).replace('.', ',')}%`
}
