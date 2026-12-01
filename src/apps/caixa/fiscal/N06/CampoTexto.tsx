// promover: cópia do CampoTexto da D20 (pdv-caixa) até o pdv-design subir para src/ui. Campo de várias linhas no desenho do Campo
// de src/ui (rótulo 13, raio 8, foco na cor do aplicativo, erro embaixo). Aqui: motivo do cancelamento da NFC-e.
import { forwardRef, useId, type TextareaHTMLAttributes } from 'react'
import { cx } from '@/ui'

export interface CampoTextoProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  rotulo?: string
  erro?: string
  ajuda?: string
  className?: string
}

export const CampoTexto = forwardRef<HTMLTextAreaElement, CampoTextoProps>(function CampoTexto(
  { rotulo, erro, ajuda, className, id, disabled, rows = 3, ...resto },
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
      <textarea
        ref={ref}
        id={idCampo}
        rows={rows}
        disabled={disabled}
        aria-invalid={erro ? true : undefined}
        aria-describedby={mensagem ? idMensagem : undefined}
        {...resto}
        className={cx(
          'min-h-18 w-full resize-none rounded-controle border px-3 py-2.5 text-base text-tinta outline-none transition-colors duration-150 ease-padrao tablet:text-corpo',
          'focus:border-app focus:ring-1 focus:ring-app disabled:cursor-not-allowed disabled:opacity-60',
          erro ? 'border-erro' : 'border-linha-forte',
          disabled ? 'bg-campo' : 'bg-cartao',
        )}
      />
      {mensagem && (
        <p id={idMensagem} className={cx('text-meta', erro ? 'text-erro' : 'text-apagado')}>
          {mensagem}
        </p>
      )}
    </div>
  )
})
