import { forwardRef, useId, type ReactNode, type SelectHTMLAttributes } from 'react'
import { cx } from './cx'
import { Icone } from './Icone'

export interface CampoSelecaoProps extends SelectHTMLAttributes<HTMLSelectElement> {
  rotulo?: string
  erro?: string
  ajuda?: string
  /** <option> nativas. */
  children: ReactNode
  className?: string
}

/** Lista de escolha nativa no mesmo desenho do Campo (ex.: Forma: Dinheiro). */
export const CampoSelecao = forwardRef<HTMLSelectElement, CampoSelecaoProps>(function CampoSelecao(
  { rotulo, erro, ajuda, className, id, children, disabled, ...resto },
  ref,
) {
  const automatico = useId()
  const idCampo = id ?? automatico
  const idMensagem = `${idCampo}-mensagem`
  const mensagem = erro ?? ajuda
  return (
    <div className={cx('flex min-w-0 flex-col gap-1', className)}>
      {rotulo && (
        <label htmlFor={idCampo} className="text-celula leading-4 text-secundario">
          {rotulo}
        </label>
      )}
      <div
        className={cx(
          'relative flex h-10 items-center rounded-controle border transition-colors duration-150 ease-padrao',
          'focus-within:border-app focus-within:ring-1 focus-within:ring-app',
          erro ? 'border-erro' : 'border-linha-forte',
          disabled ? 'bg-campo opacity-60' : 'bg-cartao',
        )}
      >
        <select
          ref={ref}
          id={idCampo}
          disabled={disabled}
          aria-invalid={erro ? true : undefined}
          aria-describedby={mensagem ? idMensagem : undefined}
          {...resto}
          className="h-full w-full cursor-pointer appearance-none rounded-controle bg-transparent pl-3 pr-9 text-base text-tinta outline-none focus-visible:outline-none tablet:text-corpo"
        >
          {children}
        </select>
        <Icone nome="seta-baixo" className="pointer-events-none absolute right-3 text-apagado" />
      </div>
      {mensagem && (
        <p id={idMensagem} className={cx('text-meta', erro ? 'text-erro' : 'text-apagado')}>
          {mensagem}
        </p>
      )}
    </div>
  )
})
