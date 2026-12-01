// Recado de uma tela para a ficha (H14) que está logo atrás no histórico: a H15 volta com "navigate(-1)", que não leva
// estado, então o aviso "Baixa feita. Recibo 0144" espera aqui até a ficha abrir e pegar. Vale uma vez.
import type { TomAviso } from '@/ui'

export interface Recado {
  tom: TomAviso
  titulo: string
  texto?: string
}

let guardado: Recado | null = null

export function deixarRecado(r: Recado) {
  guardado = r
}

/** Pega o recado e o esquece. Chame num efeito (useEffect), não durante a renderização. */
export function pegarRecado(): Recado | null {
  const r = guardado
  guardado = null
  return r
}
