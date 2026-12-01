// promover: recado de uma tela para a ficha (H14) que está logo atrás no histórico.
// A H15 volta com "navigate(-1)", que não leva estado: o aviso "Baixa feita. Recibo 0144" espera aqui até a ficha
// do MESMO cliente abrir e pegar. Vale uma vez e some depois de dois minutos (quem não voltou não vê aviso velho).
import type { TomAviso } from '@/ui'

export interface Recado {
  tom: TomAviso
  titulo: string
  texto?: string
}

const VALIDADE_MS = 2 * 60 * 1000
let guardado: { clienteId: string; recado: Recado; em: number } | null = null

export function deixarRecado(clienteId: string, recado: Recado) {
  guardado = { clienteId, recado, em: Date.now() }
}

/**
 * Pega o recado do cliente e o esquece. Qualquer leitura apaga o que estava guardado: a ficha de outro cliente não
 * mostra o recado alheio e ele não fica esperando por uma ficha que talvez nunca abra.
 * Chame num efeito (useEffect), não durante a renderização.
 */
export function pegarRecado(clienteId: string): Recado | null {
  const g = guardado
  guardado = null
  return g && g.clienteId === clienteId && Date.now() - g.em <= VALIDADE_MS ? g.recado : null
}

/** Esquece o recado (testes). */
export function limparRecado() {
  guardado = null
}
