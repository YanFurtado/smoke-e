// Ajudas para transformar as respostas das RPCs nas linhas das definições.

import { centavos } from '../formatos'
import type { FiltrosRelatorio, Linha, ValorCelula } from '../tipos'

export const texto = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v))
export const valor = (v: unknown): ValorCelula => (v === null || v === undefined ? null : (v as ValorCelula))

/** Reais (texto com 2 casas) a partir de centavos. */
export const reaisDe = (c: number): string => (c / 100).toFixed(2)

/** a − b em reais, calculado em centavos. */
export function diferenca(a: unknown, b: unknown): string | null {
  const ca = centavos(valor(a))
  const cb = centavos(valor(b))
  return ca === null || cb === null ? null : reaisDe(ca - cb)
}

/** (novo − anterior) ÷ anterior, em fração; null sem base. */
export function variacao(anterior: unknown, novo: unknown): number | null {
  const a = centavos(valor(anterior))
  const n = centavos(valor(novo))
  return a === null || n === null || a === 0 ? null : (n - a) / a
}

const ROTULOS: Record<string, string> = {
  // locais (D1: só Frente e Fundo)
  frente: 'Frente de loja',
  fundo: 'Fundo de loja',
  // movimentos
  entrada: 'Entrada',
  saida: 'Saída',
  sangria: 'Sangria',
  suprimento: 'Suprimento',
  // motivos de entrada e saída manual
  compra_sem_nota: 'Compra sem nota',
  devolucao_cliente: 'Devolução de cliente',
  bonificacao: 'Bonificação',
  ajuste_inventario: 'Ajuste de inventário',
  transferencia_outra_loja: 'Transferência de outra loja',
  perda_avaria: 'Perda ou avaria',
  vencido: 'Vencido',
  uso_interno: 'Uso interno',
  brinde_amostra: 'Brinde ou amostra',
  furto_extravio: 'Furto ou extravio',
  outro: 'Outro',
  // situações
  transferido: 'Transferido',
  desfeito: 'Desfeito',
  aberta: 'Em aberto',
  paga: 'Paga',
  cancelada: 'Cancelada',
  aberto: 'Aberto',
  fechado: 'Fechado',
  fechado_automaticamente: 'Fechado à meia-noite',
}

/** Código do banco em texto para a folha ("compra_sem_nota" vira "Compra sem nota"). */
export function rotulo(codigo: unknown): string | null {
  const c = texto(codigo)
  if (!c) return null
  if (ROTULOS[c]) return ROTULOS[c]
  const t = c.replace(/_/g, ' ')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/**
 * Algumas consultas não filtram por operador no banco (ex.: precos_alterados, caixa_geral).
 * Nelas o filtro vale pelo nome do usuário que fez (nomes não repetem: usuarios_nome_unico).
 */
export function doOperador(linhas: Linha[], f: FiltrosRelatorio, chave = 'usuario'): Linha[] {
  if (!f.operadorId) return linhas
  const nome = (f.operadorNome ?? '').toLowerCase()
  return linhas.filter((l) => String(l[chave] ?? '').toLowerCase() === nome)
}

/** Datas 'AAAA-MM-DD' de inicio a fim, inclusive. */
export function diasDoPeriodo(inicio: string, fim: string): string[] {
  const dias: string[] = []
  const d = new Date(`${inicio}T12:00:00Z`)
  const ultimo = new Date(`${fim}T12:00:00Z`)
  while (d <= ultimo && dias.length < 400) {
    dias.push(d.toISOString().slice(0, 10))
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return dias
}
