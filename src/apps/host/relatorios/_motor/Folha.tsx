// Folha A4 desenhada a partir da lista do paginador, em pontos (1 pt = 4/3 px a 100%).
// Cada texto já vem quebrado em linhas que cabem; o overflow escondido é só a última garantia.

import type { CSSProperties } from 'react'
import type { Pagina } from './tipos'

export interface FolhaProps {
  pagina: Pagina
  className?: string
  style?: CSSProperties
}

export function Folha({ pagina, className, style }: FolhaProps) {
  return (
    <div
      className={['rl-folha', className].filter(Boolean).join(' ')}
      data-pagina={pagina.numero}
      aria-label={`Página ${pagina.numero} de ${pagina.total}`}
      role="document"
      style={{
        position: 'relative',
        width: `${pagina.largura}pt`,
        height: `${pagina.altura}pt`,
        background: '#ffffff',
        overflow: 'hidden',
        fontWeight: 400,
        ...style,
      }}
    >
      {pagina.elementos.map((e, i) =>
        e.tipo === 'regua' ? (
          <div
            key={i}
            aria-hidden
            style={{
              position: 'absolute',
              left: `${e.x}pt`,
              top: `${e.y}pt`,
              width: `${e.largura}pt`,
              height: 0,
              borderTop: `${e.espessura}pt solid ${e.cor}`,
            }}
          />
        ) : (
          <div
            key={i}
            data-papel={e.papel}
            className={e.fonte.familia === 'mono' ? 'font-mono' : 'font-sans'}
            style={{
              position: 'absolute',
              left: `${e.x}pt`,
              top: `${e.y}pt`,
              width: `${e.largura}pt`,
              fontSize: `${e.fonte.tamanho}pt`,
              lineHeight: `${e.alturaLinha}pt`,
              color: e.cor,
              textAlign: e.alinhar === 'direita' ? 'right' : 'left',
              whiteSpace: 'pre',
              overflow: 'hidden',
              fontWeight: 400,
              letterSpacing: 0,
            }}
          >
            {e.linhas.map((l, j) => (
              <div key={j} className="rl-linha" style={{ height: `${e.alturaLinha}pt`, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {l || ' '}
              </div>
            ))}
          </div>
        ),
      )}
    </div>
  )
}
