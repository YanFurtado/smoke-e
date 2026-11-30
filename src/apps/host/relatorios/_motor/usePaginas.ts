// Pagina o modelo depois que as fontes da folha carregaram (a medida depende delas).

import { useEffect, useMemo, useState } from 'react'
import { criarMedidor, PILHA_MONO, PILHA_SANS } from './metricas'
import { paginar } from './paginar'
import type { ModeloRelatorio, Pagina } from './tipos'

function fontesDisponiveis(): FontFaceSet | null {
  return typeof document !== 'undefined' && 'fonts' in document && document.fonts ? document.fonts : null
}

export function useFontesProntas(): boolean {
  const [prontas, setProntas] = useState(() => fontesDisponiveis() === null)
  useEffect(() => {
    const fontes = fontesDisponiveis()
    if (!fontes) return
    let vivo = true
    Promise.all([fontes.load(`400 11pt ${PILHA_SANS}`), fontes.load(`400 11pt ${PILHA_MONO}`)])
      .catch(() => undefined)
      .then(() => fontes.ready)
      .finally(() => {
        if (vivo) setProntas(true)
      })
    return () => {
      vivo = false
    }
  }, [])
  return prontas
}

/** Folhas do relatório (null enquanto as fontes carregam). */
export function usePaginas(modelo: ModeloRelatorio | null): Pagina[] | null {
  const prontas = useFontesProntas()
  return useMemo(() => (prontas && modelo ? paginar(modelo, criarMedidor()) : null), [prontas, modelo])
}
