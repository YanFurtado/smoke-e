import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react'
import { cx } from './cx'

export interface OpcaoProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  rotulo: ReactNode
  className?: string
}

/** Botão de opção (radio nativo; agrupe com o mesmo name). Ex.: Vencimento único / 2x / 3x. */
export const Opcao = forwardRef<HTMLInputElement, OpcaoProps>(function Opcao({ rotulo, className, ...resto }, ref) {
  return (
    <label className={cx('inline-flex min-h-10 cursor-pointer items-center gap-2.5 text-corpo computador:min-h-0', className)}>
      <span className="relative inline-flex size-[18px] shrink-0">
        <input
          ref={ref}
          type="radio"
          {...resto}
          className="peer absolute inset-0 m-0 cursor-pointer appearance-none rounded-full border border-apagado bg-cartao checked:border-app disabled:cursor-not-allowed disabled:opacity-45"
        />
        <span className="pointer-events-none absolute left-[5px] top-[5px] hidden size-2 rounded-full bg-app peer-checked:block" />
      </span>
      <span>{rotulo}</span>
    </label>
  )
})
