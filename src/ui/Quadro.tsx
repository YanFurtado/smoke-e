import type { ReactNode } from 'react'
import { cx } from './cx'

export interface QuadroProps {
  rotulo: string
  /** O número (já formatado). Ex.: "R$ 4.812,40", "412", "29 de 47". */
  valor: ReactNode
  /** Linha pequena embaixo. Ex.: "+8% sobre a segunda passada". */
  nota?: ReactNode
  tom?: 'normal' | 'erro' | 'positivo'
  className?: string
}

/** Quadro de número (HOST e fechamento): rótulo 13, número 28/32 (22/28 no celular, dois por linha), nota 12. */
export function Quadro({ rotulo, valor, nota, tom = 'normal', className }: QuadroProps) {
  return (
    <div className={cx('flex min-h-24 min-w-0 flex-col rounded-cartao border border-linha bg-cartao p-4 tablet:min-h-26 tablet:px-5', className)}>
      <span className="text-celula text-secundario">{rotulo}</span>
      <span
        className={cx(
          'numeros mt-1.5 truncate text-quadro-celular font-medium tablet:text-quadro',
          tom === 'erro' ? 'text-erro' : tom === 'positivo' ? 'text-positivo' : 'text-tinta',
        )}
      >
        {valor}
      </span>
      {nota && <span className="mt-auto pt-1 text-meta text-apagado">{nota}</span>}
    </div>
  )
}
