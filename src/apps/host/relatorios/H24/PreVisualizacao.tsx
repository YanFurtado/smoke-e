// H24 · Pré-visualizar relatório: folhas A4 paginadas, "1 de 3", zoom, Imprimir, PDF e Excel. Esc volta.
// Recebe a definição e os dados; tudo o que mostra e exporta sai do mesmo modelo e das mesmas folhas.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Aviso, Botao, Icone, cx, useTamanho, useTeclas } from '@/ui'
import { baixarArquivo, nomeDoArquivo, TIPOS_ARQUIVO } from '../_motor/baixar'
import { descreverFiltros } from '../_motor/filtros'
import { Folha } from '../_motor/Folha'
import { FolhaCompacta } from '../_motor/FolhaCompacta'
import { Impressao } from '../_motor/Impressao'
import { montarModelo } from '../_motor/montar'
import { gerarPdf } from '../_motor/pdf'
import { usePaginas } from '../_motor/usePaginas'
import { gerarXlsx } from '../_motor/xlsx'
import type { ContextoEmissao, DadosRelatorio, DefinicaoRelatorio, FiltrosRelatorio } from '../_motor/tipos'
import { BotaoFechar, BotaoIcone } from './BotoesIcone'

export interface PreVisualizacaoProps {
  definicao: DefinicaoRelatorio
  dados: DadosRelatorio
  contexto: ContextoEmissao
  filtros: FiltrosRelatorio
  aoFechar: () => void
}

export const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const
const PT_PX = 4 / 3

export function proximoZoom(atual: number, sentido: 1 | -1): number {
  if (sentido > 0) return ZOOMS.find((z) => z > atual + 0.001) ?? ZOOMS[ZOOMS.length - 1]
  return [...ZOOMS].reverse().find((z) => z < atual - 0.001) ?? ZOOMS[0]
}

