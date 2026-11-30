import { useRef, type KeyboardEvent } from 'react'
import { cx } from './cx'
import { numero } from './formato'

export interface OpcaoFiltro {
  id: string
  rotulo: string
  contagem?: number
}

export interface FiltrosProps {
  /** Nome do grupo para leitor de tela. Ex.: "Filtrar clientes". */
  rotulo: string
  opcoes: OpcaoFiltro[]
  ativo: string
  aoMudar: (id: string) => void
  className?: string
}

/**
 * Filtros arredondados com a contagem à direita (HOST › Clientes, DAVs emitidos). Um ativo por vez.
 * Setas esquerda/direita trocam; o alvo de toque tem 40 de altura.
 */
export function Filtros({ rotulo, opcoes, ativo, aoMudar, className }: FiltrosProps) {
  const grupo = useRef<HTMLDivElement>(null)

  function mover(e: KeyboardEvent<HTMLDivElement>) {
    const i = opcoes.findIndex((o) => o.id === ativo)
    let j = i
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % opcoes.length
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + opcoes.length) % opcoes.length
    else if (e.key === 'Home') j = 0
    else if (e.key === 'End') j = opcoes.length - 1
    else return
    e.preventDefault()
    aoMudar(opcoes[j].id)
    grupo.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[j]?.focus()
  }

  return (
    <div ref={grupo} role="radiogroup" aria-label={rotulo} onKeyDown={mover} className={cx('flex flex-wrap gap-2', className)}>
      {opcoes.map((o, i) => {
        const ligado = o.id === ativo
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={ligado}
            tabIndex={ligado || (i === 0 && !opcoes.some((x) => x.id === ativo)) ? 0 : -1}
            onClick={() => aoMudar(o.id)}
            className={cx(
              'relative inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full text-celula transition-colors duration-150 ease-padrao',
              "after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
              o.contagem != null ? 'pl-3 pr-1.5' : 'px-3',
              ligado ? 'bg-tinta font-medium text-sobre-escuro' : 'border border-tinta/15 bg-cartao text-tinta hover:bg-campo',
            )}
          >
            {o.rotulo}
            {o.contagem != null && (
              <span
                className={cx(
                  'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-[5px] font-mono text-tecla font-medium',
                  ligado ? 'bg-white/15 text-sobre-escuro' : 'bg-campo text-secundario',
                )}
              >
                {numero(o.contagem)}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
