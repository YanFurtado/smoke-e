import type { ReactNode } from 'react'
import { cx } from './cx'

export interface ChaveProps {
  ligada: boolean
  aoMudar: (ligada: boolean) => void
  rotulo: ReactNode
  /** Explicação menor embaixo (ex.: "Desligada, a forma PRAZO some do caixa"). */
  sub?: ReactNode
  desativada?: boolean
  className?: string
}

/** Chave liga/desliga (role="switch"). A linha toda é clicável e tem 40 de altura no toque. */
export function Chave({ ligada, aoMudar, rotulo, sub, desativada, className }: ChaveProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligada}
      disabled={desativada}
      onClick={() => aoMudar(!ligada)}
      className={cx(
        'group flex min-h-10 items-start gap-3 rounded-controle py-2 text-left disabled:cursor-not-allowed disabled:opacity-45 computador:min-h-0',
        className,
      )}
    >
      <span
        aria-hidden
        className={cx(
          'relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors duration-150 ease-padrao',
          ligada ? 'bg-app' : 'bg-campo shadow-[inset_0_0_0_1px_var(--color-tecla-borda)]',
        )}
      >
        <span
          className={cx(
            'absolute left-0.5 top-0.5 size-4 rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.2)] transition-transform duration-150 ease-padrao',
            ligada ? 'translate-x-4' : 'translate-x-0',
          )}
        />
      </span>
      <span className="flex flex-col">
        <span className="text-corpo text-tinta">{rotulo}</span>
        {sub && <span className="text-meta text-apagado">{sub}</span>}
      </span>
    </button>
  )
}
