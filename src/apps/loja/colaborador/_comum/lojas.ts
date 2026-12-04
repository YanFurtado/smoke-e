/*
  As duas lojas como a área do colaborador mostra ("Loja PNZ", "Petrolina · PE"). Fica aqui, e não no banco,
  porque a C01 aparece antes de qualquer sessão e o colaborador não passa pela portaria do 18+ (que é quem
  carrega as lojas no contexto da vitrine).
*/
import { ehSigla, SIGLAS, type Sigla } from '@/apps/loja/_moldura/dados'

export { SIGLAS, type Sigla }

export interface LojaDoColaborador {
  sigla: Sigla
  codigo: 'PNZ' | 'LEM'
  cidade: string
  uf: string
}

export const LOJAS_DO_COLABORADOR: Record<Sigla, LojaDoColaborador> = {
  pnz: { sigla: 'pnz', codigo: 'PNZ', cidade: 'Petrolina', uf: 'PE' },
  lem: { sigla: 'lem', codigo: 'LEM', cidade: 'Luís Eduardo Magalhães', uf: 'BA' },
}

/** 'PNZ' ou 'pnz' → 'pnz'; qualquer outra coisa → null. */
export function siglaDaLoja(valor: unknown): Sigla | null {
  const s = typeof valor === 'string' ? valor.trim().toLowerCase() : ''
  return ehSigla(s) ? s : null
}

/** 'Petrolina · PE' */
export const nomeDaLoja = (sigla: Sigla) => `${LOJAS_DO_COLABORADOR[sigla].cidade} · ${LOJAS_DO_COLABORADOR[sigla].uf}`
