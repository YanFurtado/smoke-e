// promover
// Botão só de ícone (40 x 40, alvo de toque) e o fechar com a tecla Esc desenhada (barra da H24).

import { Icone, Tecla, type NomeIcone } from '@/ui'

export function BotaoIcone({ rotulo, icone, onClick, disabled }: { rotulo: string; icone: NomeIcone; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      title={rotulo}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex size-10 items-center justify-center rounded-controle text-secundario transition-colors duration-150 ease-padrao hover:bg-cartao hover:text-tinta disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
    >
      <Icone nome={icone} />
    </button>
  )
}

export function BotaoFechar({ aoFechar }: { aoFechar: () => void }) {
  return (
    <button
      type="button"
      onClick={aoFechar}
      aria-label="Fechar"
      aria-keyshortcuts="Escape"
      className="-mr-2 inline-flex h-10 shrink-0 items-center gap-1.5 rounded-controle px-2 text-apagado transition-colors duration-150 ease-padrao hover:bg-campo hover:text-tinta"
    >
      <Icone nome="fechar" />
      <Tecla aria-hidden>Esc</Tecla>
    </button>
  )
}
