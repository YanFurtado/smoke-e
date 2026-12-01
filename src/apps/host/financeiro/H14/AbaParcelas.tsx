// Aba Parcelas da H14: filtros Em aberto, Vencidas, Quitadas e Todas (contagem do banco); cada parcela com
// venda, compra, vencimento, atraso, valor, pago, multa, juros e total hoje (do banco) e o botão Produtos.
// Marcar: clique na caixa, toque no cartão (celular) ou Espaço. ↑ ↓ movem. Enter = Dar baixa.
import { useId, useRef, type KeyboardEvent } from 'react'
import { Botao, Filtros, Icone, Situacao, cx, reais, useTamanho } from '@/ui'
import { FILTROS_PARCELAS, data, diaMes, dias, numeroVenda, podeMarcar, situacaoParcela, tipoVenda, type FiltroParcelas, type Parcela } from './regras'

export interface AbaParcelasProps {
  porFiltro: Record<FiltroParcelas, Parcela[]> | null
  filtro: FiltroParcelas
  aoFiltrar: (f: FiltroParcelas) => void
  marcadas: ReadonlySet<string>
  aoMarcar: (tituloId: string) => void
  cursor: string | null
  aoMoverCursor: (tituloId: string) => void
  aoProdutos: (vendaId: string) => void
  aoDarBaixa: () => void
  /** Parcelas de outra loja que não a da sessão: não marcam (a baixa vale para a loja atual). */
  foraDaLoja?: ReadonlySet<string>
}

const v = (n: number) => reais(n, { simbolo: false })

const NINGUEM: ReadonlySet<string> = new Set()
const DICA_OUTRA_LOJA = 'Parcela da outra loja: troque de loja para dar baixa nela'

