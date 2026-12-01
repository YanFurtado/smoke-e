/*
  Aviso curto embaixo da tela ("Link copiado", "Pedido confirmado"), que some sozinho. A área do colaborador não
  passa pelo topo da vitrine, então não usa o `avisar` do contexto da loja. Fica acima da barra de baixo do celular.
  const { aviso, avisar } = useAvisoRapido()  →  {aviso} em qualquer lugar do JSX; avisar('texto')
*/
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from '@/ui'

export function useAvisoRapido(duracaoMs = 2800): { aviso: ReactNode; avisar: (texto: string, erro?: boolean) => void } {
  const [atual, setAtual] = useState<{ id: number; texto: string; erro: boolean } | null>(null)
  const relogio = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const avisar = useCallback(
    (texto: string, erro = false) => {
      clearTimeout(relogio.current)
      setAtual({ id: Date.now(), texto, erro })
      relogio.current = setTimeout(() => setAtual(null), duracaoMs)
    },
    [duracaoMs],
  )
  useEffect(() => () => clearTimeout(relogio.current), [])
  const aviso = (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-[calc(80px+env(safe-area-inset-bottom))] z-50 flex justify-center tablet:bottom-6">
      {atual && (
        <p
          key={atual.id}
          className={cx(
            'loja-aviso max-w-md rounded-controle px-4 py-3 text-center text-[13px] text-white shadow-[0_8px_24px_rgb(0_0_0/0.25)]',
            atual.erro ? 'bg-loja-erro' : 'bg-loja-preto',
          )}
        >
          {atual.texto}
        </p>
      )}
    </div>
  )
  return { aviso, avisar }
}
