// promover: botão pequeno com ícone em quadradinho. Cópia do src/apps/caixa/venda/D02/BotaoPequeno.tsx
// (Dicas no Caixa fechado); na promoção os dois viram um só em src/ui.
import type { ReactNode } from 'react'
import { cx, Icone, type NomeIcone } from '@/ui'

export function BotaoPequeno({
  icone,
  children,
  onClick,
  largo = false,
}: {
  icone: NomeIcone
  children: ReactNode
  onClick: () => void
  /** Celular: ocupa a coluna inteira. */
  largo?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'inline-flex h-10 items-center gap-2 rounded-controle border border-linha bg-cartao pr-3 pl-2 text-celula font-medium text-tinta',
        'transition-colors duration-150 ease-padrao hover:bg-campo',
        largo ? 'w-full' : 'w-34',
      )}
    >
      <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-[6px] bg-campo text-secundario">
        <Icone nome={icone} />
      </span>
      {children}
    </button>
  )
}
