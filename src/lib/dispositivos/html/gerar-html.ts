// Documento → página HTML de 80 mm (impressão do navegador).
//
// É o caminho quando não há app instalado nem impressora pareada por WebUSB ou
// Web Serial. Usa as mesmas linhas da térmica (ver diagramar.ts), em Menlo,
// numa largura útil de 72 mm. Barras e QR Code saem em SVG.

import qrcode from 'qrcode-generator'
import { modulosCode128, modulosEan13 } from '../barras/barras'
import { diagramar, type Peca } from '../documento/diagramar'
import type { Documento } from '../documento/documento'

export interface OpcoesHtml {
  /** Largura útil do papel em mm. 72 na bobina de 80 mm. */
  larguraUtilMm?: number
  /** Margem de cima e de baixo em mm. */
  margemMm?: number
}

/** 203 dpi: 8 pontos por mm. */
const PONTOS_POR_MM = 8
/** Avanço do caractere de Menlo e Consolas, em em. */
const AVANCO_FONTE = 0.6

export function escaparHtml(texto: string): string {
  return texto.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)
}

const mm = (n: number) => `${Number(n.toFixed(3))}mm`

export function svgCode128(dados: string, alturaMm: number, moduloMm: number): string {
  const larguras = modulosCode128(dados)
  const total = larguras.reduce((a, b) => a + b, 0) + 20 // 10 módulos de margem de cada lado
  let x = 10
  let caminho = ''
  larguras.forEach((w, i) => {
    if (i % 2 === 0) caminho += `M${x} 0h${w}v1h-${w}z`
    x += w
  })
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} 1" preserveAspectRatio="none" ` +
    `width="${mm(total * moduloMm)}" height="${mm(alturaMm)}" shape-rendering="crispEdges" role="img" aria-label="${escaparHtml(dados)}">` +
    `<path d="${caminho}" fill="#000"/></svg>`
  )
}

export function svgEan13(dados: string, alturaMm: number, moduloMm: number): string {
  const bits = modulosEan13(dados)
  const total = bits.length + 18
  let caminho = ''
  for (let i = 0; i < bits.length; ) {
    if (bits[i] !== '1') {
      i++
      continue
    }
    let j = i
    while (bits[j] === '1') j++
    caminho += `M${i + 9} 0h${j - i}v1h-${j - i}z`
    i = j
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} 1" preserveAspectRatio="none" ` +
    `width="${mm(total * moduloMm)}" height="${mm(alturaMm)}" shape-rendering="crispEdges" role="img" aria-label="${escaparHtml(dados)}">` +
    `<path d="${caminho}" fill="#000"/></svg>`
  )
}

export function svgQrCode(dados: string, moduloMm: number, correcao: 'L' | 'M' | 'Q' | 'H' = 'M'): string {
  const qr = qrcode(0, correcao)
  // bytes UTF-8, como na térmica (a biblioteca lê cada caractere como um byte)
  qr.addData(Array.from(new TextEncoder().encode(dados), (b) => String.fromCharCode(b)).join(''), 'Byte')
  qr.make()
  const n = qr.getModuleCount()
  const margem = 4
  const lado = n + margem * 2
  let caminho = ''
  for (let l = 0; l < n; l++) {
    for (let col = 0; col < n; ) {
      if (!qr.isDark(l, col)) {
        col++
        continue
      }
      let fim = col
      while (fim < n && qr.isDark(l, fim)) fim++
      caminho += `M${col + margem} ${l + margem}h${fim - col}v1h-${fim - col}z`
      col = fim
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" width="${mm(lado * moduloMm)}" height="${mm(lado * moduloMm)}" ` +
    `shape-rendering="crispEdges" role="img" aria-label="QR Code"><rect width="${lado}" height="${lado}" fill="#fff"/>` +
    `<path d="${caminho}" fill="#000"/></svg>`
  )
}

function pecaHtml(p: Peca): string {
  switch (p.tipo) {
    case 'linha': {
      const classes = ['l', p.alinhar === 'centro' ? 'c' : p.alinhar === 'direita' ? 'd' : '', p.negrito ? 'n' : '', p.tamanho === 2 ? 't2' : '']
        .filter(Boolean)
        .join(' ')
      return `<div class="${classes}">${escaparHtml(p.texto) || '&#8203;'}</div>`
    }
    case 'codigo_barras': {
      const moduloMm = p.largura / PONTOS_POR_MM
      const alturaMm = p.altura / PONTOS_POR_MM
      const svg = p.formato === 'EAN13' ? svgEan13(p.dados, alturaMm, moduloMm) : svgCode128(p.dados, alturaMm, moduloMm)
      const legenda = p.legenda ? `<div class="legenda">${escaparHtml(p.dados)}</div>` : ''
      return `<div class="fig ${p.alinhar}">${svg}${legenda}</div>`
    }
    case 'qrcode':
      return `<div class="fig ${p.alinhar}">${svgQrCode(p.dados, p.modulo / PONTOS_POR_MM, p.correcao)}</div>`
    case 'avanco':
      return `<div class="avanco" style="height:${p.linhas * 1.35}em"></div>`
    case 'corte':
      return '<div class="corte" aria-hidden="true"></div>'
  }
}

/** Só o miolo (a bobina), para encaixar numa pré-visualização. */
export function gerarBobinaHtml(doc: Documento): string {
  return `<div class="bobina">${diagramar(doc).map(pecaHtml).join('')}</div>`
}

export function estilosBobina(doc: Documento, opcoes: OpcoesHtml = {}): string {
  const largura = opcoes.larguraUtilMm ?? 72
  const margem = opcoes.margemMm ?? 4
  const fonte = largura / (doc.colunas * AVANCO_FONTE)
  return `
@page { size: 80mm auto; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; color: #000; }
.bobina { width: ${mm(largura)}; margin: 0 auto; padding: ${mm(margem)} 0;
  font-family: Menlo, Consolas, "DejaVu Sans Mono", "Courier New", monospace; font-size: ${mm(fonte)}; line-height: 1.35;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.l { white-space: pre; overflow: hidden; }
.c { text-align: center; } .d { text-align: right; }
.n { font-weight: 600; }
.t2 { font-size: 2em; line-height: 1.2; }
.fig { display: flex; flex-direction: column; align-items: flex-start; margin: 1.5mm 0; }
.fig.centro { align-items: center; } .fig.direita { align-items: flex-end; }
.fig svg { display: block; }
.legenda { margin-top: 0.8mm; letter-spacing: 0.08em; }
.corte { margin: 4mm 0; border-top: 1px dashed #888; }
@media print {
  .corte { border: 0; margin: 0; break-after: page; }
}
@media screen {
  body { background: #f4f3ef; padding: 24px 16px; }
  .bobina { background: #fffdf8; color: #1c1b18; padding: ${mm(margem)} 4mm; width: ${mm(largura + 8)};
    box-shadow: 0 12px 32px rgba(0,0,0,0.10); max-width: 100%; overflow: hidden; }
}`
}

/** Página completa, pronta para o iframe de impressão. */
export function gerarHtml(doc: Documento, opcoes: OpcoesHtml = {}): string {
  return (
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${escaparHtml(doc.titulo)}</title><style>${estilosBobina(doc, opcoes)}</style></head>` +
    `<body>${gerarBobinaHtml(doc)}</body></html>`
  )
}
