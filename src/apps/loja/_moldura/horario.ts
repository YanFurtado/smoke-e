import type { HorarioLoja } from './stub-rpc'

/** As duas lojas ficam em UTC-3 sem horário de verão (PE e BA). */
const FUSO = 'America/Recife'

/** 8 → '08h', 23 → '23h', 24 → '00h' (como no protótipo). */
export function hora(h: number): string {
  return h >= 24 ? '00h' : `${String(h).padStart(2, '0')}h`
}

interface Agora {
  domingo: boolean
  horas: number
}

function agoraNaLoja(data: Date): Agora {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: FUSO,
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(data)
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? ''
  return { domingo: valor('weekday') === 'Sun', horas: Number(valor('hour')) + Number(valor('minute')) / 60 }
}

export interface SituacaoHorario {
  aberta: boolean
  /** "Aberto até 23h" ou "Fechado · abre às 08h" */
  texto: string
}

/** Situação da loja agora, na hora local da loja. */
export function situacaoHorario(horario: HorarioLoja, agora: Date = new Date()): SituacaoHorario {
  const { domingo, horas } = agoraNaLoja(agora)
  const [abre, fecha] = domingo ? horario.domingo : horario.semana
  if (horas >= abre && horas < fecha) return { aberta: true, texto: `Aberto até ${hora(fecha)}` }
  if (horas < abre) return { aberta: false, texto: `Fechado · abre às ${hora(abre)}` }
  // depois de fechar: abre no dia seguinte (sábado → domingo, domingo → segunda)
  const amanhaDomingo = agoraNaLoja(new Date(agora.getTime() + 24 * 3600 * 1000)).domingo
  const [abreAmanha] = amanhaDomingo ? horario.domingo : horario.semana
  return { aberta: false, texto: `Fechado · abre amanhã às ${hora(abreAmanha)}` }
}
