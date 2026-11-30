import { forwardRef, useId, type InputHTMLAttributes } from 'react'
import { cx } from '../cx'
import { Icone, type NomeIcone } from '../Icone'

export interface CampoLojaProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  rotulo?: string
  erro?: string
  ajuda?: string
  icone?: NomeIcone
  className?: string
}

/** Campo da Loja (checkout, busca): 48 de altura, borda de 1,5, foco verde. Texto de 16 no celular (sem zoom no iOS). */
export const CampoLoja = forwardRef<HTMLInputElement, CampoLojaProps>(function CampoLoja(
  { rotulo, erro, ajuda, icone, className, id, ...resto },
  ref,
) {
  const automatico = useId()
  const idCampo = id ?? automatico
  const idMensagem = `${idCampo}-mensagem`
  const mensagem = erro ?? ajuda
  return (
    <div className={cx('flex min-w-0 flex-col gap-1.5', className)}>
      {rotulo && (
        <label htmlFor={idCampo} className="text-[13px] font-medium text-loja-secundario">
          {rotulo}
        </label>
      )}
      <div className="relative flex items-center">
        {icone && <Icone nome={icone} tamanho={18} className="pointer-events-none absolute left-3.5 text-loja-apagado" />}
        <input
          ref={ref}
          id={idCampo}
          aria-invalid={erro ? true : undefined}
          aria-describedby={mensagem ? idMensagem : undefined}
          {...resto}
          className={cx(
            'h-12 w-full min-w-0 rounded-controle border-[1.5px] bg-loja-cartao text-base text-loja-texto outline-none tablet:text-[15px]',
            'placeholder:text-loja-apagado transition-[border-color,box-shadow] duration-150 ease-padrao',
            'focus:border-loja-verde-botao focus:shadow-[0_0_0_3px_rgb(52_146_94/0.15)] focus-visible:outline-none',
            erro ? 'border-loja-erro' : 'border-loja-linha',
            icone ? 'pl-11 pr-3.5' : 'px-3.5',
          )}
        />
      </div>
      {mensagem && (
        <p id={idMensagem} className={cx('text-xs', erro ? 'font-medium text-loja-erro' : 'text-loja-apagado')}>
          {mensagem}
        </p>
      )}
    </div>
  )
})
