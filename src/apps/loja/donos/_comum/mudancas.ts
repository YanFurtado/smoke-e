/*
  Aviso entre as peças do painel: quem grava (mudar a situação de um pedido, pagar comissão) avisa, e quem mostra
  números (o topo com "Comissões a pagar" e o selo de pedidos novos, as listas) lê de novo. Também recebe o
  tempo real do banco (pedidos_site), pelo mesmo caminho.
*/
import { useEffect, useRef } from 'react'

export type TipoMudanca = 'pedidos' | 'comissoes' | 'equipe'

const EVENTO = 'donos:mudou'

export function avisarMudanca(tipo: TipoMudanca) {
  window.dispatchEvent(new CustomEvent<TipoMudanca>(EVENTO, { detail: tipo }))
}

/** Chama `aoMudar` quando alguém avisa uma mudança de um dos tipos pedidos. */
export function useAoMudar(tipos: TipoMudanca[], aoMudar: () => void) {
  const fn = useRef(aoMudar)
  fn.current = aoMudar
  const chave = tipos.join(',')
  useEffect(() => {
    const ouvir = (e: Event) => {
      if (chave.split(',').includes((e as CustomEvent<TipoMudanca>).detail)) fn.current()
    }
    window.addEventListener(EVENTO, ouvir)
    return () => window.removeEventListener(EVENTO, ouvir)
  }, [chave])
}
