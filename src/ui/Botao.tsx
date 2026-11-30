import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cx } from './cx'
import { Icone, type NomeIcone } from './Icone'
import { Tecla } from './Tecla'

export type VarianteBotao = 'principal' | 'escuro' | 'secundario' | 'fantasma' | 'perigo'
/** compacto 32 (40 no toque) · normal 40 · venda 64 (Formas de pagamento na tela de venda) */
export type TamanhoBotao = 'compacto' | 'normal' | 'venda'

export interface BotaoProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** principal = cor do aplicativo (um por tela). Padrão: secundario. */
  variante?: VarianteBotao
  tamanho?: TamanhoBotao
  /** Tecla desenhada ao lado do texto (só visual; o atalho é registrado com useTeclas). */
  tecla?: string
  icone?: NomeIcone
  /** Segunda linha menor (ex.: "Finalizar a venda"). */
  sub?: ReactNode
  larguraTotal?: boolean
  children?: ReactNode
}

const VARIANTES: Record<VarianteBotao, string> = {
  principal: 'bg-app text-white hover:bg-app-forte',
  escuro: 'bg-tinta text-sobre-escuro hover:bg-tinta-hover',
  secundario: 'border border-linha bg-cartao text-tinta hover:bg-campo',
  fantasma: 'text-secundario hover:bg-campo hover:text-tinta',
  perigo: 'border border-erro/35 bg-cartao text-erro hover:bg-erro/5',
}

const TAMANHOS: Record<TamanhoBotao, string> = {
  compacto: 'h-10 px-3 computador:h-8',
  normal: 'h-10 px-4',
  venda: 'min-h-16 px-6 py-2',
}

/** Botão do PDV. Raio 8, Inter 14/500, sem ponto final no texto. */
export const Botao = forwardRef<HTMLButtonElement, BotaoProps>(function Botao(
  { variante = 'secundario', tamanho = 'normal', tecla, icone, sub, larguraTotal, className, children, type = 'button', ...resto },
  ref,
) {
  const teclaEscura = variante === 'principal' || variante === 'escuro'
  return (
    <button
      ref={ref}
      type={type}
      aria-keyshortcuts={tecla}
      {...resto}
      className={cx(
        'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-controle text-corpo font-medium',
        'transition-colors duration-150 ease-padrao disabled:cursor-not-allowed disabled:opacity-45',
        sub ? 'flex-col gap-0.5' : '',
        VARIANTES[variante],
        TAMANHOS[tamanho],
        larguraTotal && 'w-full',
        className,
      )}
    >
      <span className="inline-flex items-center gap-2">
        {icone && <Icone nome={icone} className={variante === 'secundario' ? 'text-secundario' : undefined} />}
        {children != null && <span>{children}</span>}
        {tecla && (
          <Tecla escura={teclaEscura} aria-hidden>
            {tecla}
          </Tecla>
        )}
      </span>
      {sub && <span className="text-meta font-normal opacity-80">{sub}</span>}
    </button>
  )
})
