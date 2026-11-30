// Documento → linhas do componente <Bobina> do src/ui (pré-visualização na tela).
// Assim o D10 e o N03 mostram exatamente o que vai sair na térmica.

import { createElement } from 'react'
import type { LinhaBobina } from '@/ui/Bobina'
import { svgCode128, svgEan13, svgQrCode } from '../html/gerar-html'
import { montarColunas, quebrarTexto } from './diagramar'
import type { Documento } from './documento'

const PONTOS_POR_MM = 8

function figura(svg: string, legenda?: string): LinhaBobina {
  return {
    tipo: 'bloco',
    conteudo: createElement(
      'span',
      { style: { display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 4 } },
      createElement('span', { dangerouslySetInnerHTML: { __html: svg } }),
      legenda ? createElement('span', null, legenda) : null,
    ),
  }
}

export function paraLinhasBobina(doc: Documento): LinhaBobina[] {
  const linhas: LinhaBobina[] = []
  for (const b of doc.blocos) {
    switch (b.tipo) {
      case 'texto': {
        const largura = Math.floor(doc.colunas / b.estilo.tamanho)
        for (const texto of quebrarTexto(b.texto, largura)) {
          if (b.estilo.alinhar === 'centro') linhas.push({ tipo: b.estilo.negrito || b.estilo.tamanho === 2 ? 'forte' : 'centro', texto })
          else if (b.estilo.alinhar === 'direita') linhas.push(texto.padStart(largura))
          else linhas.push(texto)
        }
        break
      }
      case 'colunas': {
        const largura = Math.floor(doc.colunas / b.estilo.tamanho)
        const partes = montarColunas(b.esquerda, b.direita, largura)
        if (partes.length === 1) linhas.push({ tipo: b.estilo.negrito ? 'parForte' : 'par', esquerda: b.esquerda, direita: b.direita })
        else linhas.push(...partes)
        break
      }
      case 'separador':
        linhas.push({ tipo: 'divisor' })
        break
      case 'avanco':
        for (let i = 0; i < Math.min(b.linhas, 3); i++) linhas.push({ tipo: 'espaco' })
        break
      case 'qrcode':
        linhas.push(figura(svgQrCode(b.dados, b.modulo / PONTOS_POR_MM, b.correcao)))
        break
      case 'codigo_barras': {
        const altura = b.altura / PONTOS_POR_MM
        const modulo = b.largura / PONTOS_POR_MM
        const svg = b.formato === 'EAN13' ? svgEan13(b.dados, altura, modulo) : svgCode128(b.dados, altura, modulo)
        linhas.push(figura(svg, b.legenda ? b.dados : undefined))
        break
      }
      case 'corte':
        break
    }
  }
  return linhas
}
