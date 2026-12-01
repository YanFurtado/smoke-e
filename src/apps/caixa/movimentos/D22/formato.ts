// Horas e datas do servidor no fuso da loja, para as linhas do Fechamento de caixa.
import { FUSO_DA_LOJA } from '@/apps/caixa/_moldura'

export { lerValor, formatarValor, filtrarValor } from '../D01/formato'

const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO_DA_LOJA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const data = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO_DA_LOJA, day: '2-digit', month: '2-digit', year: 'numeric' })

/** "07:58" (fuso da loja). */
export function horaLocal(quando: string | number): string {
  return hora.format(new Date(quando))
}

/** "24/11/2026" (fuso da loja). */
export function dataLocal(quando: string | number): string {
  return data.format(new Date(quando))
}

/** Minutos desde a meia-noite no fuso da loja (para o aviso das 23:30, só de exibição). */
export function minutosDoDia(ms: number): number {
  const [h, m] = horaLocal(ms).split(':').map(Number)
  return h * 60 + m
}

/** "Caixa de Arthur · aberto às 07:58 · 24/11/2026". */
export function cabecalhoDoCaixa(caixaDe: string, abertoEm: string): string {
  return `Caixa de ${caixaDe} · aberto às ${horaLocal(abertoEm)} · ${dataLocal(abertoEm)}`
}
