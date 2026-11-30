// promover: janela no padrão da especificação (título com fechar e Esc, conteúdo, botões no rodapé).
// Centralizada no computador e no tablet; folha que sobe de baixo, largura total, no celular.
// Esc fecha e volta para onde estava (o foco volta para o campo de antes).
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useCamadaDeTeclas, type MapaDeTeclas } from '../teclas'
import { IconeFechar } from './icones'
import { Tecla } from './Tecla'

const FOCAVEIS = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export interface JanelaProps {
  titulo: string
  aoFechar: () => void
  children: ReactNode
  /** Botões do rodapé da janela, alinhados à direita. */
  rodape?: ReactNode
  /** Largura no computador e no tablet (px). No celular é sempre a largura toda. */
  largura?: number
  /** Teclas próprias da janela, além do Esc (ex.: S e N no Sim/Não). */
  teclas?: MapaDeTeclas
}

export function Janela({ titulo, aoFechar, children, rodape, largura = 440, teclas }: JanelaProps) {
  const idTitulo = useId()
  const caixa = useRef<HTMLDivElement>(null)

  // Tab circula dentro da janela.
  const prender = (e: KeyboardEvent) => {
    const els = caixa.current ? [...caixa.current.querySelectorAll<HTMLElement>(FOCAVEIS)] : []
    if (els.length === 0) return
    const i = els.indexOf(document.activeElement as HTMLElement)
    const prox = e.shiftKey ? (i <= 0 ? els.length - 1 : i - 1) : i === els.length - 1 ? 0 : i + 1
    els[prox].focus()
  }

  useCamadaDeTeclas({ Tab: prender, ...teclas, Escape: teclas?.Escape ?? (() => aoFechar()) })

  useLayoutEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    const alvo =
      caixa.current?.querySelector<HTMLElement>('[data-foco-inicial]') ??
      caixa.current?.querySelector<HTMLElement>(`[data-conteudo] :is(${FOCAVEIS})`) ??
      caixa.current
    alvo?.focus()
    return () => {
      if (antes && antes.isConnected) antes.focus()
    }
  }, [])

  return (
    <div className="cx-fundo-janela fixed inset-0 z-50 flex items-end justify-center bg-[rgb(28_27_24/0.32)] md:items-center md:p-10">
      <div
        ref={caixa}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        tabIndex={-1}
        className="cx-janela relative flex max-h-[calc(100dvh-48px)] w-full flex-col rounded-t-2xl bg-(--cartao) outline-none md:max-h-full md:w-(--largura) md:max-w-full md:rounded-2xl md:shadow-[0_12px_32px_rgb(0_0_0/0.10)] md:ring-1 md:ring-(--linha)"
        style={{ ['--largura' as string]: `${largura}px` }}
      >
        <div className="mx-auto mt-2 h-1 w-9 rounded-sm bg-[rgb(28_27_24/0.16)] md:hidden" aria-hidden="true" />
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-(--linha) px-6 md:h-16">
          <h2 id={idTitulo} className="text-[17px] leading-6 font-medium">
            {titulo}
          </h2>
          <button
            type="button"
            onClick={aoFechar}
            aria-label="Fechar"
            aria-keyshortcuts="Escape"
            className="-mr-2 flex h-10 items-center gap-1.5 rounded-lg px-2 text-(--apagado) transition-colors duration-150 hover:bg-(--campo) focus-visible:outline-2 focus-visible:outline-(--cor-app)"
          >
            <IconeFechar />
            <Tecla tecla="Escape" aria-hidden />
          </button>
        </div>
        <div data-conteudo className="min-h-0 flex-1 overflow-y-auto">
          {children}
        </div>
        {rodape && (
          <div className="flex shrink-0 justify-end gap-2 border-t border-(--linha) px-6 py-4 max-md:[&>*]:flex-1">{rodape}</div>
        )}
      </div>
    </div>
  )
}
