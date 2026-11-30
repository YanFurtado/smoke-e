import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as KeyboardEventReact,
  type ReactNode,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { cx } from './cx'
import { CamadaTeclas, useNovaCamada, useTeclas } from './useTeclas'

/*
  Base comum de Janela, folha de baixo e janelas da Loja: véu, portal, camada de teclado (Esc),
  foco preso dentro e devolvido ao fechar, rolagem da página travada. Não exportado no index:
  use Janela, FolhaDeBaixo ou FolhaDeBaixoLoja.
*/

export interface SobreposicaoProps {
  aoFechar: () => void
  /** Esc fecha. Padrão: true. */
  fecharComEsc?: boolean
  /** Tocar fora (no véu) fecha. */
  fecharNoVeu?: boolean
  /** responsiva: centralizada no tablet e computador, folha de baixo no celular. baixo: sempre folha de baixo. */
  posicao: 'responsiva' | 'baixo'
  rotuloId?: string
  rotulo?: string
  focoInicial?: RefObject<HTMLElement | null>
  /** Largura da janela no tablet e computador (px). */
  largura?: number
  classePainel?: string
  /** Troca a cor do véu (padrão bg-veu). */
  classeVeu?: string
  /** Esconde o puxador de cima. */
  semPuxador?: boolean
  children: ReactNode
}

const FOCAVEIS =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function focaveis(el: HTMLElement | null): HTMLElement[] {
  if (!el) return []
  return Array.from(el.querySelectorAll<HTMLElement>(FOCAVEIS)).filter((x) => !x.hasAttribute('hidden') && x.getAttribute('aria-hidden') !== 'true')
}

let travas = 0
let overflowAnterior = ''

interface Contexto {
  app?: string
  loja: boolean
}

export function Sobreposicao(props: SobreposicaoProps) {
  const marcador = useRef<HTMLSpanElement>(null)
  const [contexto, setContexto] = useState<Contexto | null>(null)
  // foco de antes de abrir (lido no primeiro render, antes de qualquer autoFocus)
  const [anterior] = useState<HTMLElement | null>(() =>
    typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null,
  )

  // O portal sai da moldura; copia a cor do aplicativo (data-app) e o escopo da Loja.
  useLayoutEffect(() => {
    const el = marcador.current
    setContexto({
      app: el?.closest('[data-app]')?.getAttribute('data-app') ?? undefined,
      loja: !!el?.closest('.loja'),
    })
  }, [])

  return (
    <>
      <span ref={marcador} hidden />
      {contexto && typeof document !== 'undefined' && createPortal(<Painel {...props} contexto={contexto} anterior={anterior} />, document.body)}
    </>
  )
}

function Painel({
  aoFechar,
  fecharComEsc = true,
  fecharNoVeu = false,
  posicao,
  rotuloId,
  rotulo,
  focoInicial,
  largura = 480,
  classePainel,
  classeVeu,
  semPuxador,
  children,
  contexto,
  anterior,
}: SobreposicaoProps & { contexto: Contexto; anterior: HTMLElement | null }) {
  const painel = useRef<HTMLDivElement>(null)
  const camada = useNovaCamada()
  useTeclas({ Esc: () => aoFechar() }, { camada, ativo: fecharComEsc })

  useEffect(() => {
    const el = painel.current
    if (el && !el.contains(document.activeElement)) {
      // ordem: o pedido, data-autofoco, o primeiro campo, o primeiro controle fora do Fechar, o Fechar, o painel
      const lista = focaveis(el)
      const alvo =
        focoInicial?.current ??
        el.querySelector<HTMLElement>('[data-autofoco]') ??
        lista.find((x) => x.matches('input, select, textarea')) ??
        lista.find((x) => !x.hasAttribute('data-fechar')) ??
        lista[0] ??
        el
      alvo.focus({ preventScroll: true })
    }
    return () => {
      if (anterior && document.contains(anterior)) anterior.focus?.({ preventScroll: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (travas++ === 0) {
      overflowAnterior = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    return () => {
      if (--travas === 0) document.body.style.overflow = overflowAnterior
    }
  }, [])

  function prenderFoco(e: KeyboardEventReact<HTMLDivElement>) {
    if (e.key !== 'Tab') return
    const lista = focaveis(painel.current)
    if (lista.length === 0) {
      e.preventDefault()
      return
    }
    const primeiro = lista[0]
    const ultimo = lista[lista.length - 1]
    if (e.shiftKey && document.activeElement === primeiro) {
      e.preventDefault()
      ultimo.focus()
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault()
      primeiro.focus()
    }
  }

  const responsiva = posicao === 'responsiva'
  return (
    <CamadaTeclas.Provider value={camada}>
      <div
        data-app={contexto.app}
        className={cx(
          contexto.loja && 'loja',
          'fixed inset-0 z-50 flex items-end justify-center animate-veu',
          responsiva && 'tablet:items-center tablet:p-10',
          classeVeu ?? 'bg-veu',
        )}
        onMouseDown={(e) => {
          if (fecharNoVeu && e.target === e.currentTarget) aoFechar()
        }}
      >
        <div
          ref={painel}
          role="dialog"
          aria-modal="true"
          aria-labelledby={rotuloId}
          aria-label={rotuloId ? undefined : rotulo}
          tabIndex={-1}
          onKeyDown={prenderFoco}
          style={{ '--largura-janela': `${largura}px` } as CSSProperties}
          className={cx(
            'flex max-h-[calc(100dvh-48px)] w-full flex-col overflow-hidden rounded-t-janela bg-cartao outline-none animate-folha',
            responsiva
              ? 'tablet:max-h-full tablet:w-(--largura-janela) tablet:max-w-full tablet:rounded-janela tablet:border tablet:border-linha tablet:shadow-janela tablet:animate-janela'
              : 'tablet:max-w-140',
            classePainel,
          )}
        >
          {!semPuxador && <div aria-hidden className={cx('mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-tinta/15', responsiva && 'tablet:hidden')} />}
          {children}
        </div>
      </div>
    </CamadaTeclas.Provider>
  )
}
