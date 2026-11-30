import { useRef, type KeyboardEvent } from 'react'
import { cx } from './cx'
import { numero } from './formato'

export interface Aba {
  id: string
  rotulo: string
  contagem?: number
}

export interface AbasProps {
  rotulo: string
  itens: Aba[]
  ativa: string
  aoMudar: (id: string) => void
  /** id do painel controlado por cada aba (aria-controls). */
  idPainel?: (id: string) => string
  className?: string
}

/** Abas com a marca de 2 px na cor do aplicativo (Venda · DAVs emitidos · Fechamento; Frente de loja · Fundo de loja). */
export function Abas({ rotulo, itens, ativa, aoMudar, idPainel, className }: AbasProps) {
  const lista = useRef<HTMLDivElement>(null)

  function mover(e: KeyboardEvent<HTMLDivElement>) {
    const i = itens.findIndex((a) => a.id === ativa)
    let j = i
    if (e.key === 'ArrowRight') j = (i + 1) % itens.length
    else if (e.key === 'ArrowLeft') j = (i - 1 + itens.length) % itens.length
    else if (e.key === 'Home') j = 0
    else if (e.key === 'End') j = itens.length - 1
    else return
    e.preventDefault()
    aoMudar(itens[j].id)
    lista.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[j]?.focus()
  }

  return (
    <div
      ref={lista}
      role="tablist"
      aria-label={rotulo}
      onKeyDown={mover}
      className={cx('flex gap-7 overflow-x-auto border-b border-linha [scrollbar-width:none]', className)}
    >
      {itens.map((a, i) => {
        const ligada = a.id === ativa
        return (
          <button
            key={a.id}
            type="button"
            role="tab"
            aria-selected={ligada}
            aria-controls={idPainel?.(a.id)}
            tabIndex={ligada || (i === 0 && !itens.some((x) => x.id === ativa)) ? 0 : -1}
            onClick={() => aoMudar(a.id)}
            className={cx(
              'relative inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap text-corpo transition-colors duration-150 ease-padrao',
              ligada ? 'font-medium text-tinta' : 'text-secundario hover:text-tinta',
            )}
          >
            {a.rotulo}
            {a.contagem != null && <span className="font-mono text-meta text-apagado">{numero(a.contagem)}</span>}
            {ligada && <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-app" />}
          </button>
        )
      })}
    </div>
  )
}
