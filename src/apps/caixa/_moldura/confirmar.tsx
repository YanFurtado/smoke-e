// Sim/Não chamado de qualquer tela do caixa:
//
//   const confirmar = useConfirmar()
//   if (await confirmar({ pergunta: 'Cancelar o cupom?', perigo: true })) { ... }
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { SimNao, type SimNaoProps } from './componentes/SimNao'

export type PedidoConfirmacao = Omit<SimNaoProps, 'aoResponder'>

type Confirmar = (pedido: PedidoConfirmacao) => Promise<boolean>

const ConfirmarContext = createContext<Confirmar | null>(null)

export function ProvedorConfirmar({ children }: { children: ReactNode }) {
  const [aberto, setAberto] = useState<PedidoConfirmacao | null>(null)
  const resolver = useRef<((sim: boolean) => void) | null>(null)

  const confirmar = useCallback<Confirmar>((pedido) => {
    // Um Sim/Não por vez: se já havia um aberto, ele conta como "Não".
    resolver.current?.(false)
    setAberto(pedido)
    return new Promise<boolean>((res) => {
      resolver.current = res
    })
  }, [])

  const responder = (sim: boolean) => {
    const r = resolver.current
    resolver.current = null
    setAberto(null)
    r?.(sim)
  }

  return (
    <ConfirmarContext.Provider value={confirmar}>
      {children}
      {aberto && <SimNao {...aberto} aoResponder={responder} />}
    </ConfirmarContext.Provider>
  )
}

export function useConfirmar(): Confirmar {
  const c = useContext(ConfirmarContext)
  if (!c) throw new Error('useConfirmar só funciona dentro da moldura do caixa.')
  return c
}
