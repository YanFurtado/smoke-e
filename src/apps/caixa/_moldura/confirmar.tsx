// Sim/Não chamado de qualquer tela do caixa, sem cada tela guardar o estado da janela:
//
//   const confirmar = useConfirmar()
//   if (await confirmar({ pergunta: 'Cancelar o cupom?', perigo: true })) { ... }
//
// Usa o SimNao de src/ui (S ou Enter confirma; N ou Esc volta).
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { SimNao, type SimNaoProps } from '@/ui'

export type PedidoConfirmacao = Pick<SimNaoProps, 'pergunta' | 'detalhe' | 'titulo' | 'rotuloSim' | 'rotuloNao' | 'perigo'>

type Confirmar = (pedido: PedidoConfirmacao) => Promise<boolean>

const ConfirmarContext = createContext<Confirmar | null>(null)

export function ProvedorConfirmar({ children }: { children: ReactNode }) {
  const [pedido, setPedido] = useState<PedidoConfirmacao | null>(null)
  const resolver = useRef<((sim: boolean) => void) | null>(null)

  const confirmar = useCallback<Confirmar>((novo) => {
    // Um Sim/Não por vez: o que estava aberto conta como "Não".
    resolver.current?.(false)
    setPedido(novo)
    return new Promise<boolean>((res) => {
      resolver.current = res
    })
  }, [])

  const responder = (sim: boolean) => {
    const r = resolver.current
    resolver.current = null
    setPedido(null)
    r?.(sim)
  }

  return (
    <ConfirmarContext.Provider value={confirmar}>
      {children}
      {pedido && <SimNao aberta {...pedido} aoSim={() => responder(true)} aoNao={() => responder(false)} />}
    </ConfirmarContext.Provider>
  )
}

export function useConfirmar(): Confirmar {
  const c = useContext(ConfirmarContext)
  if (!c) throw new Error('useConfirmar só funciona dentro da moldura do caixa.')
  return c
}
