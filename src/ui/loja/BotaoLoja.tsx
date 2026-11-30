import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cx } from '../cx'
import { Icone, type NomeIcone } from '../Icone'

export type VarianteBotaoLoja = 'verde' | 'escuro' | 'amarelo' | 'contorno' | 'texto'

export interface BotaoLojaProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** verde = ação principal (Continuar, Ver produtos); escuro = Adicionar ao carrinho. Padrão: escuro. */
  variante?: VarianteBotaoLoja
  /** compacto 36 · normal 40 · grande 48 (barra fixa do celular). */
  tamanho?: 'compacto' | 'normal' | 'grande'
  icone?: NomeIcone
  larguraTotal?: boolean
  children?: ReactNode
}

const VARIANTES: Record<VarianteBotaoLoja, string> = {
  verde: 'bg-loja-verde-botao text-white hover:bg-loja-verde-escuro',
  escuro: 'bg-loja-preto text-white hover:bg-loja-verde-botao',
  amarelo: 'bg-loja-amarelo text-loja-preto hover:bg-[#f0b300]',
  contorno: 'border-[1.5px] border-loja-texto bg-loja-cartao text-loja-texto hover:bg-loja-campo',
  texto: 'px-0 font-semibold text-loja-verde-escuro hover:underline',
}

const TAMANHOS = { compacto: 'h-9 px-4 text-[13px]', normal: 'h-10 px-5 text-sm', grande: 'h-12 px-6 text-[15px]' }

/** Botão da Loja: raio 8, Poppins 500. Sem sombra e sem gradiente. */
export const BotaoLoja = forwardRef<HTMLButtonElement, BotaoLojaProps>(function BotaoLoja(
  { variante = 'escuro', tamanho = 'normal', icone, larguraTotal, className, children, type = 'button', ...resto },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      {...resto}
      className={cx(
        'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-controle font-medium',
        'transition-[background-color,color,transform] duration-150 ease-padrao active:scale-[0.98]',
        'disabled:cursor-not-allowed disabled:bg-loja-linha disabled:text-loja-apagado disabled:active:scale-100',
        TAMANHOS[tamanho],
        VARIANTES[variante],
        larguraTotal && 'w-full',
        className,
      )}
    >
      {icone && <Icone nome={icone} tamanho={18} />}
      {children}
    </button>
  )
})
