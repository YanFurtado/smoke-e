// promover: tecla desenhada (keycap), a assinatura da direção visual. Só no rodapé, nos botões e nas janelas.

const NOME: Record<string, string> = { Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', PageUp: 'PgUp', PageDown: 'PgDn' }

export function Tecla({
  tecla,
  escura = false,
  className = '',
  'aria-hidden': ariaHidden,
}: {
  tecla: string
  escura?: boolean
  className?: string
  /** Dentro de botão a tecla é só desenho: o botão leva aria-keyshortcuts. */
  'aria-hidden'?: boolean
}) {
  return (
    <kbd
      aria-hidden={ariaHidden || undefined}
      className={`mono inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded px-[5px] text-[11px] leading-[14px] font-medium ${
        escura ? 'bg-[#2a2925] text-(--fundo)' : 'bg-(--cartao) text-(--texto-2)'
      } ${className}`}
      style={{
        boxShadow: escura
          ? 'inset 0 -2px 0 rgb(0 0 0 / 0.25)'
          : 'inset 0 0 0 1px var(--linha-tecla), inset 0 -2px 0 var(--linha)',
      }}
    >
      {NOME[tecla] ?? tecla}
    </kbd>
  )
}
