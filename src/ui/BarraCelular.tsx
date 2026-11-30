import type { ReactNode } from 'react'
import { cx } from './cx'

export interface BarraCelularProps {
  /** Linha pequena acima do valor. Ex.: "7 itens". */
  legenda?: ReactNode
  /** O valor grande (28). Ex.: reais(100). */
  valor: ReactNode
  /** O botão principal (Botao variante="principal"). */
  children: ReactNode
  className?: string
}

/**
 * Celular: barra fixa embaixo com o total e o botão principal (no lugar do rodapé de teclas).
 * Some no tablet e no computador. A tela deve reservar 88 px embaixo (pb-[88px] tablet:pb-0).
 */
export function BarraCelular({ legenda, valor, children, className }: BarraCelularProps) {
  return (
    <div
      className={cx(
        'fixed inset-x-0 bottom-0 z-30 flex min-h-[88px] items-center justify-between gap-3 border-t border-linha bg-cartao px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] tablet:hidden',
        className,
      )}
    >
      <div className="flex min-w-0 flex-col">
        {legenda && <span className="text-meta text-apagado">{legenda}</span>}
        <span className="numeros truncate text-total-celular font-medium">{valor}</span>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}
