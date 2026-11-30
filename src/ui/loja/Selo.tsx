import type { ReactNode } from 'react'
import { cx } from '../cx'

export interface SeloProps {
  children: ReactNode
  /** amarelo = oferta ("3 por 2", "-10%"); escuro = "Esgotado"; verde = "Novo"; claro = informação. */
  tom?: 'amarelo' | 'escuro' | 'verde' | 'claro'
  className?: string
}

const TONS = {
  amarelo: 'bg-loja-amarelo text-loja-preto',
  escuro: 'bg-loja-preto/85 text-white',
  verde: 'bg-loja-verde-botao text-white',
  claro: 'bg-loja-campo text-loja-texto',
}

/** Selo arredondado da vitrine (Poppins 11/700). */
export function Selo({ children, tom = 'amarelo', className }: SeloProps) {
  return (
    <span className={cx('inline-flex h-5 items-center whitespace-nowrap rounded-full px-2 text-[11px] font-bold leading-none', TONS[tom], className)}>
      {children}
    </span>
  )
}
