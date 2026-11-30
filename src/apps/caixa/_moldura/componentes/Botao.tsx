// promover: botão da direção visual. principal (cor do aplicativo), escuro (tinta), secundário (cartão + linha fina), perigo.
import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { Tecla } from './Tecla'

type Tipo = 'principal' | 'escuro' | 'secundario' | 'perigo'

const ESTILO: Record<Tipo, string> = {
  principal: 'bg-(--cor-app) text-white hover:brightness-110',
  escuro: 'bg-(--texto) text-(--fundo) hover:bg-[#33312c]',
  secundario: 'bg-(--cartao) text-(--texto) ring-1 ring-inset ring-(--linha) hover:bg-(--campo)',
  perigo: 'bg-(--cartao) text-(--erro) ring-1 ring-inset ring-[rgb(180_51_47/0.35)] hover:bg-[#fbf3f2]',
}

export interface BotaoProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tipo?: Tipo
  /** Tecla desenhada ao lado do texto (ex.: 'S', 'F3'). */
  tecla?: string
}

export const Botao = forwardRef<HTMLButtonElement, BotaoProps>(function Botao(
  { tipo = 'secundario', tecla, className = '', children, type = 'button', ...resto },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-keyshortcuts={tecla}
      className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-[14px] leading-5 font-medium transition-[background-color,filter] duration-150 ease-(--curva) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--cor-app) disabled:opacity-45 ${ESTILO[tipo]} ${className}`}
      {...resto}
    >
      {children}
      {tecla && <Tecla tecla={tecla} escura={tipo === 'principal' || tipo === 'escuro'} aria-hidden />}
    </button>
  )
})
