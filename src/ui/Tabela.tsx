import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { cx } from './cx'
import { useTamanho } from './useTamanho'
import { useTeclas } from './useTeclas'

export interface ColunaTabela<T> {
  id: string
  titulo: string
  celula: (linha: T) => ReactNode
  /** Trilha da grade: '96px', '1fr', 'minmax(0,2fr)'. Padrão: 'minmax(0,1fr)'. */
  largura?: string
  alinhar?: 'esquerda' | 'direita' | 'centro'
  /** Menlo (códigos e valores). */
  mono?: boolean
  /** Coluna principal: texto na cor da tinta (as outras ficam em secundário, menos as numéricas à direita). */
  principal?: boolean
  /** Sai no tablet (GTIN e colunas de apoio). */
  ocultarNoTablet?: boolean
}

/** Celular: cada linha vira um cartão de duas linhas. */
export interface CartaoLinha {
  titulo: ReactNode
  sub?: ReactNode
  direita?: ReactNode
  direitaSub?: ReactNode
}

export interface TabelaProps<T> {
  /** Nome da tabela para leitor de tela. */
  rotulo: string
  colunas: ColunaTabela<T>[]
  linhas: T[]
  chave: (linha: T) => string
  /** Chave da linha selecionada (controlado). Sem a prop, a tabela guarda a seleção sozinha. */
  selecionada?: string | null
  aoSelecionar?: (chave: string, linha: T) => void
  /** Enter ou duplo clique (no celular, o toque). */
  aoAbrir?: (linha: T) => void
  /** Como a linha aparece no celular. Sem ela, usa a coluna principal e as seguintes. */
  cartao?: (linha: T) => CartaoLinha
  /** Setas e Enter movem a seleção mesmo com o foco num campo (ex.: busca de produto D03). */
  capturarSetas?: boolean
  /** 40 (padrão) ou 56 (resultados de busca com foto). */
  alturaLinha?: 40 | 56
  /** Linhas apagadas (ex.: inativos). */
  apagada?: (linha: T) => boolean
  vazio?: ReactNode
  /** Esconde a linha de títulos. */
  semCabecalho?: boolean
  className?: string
}

const ALINHAR = { esquerda: 'text-left justify-self-stretch', direita: 'text-right justify-self-end', centro: 'text-center justify-self-center' }

/**
 * Tabela com seleção: fundo cinza claro e borda fina preta, igual com mouse e teclado.
 * Setas, Home, End, PageUp e PageDown movem; Enter abre. Tablet tira as colunas marcadas; celular vira cartões.
 */