export function PreVisualizacao({ definicao, dados, contexto, filtros, aoFechar }: PreVisualizacaoProps) {
  const tamanho = useTamanho()
  const celular = tamanho === 'celular'
  const modelo = useMemo(() => montarModelo(definicao, dados, filtros, contexto), [definicao, dados, filtros, contexto])
  const paginas = usePaginas(modelo)
  const total = paginas?.length ?? 0
  const [atual, setAtual] = useState(0)
  const [zoom, setZoom] = useState<number | null>(null)
  const [imprimindo, setImprimindo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const area = useRef<HTMLDivElement>(null)

  const larguraPx = (paginas?.[0]?.largura ?? 595.28) * PT_PX
  const alturaPx = (paginas?.[0]?.altura ?? 841.89) * PT_PX

  // Zoom inicial: 100%, ou ajustado à largura quando a folha não cabe (tablet estreito).
  useLayoutEffect(() => {
    if (zoom !== null || celular || !area.current) return
    const disponivel = area.current.clientWidth - 40
    setZoom(disponivel > 0 && disponivel < larguraPx ? Math.max(0.5, Math.floor((disponivel / larguraPx) * 100) / 100) : 1)
  }, [zoom, celular, larguraPx])
  const z = zoom ?? 1

  useEffect(() => {
    if (atual > 0 && atual >= total) setAtual(Math.max(0, total - 1))
  }, [atual, total])

  const irPara = useCallback(
    (i: number) => {
      if (!total) return
      const destino = Math.min(total - 1, Math.max(0, i))
      setAtual(destino)
      if (typeof window !== 'undefined' && typeof window.scrollTo === 'function' && !/jsdom/i.test(navigator.userAgent)) window.scrollTo({ top: 0 })
    },
    [total],
  )

  const imprimir = useCallback(() => {
    if (!paginas) return
    flushSync(() => setImprimindo(true))
    window.print()
  }, [paginas])

  useEffect(() => {
    const antes = () => flushSync(() => setImprimindo(true))
    const depois = () => setImprimindo(false)
    window.addEventListener('beforeprint', antes)
    window.addEventListener('afterprint', depois)
    return () => {
      window.removeEventListener('beforeprint', antes)
      window.removeEventListener('afterprint', depois)
    }
  }, [])

  const exportar = (tipo: 'pdf' | 'xlsx') => {
    if (!paginas) return
    setErro(null)
    try {
      const bytes =
        tipo === 'pdf'
          ? gerarPdf(paginas, { titulo: definicao.titulo, autor: contexto.usuario, criadoEm: contexto.emitidoEm })
          : gerarXlsx(modelo)
      baixarArquivo(bytes, nomeDoArquivo(definicao.id, filtros, tipo), TIPOS_ARQUIVO[tipo])
    } catch {
      setErro(tipo === 'pdf' ? 'Não foi possível gerar o PDF' : 'Não foi possível gerar o Excel')
    }
  }

  useTeclas({
    Esc: aoFechar,
    ArrowLeft: () => irPara(atual - 1),
    ArrowRight: () => irPara(atual + 1),
    PageUp: () => irPara(atual - 1),
    PageDown: () => irPara(atual + 1),
    Home: () => irPara(0),
    End: () => irPara(total - 1),
    '+': () => setZoom(proximoZoom(z, 1)),
    '=': () => setZoom(proximoZoom(z, 1)),
    '-': () => setZoom(proximoZoom(z, -1)),
    '0': () => setZoom(1),
    'Ctrl+P': imprimir,
    'Meta+P': imprimir,
  })

  const descricao = descreverFiltros(filtros, definicao.filtros)
  const descricaoCurta = descreverFiltros(filtros, definicao.filtros, true)
  const pagina = paginas?.[atual] ?? null

  const navegacao = (
    <div className={cx('flex items-center rounded-controle', !celular && 'bg-campo')} role="group" aria-label="Páginas">
      <BotaoIcone rotulo="Página anterior" icone="seta-esquerda" onClick={() => irPara(atual - 1)} disabled={atual <= 0} />
      <span className="min-w-11 px-1 text-center font-mono text-corpo text-tinta" aria-live="polite" data-testid="indicador-pagina">
        {total ? `${atual + 1} de ${total}` : '–'}
      </span>
      <BotaoIcone rotulo="Próxima página" icone="seta-direita" onClick={() => irPara(atual + 1)} disabled={atual >= total - 1} />
    </div>
  )

  const zoomControle = (
    <div className="flex items-center rounded-controle bg-campo" role="group" aria-label="Zoom">
      <BotaoIcone rotulo="Diminuir zoom" icone="menos" onClick={() => setZoom(proximoZoom(z, -1))} disabled={z <= ZOOMS[0]} />
      <span className="min-w-14 text-center font-mono text-corpo text-tinta" data-testid="indicador-zoom">
        {Math.round(z * 100)}%
      </span>
      <BotaoIcone rotulo="Aumentar zoom" icone="mais" onClick={() => setZoom(proximoZoom(z, 1))} disabled={z >= ZOOMS[ZOOMS.length - 1]} />
    </div>
  )

  const comIcone = tamanho === 'computador'
  const exportacoes = (
    <div className="flex items-center gap-1.5 tablet:gap-2">
      <Botao className="px-3! tablet:px-4!" icone={comIcone ? 'doc' : undefined} onClick={() => exportar('pdf')} disabled={!paginas}>
        PDF
      </Botao>
      <Botao className="px-3! tablet:px-4!" icone={comIcone ? 'doc' : undefined} onClick={() => exportar('xlsx')} disabled={!paginas}>
        Excel
      </Botao>
      <Botao className="px-3! tablet:px-4!" variante="principal" icone={comIcone ? 'impressora' : undefined} onClick={imprimir} disabled={!paginas}>
        Imprimir
      </Botao>
    </div>
  )

  return (
    <>
      <div className="sticky top-0 z-10 border-b border-linha bg-cartao">
        {celular ? (
          <div className="flex flex-col gap-2 px-4 pb-3 pt-2.5">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-destaque font-medium text-tinta">{definicao.titulo}</h1>
                <p className="truncate text-meta text-apagado">{descricaoCurta}</p>
              </div>
              <BotaoFechar aoFechar={aoFechar} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="-ml-2">{navegacao}</div>
              {exportacoes}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 computador:px-6">
            <div className="flex min-w-48 flex-1 basis-0 items-center gap-1">
              <button
                type="button"
                onClick={aoFechar}
                aria-label="Voltar"
                className="-ml-2 inline-flex size-10 shrink-0 items-center justify-center rounded-controle text-secundario transition-colors duration-150 ease-padrao hover:bg-campo hover:text-tinta"
              >
                <Icone nome="seta-esquerda" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-destaque font-medium text-tinta">{definicao.titulo}</h1>
                <p className="truncate text-meta text-apagado">{descricao}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 max-[1099px]:order-last max-[1099px]:w-full max-[1099px]:justify-center">
              {navegacao}
              {zoomControle}
            </div>
            <div className="flex flex-1 basis-0 items-center justify-end gap-4">
              {exportacoes}
              <BotaoFechar aoFechar={aoFechar} />
            </div>
          </div>
        )}
        {erro && (
          <div className="px-4 pb-3 tablet:px-5 computador:px-6">
            <Aviso tom="erro" titulo={erro} />
          </div>
        )}
      </div>

      <main ref={area} className="min-w-0 flex-1 overflow-x-auto px-4 pb-10 pt-4 tablet:px-5 tablet:pt-6 computador:px-6" aria-label={`${definicao.titulo}, página ${atual + 1} de ${total}`}>
        {!pagina ? (
          <p className="py-16 text-center text-celula text-apagado">Preparando as folhas</p>
        ) : celular ? (
          <div className="flex flex-col items-center gap-3">
            <FolhaCompacta pagina={pagina} modelo={modelo} />
            <p className="text-meta text-apagado">Ajustado à largura</p>
          </div>
        ) : (
          <div className="mx-auto shadow-bobina" style={{ width: larguraPx * z, height: alturaPx * z }} data-testid="folha-zoom">
            <div style={{ width: larguraPx, height: alturaPx, transform: `scale(${z})`, transformOrigin: 'top left' }}>
              <Folha pagina={pagina} />
            </div>
          </div>
        )}
      </main>

      {imprimindo && paginas && <Impressao paginas={paginas} orientacao={definicao.orientacao} />}
    </>
  )
}
