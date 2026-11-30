import { useSyncExternalStore } from 'react'

/** celular < 768 ≤ tablet < 1280 ≤ computador (mesmos limites de tablet: e computador: no CSS). */
export type Tamanho = 'celular' | 'tablet' | 'computador'

const MQ_TABLET = '(min-width: 48rem)'
const MQ_COMPUTADOR = '(min-width: 80rem)'

function temMatchMedia(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
}

export function tamanhoAtual(): Tamanho {
  if (!temMatchMedia()) return 'computador'
  if (window.matchMedia(MQ_COMPUTADOR).matches) return 'computador'
  if (window.matchMedia(MQ_TABLET).matches) return 'tablet'
  return 'celular'
}

function assinar(aviso: () => void): () => void {
  if (!temMatchMedia()) return () => {}
  const lista = [window.matchMedia(MQ_TABLET), window.matchMedia(MQ_COMPUTADOR)]
  lista.forEach((m) => m.addEventListener?.('change', aviso))
  return () => lista.forEach((m) => m.removeEventListener?.('change', aviso))
}

/**
 * Tamanho da tela atual. Prefira as classes tablet: e computador: no CSS; use isto só quando a
 * estrutura muda (ex.: tabela que vira cartões no celular). Sem matchMedia (testes) devolve 'computador'.
 */
export function useTamanho(): Tamanho {
  return useSyncExternalStore(assinar, tamanhoAtual, () => 'computador')
}
