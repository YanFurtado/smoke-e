import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { cx } from './cx'
import { Icone, type NomeIcone } from './Icone'

export interface CampoProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  rotulo?: string
  /** Mensagem de erro embaixo do campo (borda vermelha). */
  erro?: string
  /** Texto de ajuda embaixo do campo (some quando há erro). */
  ajuda?: string
  /** Ícone à esquerda dentro do campo. */
  icone?: NomeIcone
  /** Texto ou elemento à direita dentro do campo (ex.: "UN", "%"). */
  sufixo?: ReactNode
  /** Menlo, para códigos e valores. */
  mono?: boolean
  /** 48 de altura e texto 18 (valor na tela de pagamento). */
  grande?: boolean
  /** Classe do contêiner externo (rótulo + campo + mensagem). */
  className?: string
}

/** Campo de texto: rótulo 13 acima, caixa 40 com raio 8, foco com a cor do aplicativo. */
export const Campo = forwardRef<HTMLInputElement, CampoProps>(function Campo(
  { rotulo, erro, ajuda, icone, sufixo, mono, grande, className, id, readOnly, disabled, ...resto },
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
          'relative flex items-center rounded-controle border transition-colors duration-150 ease-padrao',
          'focus-within:border-app focus-within:ring-1 focus-within:ring-app',
          erro ? 'border-erro' : 'border-linha-forte',
          readOnly || disabled ? 'bg-campo' : 'bg-cartao',
          disabled && 'opacity-60',
          grande ? 'h-12' : 'h-10',
        )}
      >
        {icone && <Icone nome={icone} className="pointer-events-none absolute left-3 text-apagado" />}
        <input
          ref={ref}
          id={idCampo}
          readOnly={readOnly}
          disabled={disabled}
          aria-invalid={erro ? true : undefined}
          aria-describedby={mensagem ? idMensagem : undefined}
          {...resto}
          className={cx(
            'h-full w-full min-w-0 rounded-controle bg-transparent text-tinta outline-none placeholder:text-apagado',
            'focus-visible:outline-none disabled:cursor-not-allowed',
            // 16 px no celular evita o zoom automático do iOS
            grande ? 'text-lg' : 'text-base tablet:text-corpo',
            mono && 'font-mono',
            icone ? 'pl-9' : 'pl-3',
            sufixo ? 'pr-2' : 'pr-3',
          )}
        />
        {sufixo && <span className="shrink-0 pr-3 font-mono text-celula text-apagado">{sufixo}</span>}
      </div>
      {mensagem && (
        <p id={idMensagem} className={cx('text-meta', erro ? 'text-erro' : 'text-apagado')}>
          {mensagem}
        </p>
      )}
    </div>
  )
})
