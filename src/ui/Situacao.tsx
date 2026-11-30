import type { ReactNode } from 'react'
import { cx } from './cx'

export type TomSituacao = 'positivo' | 'erro' | 'aviso' | 'info' | 'apagado'

export interface SituacaoProps {
  tom?: TomSituacao
  children: ReactNode
  className?: string
}

const PONTO: Record<TomSituacao, string> = {
  positivo: 'bg-positivo',
  erro: 'bg-erro',
  aviso: 'bg-aviso',
  info: 'bg-pergunta',
  apagado: 'bg-apagado',
}

/** Situação: ponto de 8 px e texto. Nunca pílula colorida. Ex.: Finalizada, Cancelada, Pendente. */
export function Situacao({ tom = 'positivo', children, className }: SituacaoProps) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 text-celula', tom === 'apagado' ? 'text-secundario' : 'text-tinta', className)}>
      <span aria-hidden className={cx('size-2 shrink-0 rounded-full', PONTO[tom])} />
      {children}
    </span>
  )
}
