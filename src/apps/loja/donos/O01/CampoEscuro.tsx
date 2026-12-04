// promover: campo de texto da Loja sobre fundo preto (O01; serve também para a C01 do colaborador).
import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { cx, Icone } from '@/ui'

export interface CampoEscuroProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  rotulo: string
  erro?: string
  /** Com type="password": botão para mostrar e esconder o que foi digitado. */
  alternarSenha?: boolean
  ajuda?: ReactNode
}

export const CampoEscuro = forwardRef<HTMLInputElement, CampoEscuroProps>(function CampoEscuro(
  { rotulo, erro, alternarSenha, ajuda, className, id, type = 'text', ...resto },
  ref,
) {
  const automatico = useId()
  const idCampo = id ?? automatico
  const idMensagem = `${idCampo}-mensagem`
  const [visivel, setVisivel] = useState(false)
  const tipo = alternarSenha && visivel ? 'text' : type
  const mensagem = erro ?? ajuda
  return (
    <div className={cx('flex min-w-0 flex-col gap-1.5 text-left', className)}>
      <label htmlFor={idCampo} className="text-[13px] font-medium text-white/75">
        {rotulo}
      </label>
      <div className="relative flex items-center">
        <input
          ref={ref}
          id={idCampo}
          type={tipo}
          aria-invalid={erro ? true : undefined}
          aria-describedby={mensagem ? idMensagem : undefined}
          {...resto}
          className={cx(
            'h-12 w-full min-w-0 rounded-controle border-[1.5px] bg-loja-preto-2 text-base text-white outline-none tablet:text-[15px]',
            'placeholder:text-white/40 transition-[border-color,box-shadow] duration-150 ease-padrao',
            'focus:border-loja-verde focus:shadow-[0_0_0_3px_rgb(52_146_94/0.25)] focus-visible:outline-none',
            'disabled:opacity-60',
            erro ? 'border-[#ff7b7d]' : 'border-white/15',
            alternarSenha ? 'pl-3.5 pr-12' : 'px-3.5',
          )}
        />
        {alternarSenha && (
          <button
            type="button"
            onClick={() => setVisivel((v) => !v)}
            aria-label={visivel ? 'Esconder a senha' : 'Mostrar a senha'}
            aria-pressed={visivel}
            className="absolute right-1 grid size-10 place-items-center rounded-controle text-white/65 transition-colors duration-150 ease-padrao hover:text-white"
          >
            <Icone nome={visivel ? 'olho-fechado' : 'olho'} tamanho={18} />
          </button>
        )}
      </div>
      {mensagem && (
        <p id={idMensagem} className={cx('text-xs', erro ? 'font-medium text-[#ff7b7d]' : 'text-white/55')}>
          {mensagem}
        </p>
      )}
    </div>
  )
})
