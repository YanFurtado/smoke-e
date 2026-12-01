// promover: menu de ações que abre ao lado de um ponto (botão ⋯ ou clique direito). Setas, Home e End
// movem, Enter escolhe, Esc e o clique fora fecham. Abre uma camada de teclado própria (como a Janela):
// com ele aberto, as teclas da tela não disparam. Item apagado não escolhe.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CamadaTeclas, cx, Icone, useNovaCamada, useTeclas, type NomeIcone } from '@/ui'

export interface ItemMenuAcoes<A extends string> {
  acao: A
  rotulo: string
  icone: NomeIcone
  desativado?: boolean
}

export interface MenuAcoesProps<A extends string> {
  rotulo: string
  itens: ItemMenuAcoes<A>[]
  /** Ponto da tela onde o menu abre (canto de baixo do botão ⋯ ou o ponteiro do clique direito). */
  ponto: { x: number; y: number }
  aoEscolher: (acao: A) => void
  aoFechar: () => void
}

const LARGURA = 264
const MARGEM = 8

export function MenuAcoes<A extends string>({ rotulo, itens, ponto, aoEscolher, aoFechar }: MenuAcoesProps<A>) {
  const camada = useNovaCamada()
  const caixa = useRef<HTMLDivElement>(null)
  const ativos = itens.map((i, n) => (i.desativado ? -1 : n)).filter((n) => n >= 0)
  const [foco, setFoco] = useState(ativos[0] ?? 0)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const [anterior] = useState(() => (typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null))

  // Cabe na tela: abre para baixo e para a esquerda do ponto, ou para cima se não couber.
  useLayoutEffect(() => {
    const el = caixa.current
    const altura = el?.offsetHeight ?? 0
    const vw = window.innerWidth
    const vh = window.innerHeight
    const left = Math.max(MARGEM, Math.min(ponto.x - LARGURA, vw - LARGURA - MARGEM))
    const top = ponto.y + altura + MARGEM > vh ? Math.max(MARGEM, ponto.y - altura - 40) : ponto.y + 4
    setPos({ left: Math.max(MARGEM, left), top })
  }, [ponto.x, ponto.y])

  useEffect(() => {
    caixa.current?.querySelectorAll<HTMLElement>('[role="menuitem"]')[foco]?.focus({ preventScroll: true })
  }, [foco, pos])

  useEffect(
    () => () => {
      if (anterior && document.contains(anterior)) anterior.focus({ preventScroll: true })
    },
    [anterior],
  )

  useEffect(() => {
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) aoFechar()
    }
    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [aoFechar])

  const mover = (passo: number | 'inicio' | 'fim') => {
    if (ativos.length === 0) return
    const i = ativos.indexOf(foco)
    const j = passo === 'inicio' ? 0 : passo === 'fim' ? ativos.length - 1 : (i + passo + ativos.length) % ativos.length
    setFoco(ativos[j])
  }
  const escolher = (n: number) => {
    const item = itens[n]
    if (item && !item.desativado) aoEscolher(item.acao)
  }
  useTeclas(
    {
      ArrowDown: () => mover(1),
      ArrowUp: () => mover(-1),
      Home: () => mover('inicio'),
      End: () => mover('fim'),
      Enter: () => escolher(foco),
      Esc: () => aoFechar(),
      Tab: () => aoFechar(),
    },
    { camada },
  )

  return createPortal(
    <CamadaTeclas.Provider value={camada}>
      <div
        ref={caixa}
        role="menu"
        aria-label={rotulo}
        style={{ left: pos?.left ?? -9999, top: pos?.top ?? 0, width: LARGURA }}
        className="fixed z-50 flex flex-col gap-0.5 rounded-cartao border border-linha bg-cartao p-1 shadow-janela animate-janela"
      >
        {itens.map((item, n) => (
          <button
            key={item.acao}
            type="button"
            role="menuitem"
            aria-disabled={item.desativado || undefined}
            tabIndex={n === foco ? 0 : -1}
            onMouseEnter={() => !item.desativado && setFoco(n)}
            onClick={() => escolher(n)}
            className={cx(
              'flex min-h-10 items-center gap-3 rounded-linha border px-3 text-left text-corpo outline-none computador:min-h-9',
              item.desativado ? 'cursor-not-allowed border-transparent text-apagado/70' : n === foco ? 'selecionado' : 'border-transparent hover:bg-fundo',
            )}
          >
            <Icone nome={item.icone} className={item.desativado ? 'text-apagado/60' : 'text-secundario'} />
            {item.rotulo}
          </button>
        ))}
      </div>
    </CamadaTeclas.Provider>,
    document.body,
  )
}
