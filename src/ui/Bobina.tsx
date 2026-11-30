import type { ReactNode } from 'react'
import { cx } from './cx'

/**
 * Uma linha da bobina. Texto simples aceita espaços no começo para recuo ("    006264  2 × 5,00").
 * centro / forte: centralizado (forte = 13 e peso 600, como o título da loja e PARABÉNS).
 * par / parForte: texto à esquerda e valor à direita (parForte para o TOTAL).
 * divisor: a linha de tracinhos. bloco: qualquer elemento centralizado (QR Code do DANFE). espaco: linha vazia.
 */
export type LinhaBobina =
  | string
  | { tipo: 'texto' | 'centro' | 'forte'; texto: string }
  | { tipo: 'par' | 'parForte'; esquerda: string; direita: string }
  | { tipo: 'divisor' }
  | { tipo: 'espaco' }
  | { tipo: 'bloco'; conteudo: ReactNode }

export interface BobinaProps {
  linhas: LinhaBobina[]
  /** Nome para leitor de tela. Padrão: "Cupom impresso". */
  rotulo?: string
  /** Largura em px. Padrão 360 (80 mm, cerca de 48 colunas). No celular ocupa a largura disponível. */
  largura?: number
  className?: string
}

const TRACOS = '-'.repeat(120)

/** Prévia da bobina impressa de 80 mm (DAV, DANFE, comprovantes): Menlo 12/18 no papel creme, sombra leve e serrilha. */
export function Bobina({ linhas, rotulo = 'Cupom impresso', largura = 360, className }: BobinaProps) {
  return (
    <div role="document" aria-label={rotulo} className={cx('flex w-full flex-col', className)} style={{ maxWidth: largura }}>
      <div className="border border-b-0 border-linha bg-papel px-4 py-6 font-mono text-meta leading-[18px] text-tinta shadow-bobina">
        {linhas.map((l, i) => (
          <Linha key={i} linha={l} />
        ))}
      </div>
      <div aria-hidden className="serrilha" />
    </div>
  )
}

function Linha({ linha }: { linha: LinhaBobina }) {
  if (typeof linha === 'string') return <p className="whitespace-pre-wrap break-words">{linha || ' '}</p>
  switch (linha.tipo) {
    case 'texto':
      return <p className="whitespace-pre-wrap break-words">{linha.texto}</p>
    case 'centro':
      return <p className="whitespace-pre-wrap text-center">{linha.texto}</p>
    case 'forte':
      return <p className="whitespace-pre-wrap text-center text-celula font-semibold">{linha.texto}</p>
    case 'par':
      return (
        <p className="flex justify-between gap-3">
          <span className="min-w-0 whitespace-pre-wrap break-words">{linha.esquerda}</span>
          <span className="shrink-0 text-right">{linha.direita}</span>
        </p>
      )
    case 'parForte':
      return (
        <p className="flex justify-between gap-3 text-celula font-semibold">
          <span className="min-w-0 whitespace-pre-wrap">{linha.esquerda}</span>
          <span className="shrink-0 text-right">{linha.direita}</span>
        </p>
      )
    case 'divisor':
      return (
        <p aria-hidden className="overflow-hidden whitespace-nowrap text-apagado">
          {TRACOS}
        </p>
      )
    case 'espaco':
      return <p aria-hidden>{' '}</p>
    case 'bloco':
      return <div className="my-2 flex justify-center">{linha.conteudo}</div>
  }
}
