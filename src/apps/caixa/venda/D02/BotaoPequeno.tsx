// promover: botão pequeno com ícone em quadradinho (Dicas e Fechar caixa no Caixa livre; Dicas no Caixa fechado).
import type { ReactNode } from 'react'

const FOCO = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--cor-app)'

export function BotaoPequeno({
  icone,
  children,
  onClick,
  largo = false,
}: {
  icone: ReactNode
  children: ReactNode
  onClick: () => void
  largo?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-10 items-center gap-2 rounded-lg bg-(--cartao) pr-3 pl-2 text-[13px] leading-5 font-medium ring-1 ring-inset ring-(--linha) transition-colors duration-150 hover:bg-(--campo) ${
        largo ? 'w-full' : 'w-[136px]'
      } ${FOCO}`}
    >
      <span className="grid size-6 shrink-0 place-items-center rounded-md bg-(--campo) text-(--texto-2)">{icone}</span>
      {children}
    </button>
  )
}
