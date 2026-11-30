import { forwardRef, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cx } from '../cx'
import { Icone, type NomeIcone } from '../Icone'

export type VarianteBotaoLoja = 'verde' | 'escuro' | 'amarelo' | 'contorno' | 'texto'
/** compacto 36 · normal 40 · medio 44 (chamadas para o WhatsApp) · grande 48 (barra fixa do celular). */
export type TamanhoBotaoLoja = 'compacto' | 'normal' | 'medio' | 'grande'

interface AparenciaBotaoLoja {
  /** verde = ação principal (Continuar, Ver produtos); escuro = Adicionar ao carrinho. Padrão: escuro. */
  variante?: VarianteBotaoLoja
  tamanho?: TamanhoBotaoLoja
  icone?: NomeIcone
  larguraTotal?: boolean
  children?: ReactNode
}

export interface BotaoLojaProps extends AparenciaBotaoLoja, ButtonHTMLAttributes<HTMLButtonElement> {}
export interface LinkBotaoLojaProps extends AparenciaBotaoLoja, AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string
}

const VARIANTES: Record<VarianteBotaoLoja, string> = {
  verde: 'bg-loja-verde-botao text-white hover:bg-loja-verde-escuro',
  escuro: 'bg-loja-preto text-white hover:bg-loja-verde-botao',
  amarelo: 'bg-loja-amarelo text-loja-preto hover:bg-[#f0b300]',
  contorno: 'border-[1.5px] border-loja-texto bg-loja-cartao text-loja-texto hover:bg-loja-campo',
  texto: 'font-semibold text-loja-verde-escuro hover:underline',
}

const ALTURAS: Record<TamanhoBotaoLoja, string> = { compacto: 'h-9 text-[13px]', normal: 'h-10 text-sm', medio: 'h-11 text-[15px]', grande: 'h-12 text-[15px]' }
const RECUOS: Record<TamanhoBotaoLoja, string> = { compacto: 'px-4', normal: 'px-5', medio: 'px-5', grande: 'px-6' }

/** As classes do botão da Loja, para quem precisa da mesma cara noutro elemento. */
export function classesBotaoLoja({ variante = 'escuro', tamanho = 'normal', larguraTotal }: Omit<AparenciaBotaoLoja, 'icone' | 'children'> = {}): string {
  return cx(
    'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-controle font-medium',
    'transition-[background-color,color,transform] duration-150 ease-padrao active:scale-[0.98]',
    ALTURAS[tamanho],
    variante !== 'texto' && RECUOS[tamanho],
    VARIANTES[variante],
    larguraTotal && 'w-full',
  )
}

/** Botão da Loja: raio 8, Poppins 500. Sem sombra e sem gradiente. */
export const BotaoLoja = forwardRef<HTMLButtonElement, BotaoLojaProps>(function BotaoLoja(
  { variante, tamanho, icone, larguraTotal, className, children, type = 'button', ...resto },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      {...resto}
      className={cx(
        classesBotaoLoja({ variante, tamanho, larguraTotal }),
        'disabled:cursor-not-allowed disabled:bg-loja-linha disabled:text-loja-apagado disabled:active:scale-100',
        className,
      )}
    >
      {icone && <Icone nome={icone} tamanho={18} />}
      {children}
    </button>
  )
})

/** Link com a cara do BotaoLoja (ex.: wa.me, página externa). Para rota interna, use classesBotaoLoja num <Link>. */
export const LinkBotaoLoja = forwardRef<HTMLAnchorElement, LinkBotaoLojaProps>(function LinkBotaoLoja(
  { variante, tamanho, icone, larguraTotal, className, children, ...resto },
  ref,
) {
  return (
    <a ref={ref} {...resto} className={cx(classesBotaoLoja({ variante, tamanho, larguraTotal }), className)}>
      {icone && <Icone nome={icone} tamanho={18} />}
      {children}
    </a>
  )
})
