// A situação do caixa vem do useSituacaoCaixa do D01 (src/apps/caixa/movimentos/D01/index.ts), que lê
// terminal_info e o último caixa fechado, com tempo real. Achado por glob para o D23 funcionar antes de
// o D01 chegar ao integracao: sem ele, a tela fica só com "Terminal 01 · data" e o botão leva ao D01.
import { FUSO_DA_LOJA } from '@/apps/caixa/_moldura'

export interface UltimoFechado {
  usuarioNome: string
  fechadoEm: string
  automatico: boolean
}

export interface SituacaoNoD23 {
  situacao: 'carregando' | 'aberto' | 'fechado' | 'sem_caixa' | 'sem_terminal' | 'erro'
  ultimoFechado: UltimoFechado | null
}

type ModuloD01 = { useSituacaoCaixa: () => SituacaoNoD23 }

const d01 = Object.values(import.meta.glob<ModuloD01>('../D01/index.ts', { eager: true }))[0]

const SEM_D01: SituacaoNoD23 = { situacao: 'fechado', ultimoFechado: null }
const semD01 = () => SEM_D01

/** useSituacaoCaixa do D01, ou um substituto parado ('fechado', sem o último caixa) enquanto ele não existe. */
export const useSituacaoDoCaixa: () => SituacaoNoD23 = d01?.useSituacaoCaixa ?? semD01

const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO_DA_LOJA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const data = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO_DA_LOJA, day: '2-digit', month: '2-digit', year: 'numeric' })

/** "Caixa de Arthur · fechado às 18:12 · 24/11/2026" (fuso da loja; nunca o número interno do caixa). */
export function linhaDoFechado(c: UltimoFechado): string {
  const quando = new Date(c.fechadoEm)
  const como = c.automatico ? 'fechado sozinho às' : 'fechado às'
  return `Caixa de ${c.usuarioNome} · ${como} ${hora.format(quando)} · ${data.format(quando)}`
}

/** 24/11/2026 no fuso da loja. */
export function dataCurta(ms: number): string {
  return data.format(new Date(ms))
}