export function Tabela<T>({
  rotulo,
  colunas,
  linhas,
  chave,
  selecionada,
  aoSelecionar,
  aoAbrir,
  cartao,
  capturarSetas = false,
  alturaLinha = 40,
  apagada,
  vazio,
  semCabecalho,
  className,
}: TabelaProps<T>) {
  const tamanho = useTamanho()
  const base = useId()
  const caixa = useRef<HTMLDivElement>(null)
  const [interna, setInterna] = useState<string | null>(null)
  const sel = selecionada !== undefined ? selecionada : interna
  const indiceSel = sel == null ? -1 : linhas.findIndex((l) => chave(l) === sel)
  const idLinha = (k: string) => `${base}-l-${k.replace(/[^\w-]/g, '_')}`

  function selecionar(i: number) {
    const linha = linhas[i]
    if (!linha) return
    const k = chave(linha)
    if (selecionada === undefined) setInterna(k)
    aoSelecionar?.(k, linha)
  }

  function mover(passo: number | 'inicio' | 'fim') {
    if (linhas.length === 0) return
    let j: number
    if (passo === 'inicio') j = 0
    else if (passo === 'fim') j = linhas.length - 1
    else if (indiceSel < 0) j = passo > 0 ? 0 : linhas.length - 1
    else j = Math.max(0, Math.min(linhas.length - 1, indiceSel + passo))
    selecionar(j)
  }

  function abrir() {
    if (indiceSel >= 0) aoAbrir?.(linhas[indiceSel])
  }

  function aoTeclar(e: KeyboardEvent<HTMLDivElement>) {
    const pagina = 10
    const acoes: Record<string, () => void> = {
      ArrowDown: () => mover(1),
      ArrowUp: () => mover(-1),
      PageDown: () => mover(pagina),
      PageUp: () => mover(-pagina),
      Home: () => mover('inicio'),
      End: () => mover('fim'),
      Enter: abrir,
    }
    const fn = acoes[e.key]
    if (!fn) return
    e.preventDefault()
    fn()
  }

  // Setas globais (com o foco na busca). Ignora quando o foco já está na tabela (onKeyDown cuida).
  const dentro = (e: globalThis.KeyboardEvent) => !!caixa.current && e.target instanceof Node && caixa.current.contains(e.target)
  useTeclas(
    {
      ArrowDown: (e) => (dentro(e) ? false : mover(1)),
      ArrowUp: (e) => (dentro(e) ? false : mover(-1)),
      Enter: (e) => (dentro(e) || indiceSel < 0 || !aoAbrir ? false : abrir()),
    },
    { ativo: capturarSetas, tambemEmCampo: true },
  )

  const montou = useRef(false)
  useEffect(() => {
    if (!montou.current) {
      montou.current = true
      return
    }
    if (sel == null) return
    const el = document.getElementById(idLinha(sel))
    el?.scrollIntoView?.({ block: 'nearest' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel])

  const ativo = sel != null && indiceSel >= 0 ? idLinha(sel) : undefined

  if (linhas.length === 0) {
    return (
      <div className={cx('rounded-cartao border border-linha bg-cartao px-4 py-10 text-center text-corpo text-apagado', className)}>
        {vazio ?? 'Nada para mostrar'}
      </div>
    )
  }

  if (tamanho === 'celular') {
    return (
      <div
        ref={caixa}
        role="listbox"
        aria-label={rotulo}
        aria-activedescendant={ativo}
        tabIndex={0}
        onKeyDown={aoTeclar}
        className={cx('flex flex-col rounded-cartao border border-linha bg-cartao p-1', className)}
      >
        {linhas.map((l, i) => {
          const k = chave(l)
          const c = cartao ? cartao(l) : cartaoPadrao(colunas, l)
          const marcada = k === sel
          const linhaAntes = i > 0 && !marcada && i - 1 !== indiceSel
          return (
            <div
              key={k}
              id={idLinha(k)}
              role="option"
              aria-selected={marcada}
              onClick={() => {
                selecionar(i)
                aoAbrir?.(l)
              }}
              className={cx(
                'relative flex min-h-16 cursor-pointer items-start justify-between gap-3 rounded-linha px-3 py-2.5',
                marcada ? 'selecionado' : 'active:bg-fundo',
                linhaAntes && "before:absolute before:inset-x-3 before:top-0 before:h-px before:bg-linha before:content-['']",
                apagada?.(l) && 'text-apagado',
              )}
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-corpo font-medium">{c.titulo}</span>
                {c.sub && <span className="text-meta text-apagado">{c.sub}</span>}
              </div>
              {(c.direita || c.direitaSub) && (
                <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                  {c.direita && <span className="font-mono text-corpo font-medium">{c.direita}</span>}
                  {c.direitaSub && <span className="text-meta text-apagado">{c.direitaSub}</span>}
                </div>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  const visiveis = tamanho === 'tablet' ? colunas.filter((c) => !c.ocultarNoTablet) : colunas
  const grade = visiveis.map((c) => c.largura ?? 'minmax(0,1fr)').join(' ')
  const primeiraPrincipal = visiveis.find((c) => c.principal)?.id ?? visiveis[0]?.id

  return (
    <div
      ref={caixa}
      role="grid"
      aria-label={rotulo}
      aria-rowcount={linhas.length + (semCabecalho ? 0 : 1)}
      aria-activedescendant={ativo}
      tabIndex={0}
      onKeyDown={aoTeclar}
      className={cx('overflow-hidden rounded-cartao border border-linha bg-cartao', className)}
    >
      {!semCabecalho && (
        <div role="rowgroup">
          <div role="row" className="grid h-9 items-center gap-x-3 border-b border-linha px-4" style={{ gridTemplateColumns: grade }}>
            {visiveis.map((c) => (
              <div key={c.id} role="columnheader" className={cx('truncate text-meta text-apagado', ALINHAR[c.alinhar ?? 'esquerda'])}>
                {c.titulo}
              </div>
            ))}
          </div>
        </div>
      )}
      <div role="rowgroup" className="p-1">
        {linhas.map((l, i) => {
          const k = chave(l)
          const marcada = k === sel
          const linhaAntes = i > 0 && !marcada && i - 1 !== indiceSel
          const apagar = apagada?.(l)
          return (
            <div
              key={k}
              id={idLinha(k)}
              role="row"
              aria-selected={marcada}
              onClick={() => selecionar(i)}
              onDoubleClick={() => aoAbrir?.(l)}
              style={{ gridTemplateColumns: grade }}
              className={cx(
                'relative grid cursor-default items-center gap-x-3 rounded-linha px-3',
                alturaLinha === 56 ? 'min-h-14' : 'min-h-10',
                marcada ? 'selecionado' : 'hover:bg-fundo',
                linhaAntes && "before:absolute before:inset-x-3 before:top-0 before:h-px before:bg-linha before:content-['']",
              )}
            >
              {visiveis.map((c) => {
                const direita = c.alinhar === 'direita'
                const cor = apagar ? 'text-apagado' : c.id === primeiraPrincipal || direita ? 'text-tinta' : 'text-secundario'
                return (
                  <div key={c.id} role="gridcell" className={cx('min-w-0 py-2 text-celula', ALINHAR[c.alinhar ?? 'esquerda'], c.mono && 'font-mono', cor)}>
                    {c.celula(l)}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function cartaoPadrao<T>(colunas: ColunaTabela<T>[], linha: T): CartaoLinha {
  const principal = colunas.find((c) => c.principal) ?? colunas[0]
  const direitas = colunas.filter((c) => c.alinhar === 'direita')
  const direita = direitas[direitas.length - 1]
  const resto = colunas.filter((c) => c !== principal && c !== direita && !c.ocultarNoTablet).slice(0, 2)
  return {
    titulo: principal?.celula(linha),
    sub: resto.length ? resto.map((c, i) => <span key={c.id}>{i > 0 ? ' · ' : ''}{c.celula(linha)}</span>) : undefined,
    direita: direita?.celula(linha),
  }
}
