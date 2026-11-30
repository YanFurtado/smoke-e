import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react'
import { cx } from './cx'
import { Icone } from './Icone'

export interface MarcacaoProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  rotulo: ReactNode
  className?: string
}

/** Caixa de marcar (checkbox nativo por baixo). */
export const Marcacao = forwardRef<HTMLInputElement, MarcacaoProps>(function Marcacao({ rotulo, className, ...resto }, ref) {
  return (
    <label className={cx('inline-flex min-h-10 cursor-pointer items-center gap-2.5 text-corpo computador:min-h-0', className)}>
      <span className="relative inline-flex size-[18px] shrink-0">
        <input
          ref={ref}
          type="checkbox"
          {...resto}
          className="peer absolute inset-0 m-0 cursor-pointer appearance-none rounded-tecla border border-tinta/30 bg-cartao checked:border-app checked:bg-app disabled:cursor-not-allowed disabled:opacity-45"
        />
        <Icone nome="ok" tamanho={14} className="pointer-events-none absolute left-0.5 top-0.5 hidden text-white peer-checked:block" />
      </span>
      <span>{rotulo}</span>
    </label>
  )
})
