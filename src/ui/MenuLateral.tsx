import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { cx } from './cx'
import { numero } from './formato'
import { Icone, type NomeIcone } from './Icone'

export interface ItemMenu {
  id: string
  rotulo: string
  icone: NomeIcone
  /** Com href vira link; sem href, botão que chama aoEscolher. */
  href?: string
  contagem?: number
}

export interface GrupoMenu {
  /** Título pequeno do grupo (Cadastros, Sistema). O primeiro grupo costuma não ter. */
  titulo?: string
  itens: ItemMenu[]
}

export interface MenuLateralProps {
  grupos: GrupoMenu[]
  /** id do item da página atual. */
  ativo: string
  /** Chamado ao escolher um item (com href, chamado também; dá para navegar pelo roteador e dar preventDefault). */
  aoEscolher?: (id: string, evento: MouseEvent) => void
  /** Pé do menu: loja e versão. */
  rodape?: ReactNode
  /** lateral: faixa de 248 (computador) / 216 (tablet), some no celular. lista: só a lista, para o menu ☰ do celular. */
  modo?: 'lateral' | 'lista'
  rotulo?: string
  className?: string
}

/** Menu lateral do HOST. Linhas de 34 com 2 entre elas; o item atual em cartão com a marca na cor do aplicativo. Setas sobem e descem. */
export function MenuLateral({ grupos, ativo, aoEscolher, rodape, modo = 'lateral', rotulo = 'Menu da retaguarda', className }: MenuLateralProps) {
  const lateral = modo === 'lateral'

  function mover(e: KeyboardEvent<HTMLElement>) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const itens = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[data-item-menu]'))
    const i = itens.indexOf(document.activeElement as HTMLElement)
    const j = i < 0 ? 0 : (i + (e.key === 'ArrowDown' ? 1 : -1) + itens.length) % itens.length
    e.preventDefault()
    itens[j]?.focus()
  }

  return (
    <nav
      aria-label={rotulo}
      onKeyDown={mover}
      className={cx(
        lateral
          ? 'hidden h-full w-[216px] shrink-0 flex-col overflow-y-auto border-r border-linha bg-faixa pt-4 pb-4 tablet:flex computador:w-[248px]'
          : 'flex flex-col',
        className,
      )}
    >
      {grupos.map((g, gi) => (
        <div key={g.titulo ?? gi} className={cx('flex flex-col', gi > 0 && 'mt-4')}>
          {g.titulo && <span className={cx('mb-2 text-meta text-apagado', lateral ? 'px-5' : 'px-3')}>{g.titulo}</span>}
          <ul className={cx('flex flex-col gap-0.5', lateral && 'px-2')}>
            {g.itens.map((it) => {
              const atual = it.id === ativo
              const classe = cx(
                'relative flex w-full items-center gap-2 rounded-controle border pl-3 pr-2 text-left text-corpo transition-colors duration-150 ease-padrao computador:gap-2.5',
                lateral ? 'h-10 computador:h-[34px]' : 'h-11',
                atual ? 'border-linha bg-cartao font-medium text-tinta' : 'border-transparent text-secundario hover:bg-cartao/60 hover:text-tinta',
              )
              const miolo = (
                <>
                  {atual && <span aria-hidden className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-app" />}
                  <Icone nome={it.icone} className={atual ? 'text-tinta' : 'text-apagado'} />
                  <span className="min-w-0 flex-1 truncate">{it.rotulo}</span>
                  {it.contagem != null && <span className="font-mono text-meta text-apagado">{numero(it.contagem)}</span>}
                </>
              )
              return (
                <li key={it.id}>
                  {it.href ? (
                    <a
                      href={it.href}
                      data-item-menu
                      aria-current={atual ? 'page' : undefined}
                      onClick={(e) => aoEscolher?.(it.id, e)}
                      className={classe}
                    >
                      {miolo}
                    </a>
                  ) : (
                    <button type="button" data-item-menu aria-current={atual ? 'page' : undefined} onClick={(e) => aoEscolher?.(it.id, e)} className={classe}>
                      {miolo}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      ))}
      {rodape && <div className={cx('mt-auto pt-6 text-meta text-apagado', lateral ? 'px-5' : 'px-3')}>{rodape}</div>}
    </nav>
  )
}
