/*
  Datas e textos do painel dos donos. Toda data e hora vem do servidor (fuso da loja, America/Recife):
  nada aqui lê o relógio do aparelho. "Hoje" é sempre a data da hora que o servidor devolveu.
*/

const FUSO = 'America/Recife'

const fmtData = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' })
const fmtHora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const fmtDiaSemana = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: '2-digit' })
const fmtDiaLongo = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
const fmtMes = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'long', year: 'numeric' })

/** Instante ISO do servidor → data 'AAAA-MM-DD' no fuso da loja. */
export function dataLocal(iso: string): string {
  return fmtData.format(new Date(iso))
}

/** Instante ISO do servidor → '16:24' no fuso da loja. */
export function horaLocal(iso: string): string {
  return fmtHora.format(new Date(iso))
}

/** 'AAAA-MM-DD' → '25/11'. */
export function diaMes(dia: string): string {
  const [, m, d] = dia.split('-')
  return `${d}/${m}`
}

/** 'AAAA-MM-DD' → '25/11/2026'. */
export function dataCompleta(dia: string): string {
  const [a, m, d] = dia.split('-')
  return `${d}/${m}/${a}`
}

/** 'AAAA-MM-DD' → 'sex., 27/11'. */
export function diaSemanaCurto(dia: string): string {
  return fmtDiaSemana.format(new Date(`${dia}T12:00:00Z`))
}

/** 'AAAA-MM-DD' → 'segunda-feira, 30 de novembro'. */
export function diaLongo(dia: string): string {
  return fmtDiaLongo.format(new Date(`${dia}T12:00:00Z`))
}

/** 'AAAA-MM-DD' → 'novembro de 2026'. */
export function mesAno(dia: string): string {
  return fmtMes.format(new Date(`${dia}T12:00:00Z`))
}

/** Soma dias a uma data 'AAAA-MM-DD' (calendário puro, sem fuso). */
export function somarDias(dia: string, dias: number): string {
  const d = new Date(`${dia}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/** Dias entre duas datas 'AAAA-MM-DD' (b − a). */
export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)
}

/** 'time' do banco ('08:30:00') → '08:30'. Vazio fica null. */
export function horaCurta(hora: string | null | undefined): string | null {
  return hora ? hora.slice(0, 5) : null
}

/** 'hoje, 16:24' · 'ontem, 09:10' · '21/11, 13:49', pela data e hora do servidor. */
export function quando(iso: string, agoraIso: string | null): string {
  const dia = dataLocal(iso)
  const hora = horaLocal(iso)
  if (agoraIso) {
    const hoje = dataLocal(agoraIso)
    if (dia === hoje) return `hoje, ${hora}`
    if (dia === somarDias(hoje, -1)) return `ontem, ${hora}`
  }
  return `${diaMes(dia)}, ${hora}`
}

/** 0.6853 → '69%'. */
export function percentual(parte: number, total: number): string {
  if (!total) return '0%'
  return `${Math.round((parte / total) * 100)}%`
}

/** Valor do banco (pode vir como texto numérico) → número. */
export function paraNumero(valor: unknown): number {
  const n = typeof valor === 'number' ? valor : Number(valor)
  return Number.isFinite(n) ? n : 0
}

/** Mesmo recorte do banco (interno.periodo): de quando até hoje. Hoje vem do servidor. */
export function intervaloDoPeriodo(periodo: 'hoje' | 'semana' | 'mes' | 'ano', hoje: string): { de: string; ate: string } {
  if (periodo === 'hoje') return { de: hoje, ate: hoje }
  if (periodo === 'semana') return { de: somarDias(hoje, -6), ate: hoje }
  if (periodo === 'ano') return { de: `${hoje.slice(0, 4)}-01-01`, ate: hoje }
  return { de: `${hoje.slice(0, 7)}-01`, ate: hoje }
}

/** '(87) 98812-4410' a partir de só dígitos (10 ou 11). Fora disso devolve como veio. */
export function telefone(digitos: string): string {
  const d = digitos.replace(/\D/g, '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return digitos
}
