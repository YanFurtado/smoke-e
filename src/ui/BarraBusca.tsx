import { forwardRef, type InputHTMLAttributes } from 'react'
import { cx } from './cx'
import { Icone } from './Icone'

export interface BarraBuscaProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  /** Botão ☰ à direita (menu principal F11 no caixa). */
  aoMenu?: () => void
  /** Rótulo para leitor de tela. Padrão: "Buscar produto". A barra do caixa não tem texto de exemplo. */
  rotulo?: string
  rotuloMenu?: string
  className?: string
}

/** Barra de busca do caixa: campo de 48 com lupa e o botão ☰ ao lado. O foco usa a cor do aplicativo. */
export const BarraBusca = forwardRef<HTMLInputElement, BarraBuscaProps>(function BarraBusca(
  { aoMenu, rotulo = 'Buscar produto', rotuloMenu = 'Menu principal', className, ...resto },
  ref,
) {
  return (
    <div className={cx('flex items-center gap-3', className)}>
      <div className="relative flex h-12 min-w-0 flex-1 items-center rounded-controle border border-linha-forte bg-cartao transition-colors duration-150 ease-padrao focus-within:border-app focus-within:ring-1 focus-within:ring-app">
        <Icone nome="busca" className="pointer-events-none absolute left-3.5 text-apagado" />
        <input
          ref={ref}
          type="search"
          aria-label={rotulo}
          autoComplete="off"
          spellCheck={false}
          {...resto}
          className="h-full w-full min-w-0 rounded-controle bg-transparent pl-10 pr-3 text-lg text-tinta outline-none placeholder:text-apagado focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
      </div>
      {aoMenu && (
        <button
          type="button"
          onClick={aoMenu}
          aria-label={rotuloMenu}
          className="inline-flex size-12 shrink-0 items-center justify-center rounded-controle border border-linha bg-cartao text-secundario transition-colors duration-150 ease-padrao hover:bg-campo"
        >
          <Icone nome="menu" tamanho={18} />
        </button>
      )}
    </div>
  )
})