export function AbaParcelas({ porFiltro, filtro, aoFiltrar, marcadas, aoMarcar, cursor, aoMoverCursor, aoProdutos, aoDarBaixa, foraDaLoja = NINGUEM }: AbaParcelasProps) {
  const marcavel = (p: Parcela) => podeMarcar(p) && !foraDaLoja.has(p.titulo_id)
  const tamanho = useTamanho()
  const base = useId()
  const caixa = useRef<HTMLDivElement>(null)
  const linhas = porFiltro?.[filtro] ?? []
  const opcoes = FILTROS_PARCELAS.map((f) => ({ ...f, contagem: porFiltro ? porFiltro[f.id].length : undefined }))
  const idLinha = (id: string) => `${base}-${id.replace(/[^\w-]/g, '_')}`
  const i = linhas.findIndex((l) => l.titulo_id === cursor)

  function teclar(e: KeyboardEvent<HTMLDivElement>) {
    if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    }
    const mover = (j: number) => {
      const l = linhas[Math.max(0, Math.min(linhas.length - 1, j))]
      if (!l) return
      aoMoverCursor(l.titulo_id)
      document.getElementById(idLinha(l.titulo_id))?.scrollIntoView?.({ block: 'nearest' })
    }
    if (e.key === 'ArrowDown') mover(i < 0 ? 0 : i + 1)
    else if (e.key === 'ArrowUp') mover(i < 0 ? 0 : i - 1)
    else if (e.key === 'Home') mover(0)
    else if (e.key === 'End') mover(linhas.length - 1)
    else if (e.key === ' ' && i >= 0 && marcavel(linhas[i])) aoMarcar(linhas[i].titulo_id)
    else if (e.key === 'Enter' && marcadas.size > 0) aoDarBaixa()
    else return
    e.preventDefault()
  }

  const vazio = (
    <div className="rounded-cartao border border-linha bg-cartao px-4 py-10 text-center text-corpo text-apagado">
      {porFiltro ? (filtro === 'aberto' ? 'Nenhuma parcela em aberto' : filtro === 'vencidas' ? 'Nenhuma parcela vencida' : 'Nenhuma parcela neste filtro') : 'Carregando parcelas'}
    </div>
  )

  const caixaMarcar = (p: Parcela) => (
    <span className="relative inline-flex size-[18px] shrink-0">
      <input
        type="checkbox"
        tabIndex={-1}
        aria-label={`Marcar parcela ${p.parcela} de ${p.total_parcelas} da venda ${numeroVenda(p.venda_numero)}`}
        checked={marcadas.has(p.titulo_id)}
        disabled={!marcavel(p)}
        title={foraDaLoja.has(p.titulo_id) ? DICA_OUTRA_LOJA : undefined}
        onChange={() => aoMarcar(p.titulo_id)}
        onClick={(e) => e.stopPropagation()}
        className="peer absolute inset-0 m-0 cursor-pointer appearance-none rounded-tecla border border-tinta/30 bg-cartao checked:border-app checked:bg-app disabled:cursor-not-allowed disabled:opacity-30"
      />
      <Icone nome="ok" tamanho={14} className="pointer-events-none absolute left-0.5 top-0.5 hidden text-white peer-checked:block" />
    </span>
  )

  let corpo
  if (linhas.length === 0) corpo = vazio
  else if (tamanho === 'celular') {
    corpo = (
      <div ref={caixa} role="listbox" aria-label="Parcelas" aria-multiselectable tabIndex={0} onKeyDown={teclar} className="flex flex-col rounded-cartao border border-linha bg-cartao p-1">
        {linhas.map((p, n) => {
          const s = situacaoParcela(p.situacao, p.dias_atraso, p.venda_cancelada)
          const atual = p.titulo_id === cursor
          return (
            <div
              key={p.titulo_id}
              id={idLinha(p.titulo_id)}
              role="option"
              aria-selected={marcadas.has(p.titulo_id)}
              onClick={() => {
                aoMoverCursor(p.titulo_id)
                if (marcavel(p)) aoMarcar(p.titulo_id)
              }}
              className={cx(
                'relative flex min-h-16 cursor-pointer items-start gap-3 rounded-linha px-3 py-2.5',
                atual ? 'selecionado' : 'active:bg-fundo',
                n > 0 && !atual && linhas[n - 1].titulo_id !== cursor && "before:absolute before:inset-x-3 before:top-0 before:h-px before:bg-linha before:content-['']",
              )}
            >
              <span className="pt-0.5">{caixaMarcar(p)}</span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-corpo font-medium">
                  Parcela {p.parcela} de {p.total_parcelas} · {tipoVenda(p.venda_tipo)} {numeroVenda(p.venda_numero)}
                </span>
                <span className={cx('text-meta', p.dias_atraso > 0 && p.situacao === 'aberto' ? 'text-erro' : 'text-apagado')}>
                  {p.dias_atraso > 0 && p.situacao === 'aberto' ? `Venc. ${diaMes(p.vencimento)} · ${dias(p.dias_atraso)} de atraso` : `Venc. ${data(p.vencimento)}`}
                </span>
                {foraDaLoja.has(p.titulo_id) && <span className="text-meta text-apagado">Outra loja · troque de loja para dar baixa</span>}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                <span className="font-mono text-corpo font-medium">{reais(p.situacao === 'aberto' ? p.total_hoje : p.valor)}</span>
                <Situacao tom={s.tom} className="text-meta">
                  {s.rotulo}
                </Situacao>
              </div>
            </div>
          )
        })}
      </div>
    )
  } else {
    const comp = tamanho === 'computador'
    const grade = comp
      ? '32px minmax(64px,0.9fr) minmax(90px,1fr) minmax(56px,0.7fr) minmax(96px,1.6fr) minmax(64px,0.8fr) minmax(72px,0.8fr) minmax(56px,0.7fr) minmax(56px,0.7fr) minmax(56px,0.7fr) minmax(80px,0.9fr) 104px'
      : '32px minmax(64px,0.9fr) minmax(52px,0.7fr) minmax(96px,1.6fr) minmax(64px,0.9fr) minmax(64px,0.8fr) minmax(52px,0.7fr) minmax(52px,0.7fr) minmax(76px,0.9fr) 104px'
    const titulos = comp
      ? ['', 'Venda', 'Compra', 'Parcela', 'Vencimento', 'Atraso', 'Valor', 'Pago', 'Multa', 'Juros', 'Total hoje', '']
      : ['', 'Venda', 'Parcela', 'Vencimento', 'Atraso', 'Valor', 'Multa', 'Juros', 'Total hoje', '']
    const direita = (t: string) => ['Valor', 'Pago', 'Multa', 'Juros', 'Total hoje'].includes(t)
    corpo = (
      <div
        ref={caixa}
        role="grid"
        aria-label="Parcelas"
        aria-multiselectable
        aria-activedescendant={cursor && i >= 0 ? idLinha(cursor) : undefined}
        tabIndex={0}
        onKeyDown={teclar}
        className="overflow-hidden rounded-cartao border border-linha bg-cartao"
      >
        <div role="row" className="grid h-9 items-center gap-x-3 border-b border-linha px-4" style={{ gridTemplateColumns: grade }}>
          {titulos.map((t, n) => (
            <div key={n} role="columnheader" className={cx('truncate text-meta text-apagado', direita(t) && 'text-right')}>
              {t}
            </div>
          ))}
        </div>
        <div role="rowgroup" className="p-1">
          {linhas.map((p, n) => {
            const atual = p.titulo_id === cursor
            const aberta = p.situacao === 'aberto'
            const atraso = aberta && p.dias_atraso > 0
            const s = situacaoParcela(p.situacao, p.dias_atraso, p.venda_cancelada)
            return (
              <div
                key={p.titulo_id}
                id={idLinha(p.titulo_id)}
                role="row"
                aria-selected={marcadas.has(p.titulo_id)}
                onClick={() => aoMoverCursor(p.titulo_id)}
                style={{ gridTemplateColumns: grade }}
                className={cx(
                  'relative grid min-h-10 cursor-default items-center gap-x-3 rounded-linha px-3 text-celula',
                  atual ? 'selecionado' : 'hover:bg-fundo',
                  n > 0 && !atual && linhas[n - 1].titulo_id !== cursor && "before:absolute before:inset-x-3 before:top-0 before:h-px before:bg-linha before:content-['']",
                  p.venda_cancelada && 'text-apagado',
                )}
              >
                <div role="gridcell" className="flex items-center">
                  {caixaMarcar(p)}
                </div>
                <div role="gridcell" className="font-mono text-tinta">
                  {numeroVenda(p.venda_numero)}
                </div>
                {comp && (
                  <div role="gridcell" className="font-mono text-secundario">
                    {data(p.compra_em)}
                  </div>
                )}
                <div role="gridcell" className="text-secundario">
                  {p.parcela} de {p.total_parcelas}
                </div>
                <div role="gridcell" className="font-mono text-secundario">
                  {data(p.vencimento)}
                </div>
                <div role="gridcell" className={atraso ? 'text-erro' : 'text-secundario'}>
                  {atraso ? dias(p.dias_atraso) : aberta ? '—' : <Situacao tom={s.tom}>{s.rotulo}</Situacao>}
                </div>
                <div role="gridcell" className="text-right font-mono text-tinta">
                  {v(p.valor)}
                </div>
                {comp && (
                  <div role="gridcell" className="text-right font-mono text-tinta">
                    {v(p.pago)}
                  </div>
                )}
                <div role="gridcell" className="text-right font-mono text-tinta">
                  {v(p.multa)}
                </div>
                <div role="gridcell" className="text-right font-mono text-tinta">
                  {v(p.juros)}
                </div>
                <div role="gridcell" className="text-right font-mono text-tinta">
                  {aberta ? v(p.total_hoje) : '—'}
                </div>
                <div role="gridcell" className="flex justify-end">
                  <Botao
                    tamanho="compacto"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.stopPropagation()
                      aoProdutos(p.venda_id)
                    }}
                    aria-label={`Produtos da venda ${numeroVenda(p.venda_numero)}`}
                  >
                    Produtos
                  </Botao>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <Filtros rotulo="Filtrar parcelas" opcoes={opcoes} ativo={filtro} aoMudar={(id) => aoFiltrar(id as FiltroParcelas)} />
      {corpo}
    </div>
  )
}
