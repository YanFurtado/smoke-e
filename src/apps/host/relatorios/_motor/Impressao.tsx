// Camada de impressão: todas as folhas em tamanho real, no <body>, com @page A4 sem margem
// (a margem já está desenhada na folha). Na tela fica escondida.

import { createPortal } from 'react-dom'
import { Folha } from './Folha'
import type { Pagina } from './tipos'
import './impressao.css'

export interface ImpressaoProps {
  paginas: readonly Pagina[]
  orientacao?: 'retrato' | 'paisagem'
}

export function Impressao({ paginas, orientacao = 'retrato' }: ImpressaoProps) {
  if (typeof document === 'undefined') return null
  return createPortal(
    <div className="rl-impressao" aria-hidden>
      <style>{`@page { size: A4 ${orientacao === 'paisagem' ? 'landscape' : 'portrait'}; margin: 0; }`}</style>
      {paginas.map((p) => (
        <Folha key={p.numero} pagina={p} />
      ))}
    </div>,
    document.body,
  )
}
