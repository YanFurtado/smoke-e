import type { HTMLAttributes, ReactNode } from 'react'
import { cx } from './cx'

export interface TeclaProps extends HTMLAttributes<HTMLElement> {
  children: ReactNode
  /** Tecla clara sobre fundo escuro (botão principal ou preto). */
  escura?: boolean
}

/** A assinatura do PDV: tecla desenhada (F3, Esc, Enter). Só no rodapé, nos botões e nas janelas. */
export function Tecla({ children, escura = false, className, ...resto }: TeclaProps) {
  return (
    <kbd
      {...resto}
      className={cx(
        'inline-flex h-5 min-w-5 shrink-0 select-none items-center justify-center rounded-tecla border px-[5px]',
        'font-mono text-tecla font-medium shadow-tecla',
        escura ? 'border-white/10 bg-tecla-escura text-sobre-escuro' : 'border-tecla-borda bg-cartao text-secundario',
        className,
      )}
    >
      {children}
    </kbd>
  )
}
