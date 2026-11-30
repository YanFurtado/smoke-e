// Medida de texto para a paginação. A largura usada é a MAIOR entre:
//  - a métrica da Helvetica/Courier do PDF (tabela abaixo, a mesma das fontes padrão do PDF), e
//  - a largura real na tela (canvas com a fonte da folha), quando há navegador.
// Assim a linha quebrada cabe na pré-visualização, na impressão e no PDF.

import type { Fonte } from './tipos'

// As mesmas pilhas do tema (src/ui/estilos.css: --font-sans e --font-mono), para o canvas medir a fonte da tela.
export const PILHA_SANS = '"Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
export const PILHA_MONO = 'Menlo, "SF Mono", ui-monospace, Consolas, "Liberation Mono", monospace'

// Larguras da Helvetica (unidades de 1/1000 em) dos códigos 32 a 255 da WinAnsiEncoding (cp1252).
// Medidas da Helvetica do sistema com CoreText e conferidas com o AFM da Adobe (o maior dos dois).
// prettier-ignore
const HELVETICA = [
  278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,
  1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,
  333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,634,
  744,0,222,556,333,1000,556,556,333,1000,667,333,1000,0,611,0,0,222,222,333,333,350,556,1000,333,1000,500,333,944,0,500,667,
  278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,576,537,278,333,333,365,556,834,834,834,611,
  667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,
  556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500,
]
const COURIER = 600

// Unicode -> byte da cp1252 nos códigos 0x80 a 0x9F.
const CP1252_ESPECIAIS: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88,
  0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93,
  0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
  0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
}
// Parecidos que a cp1252 não tem.
const TROCAS: Record<number, number> = { 0x2212: 0x2d, 0x2010: 0x2d, 0x2011: 0x2d, 0x00a0: 0x20, 0x202f: 0x20, 0x2009: 0x20 }

// Sinais que a cp1252 não tem e viram dois caracteres no PDF (a medida usa o mesmo texto trocado).
const SUBSTITUICOES: Array<[RegExp, string]> = [
  [/\u2192/g, '->'],
  [/\u2190/g, '<-'],
  [/\u2264/g, '<='],
  [/\u2265/g, '>='],
]

/** Texto como o PDF escreve (NFC e sinais sem equivalente na cp1252 trocados). */
export function textoParaPdf(texto: string): string {
  let t = texto.normalize('NFC')
  for (const [re, por] of SUBSTITUICOES) t = t.replace(re, por)
  return t
}

/** Byte da cp1252 para um código Unicode; '?' (0x3f) quando não existe. */
export function byteCp1252(codigo: number): number {
  if (TROCAS[codigo] !== undefined) return TROCAS[codigo]
  if ((codigo >= 0x20 && codigo <= 0x7e) || (codigo >= 0xa0 && codigo <= 0xff)) return codigo
  return CP1252_ESPECIAIS[codigo] ?? 0x3f
}

/** Bytes da cp1252 que o PDF escreve para o texto (NFC; o que a cp1252 não tem vira '?'). */
export function bytesCp1252(texto: string): number[] {
  const r: number[] = []
  for (const ch of textoParaPdf(texto)) {
    const cp = ch.codePointAt(0) ?? 0x3f
    r.push(cp === 0x09 || cp === 0x0a || cp === 0x0d ? 0x20 : byteCp1252(cp))
  }
  return r
}

/** Largura no PDF (Helvetica ou Courier), em pontos. */
export function larguraPdf(texto: string, fonte: Fonte): number {
  let u = 0
  for (const ch of textoParaPdf(texto)) {
    if (fonte.familia === 'mono') {
      u += COURIER
      continue
    }
    const b = byteCp1252(ch.codePointAt(0) ?? 0x3f)
    u += HELVETICA[b - 32] || 556
  }
  return (u * fonte.tamanho) / 1000
}

export type Medidor = (texto: string, fonte: Fonte) => number

export function fonteCss(fonte: Fonte): string {
  return `400 ${fonte.tamanho}pt ${fonte.familia === 'mono' ? PILHA_MONO : PILHA_SANS}`
}

/** Medidor com cache. No navegador, a maior entre a fonte da tela e a do PDF; sem canvas (testes), só a do PDF. */
export function criarMedidor(): Medidor {
  const cache = new Map<string, number>()
  let ctx: CanvasRenderingContext2D | null = null
  const semCanvas = typeof document === 'undefined' || (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
  if (!semCanvas) {
    try {
      ctx = document.createElement('canvas').getContext('2d')
    } catch {
      ctx = null
    }
  }
  let fonteAtual = ''
  return (texto, fonte) => {
    const chave = `${fonte.familia}${fonte.tamanho}|${texto}`
    const salvo = cache.get(chave)
    if (salvo !== undefined) return salvo
    let w = larguraPdf(texto, fonte)
    if (ctx) {
      const f = fonteCss(fonte)
      if (f !== fonteAtual) {
        ctx.font = f
        fonteAtual = f
      }
      // canvas mede em px CSS; 1 pt = 4/3 px
      w = Math.max(w, ctx.measureText(texto).width * 0.75)
    }
    cache.set(chave, w)
    return w
  }
}

export const medidorPdf: Medidor = larguraPdf

// ---------------------------------------------------------------------------
// Quebra de linha: nada passa da largura, nem nome comprido nem palavra sem espaço.

const FOLGA = 0.5 // pt de sobra em cada linha

/** Quebra o texto em linhas que cabem em `largura` (pt). Palavra maior que a linha é cortada por letra. */
export function quebrar(texto: string, largura: number, fonte: Fonte, medir: Medidor): string[] {
  const limite = Math.max(1, largura - FOLGA)
  const linhas: string[] = []
  const paragrafos = texto.replace(/\r\n?/g, '\n').split('\n')
  for (const paragrafo of paragrafos) {
    const palavras = paragrafo.replace(/[ \t]+/g, ' ').trim().split(' ').filter(Boolean)
    if (palavras.length === 0) {
      linhas.push('')
      continue
    }
    let atual = ''
    for (const palavra of palavras) {
      const tentativa = atual ? `${atual} ${palavra}` : palavra
      if (medir(tentativa, fonte) <= limite) {
        atual = tentativa
        continue
      }
      if (atual) linhas.push(atual)
      if (medir(palavra, fonte) <= limite) {
        atual = palavra
        continue
      }
      // palavra sozinha não cabe: corta por letra
      const pedacos = cortarPorLetra(palavra, limite, fonte, medir)
      linhas.push(...pedacos.slice(0, -1))
      atual = pedacos[pedacos.length - 1]
    }
    linhas.push(atual)
  }
  return linhas.length ? linhas : ['']
}

function cortarPorLetra(palavra: string, limite: number, fonte: Fonte, medir: Medidor): string[] {
  const pedacos: string[] = []
  let atual = ''
  for (const ch of palavra) {
    if (atual && medir(atual + ch, fonte) > limite) {
      pedacos.push(atual)
      atual = ch
    } else {
      atual += ch
    }
  }
  pedacos.push(atual)
  return pedacos
}

/** Uma linha só: corta com "…" se não couber. */
export function caber(texto: string, largura: number, fonte: Fonte, medir: Medidor): string {
  const limite = Math.max(1, largura - FOLGA)
  if (medir(texto, fonte) <= limite) return texto
  const chars = [...texto]
  let lo = 0
  let hi = chars.length
  while (lo < hi) {
    const meio = Math.ceil((lo + hi) / 2)
    if (medir(chars.slice(0, meio).join('').trimEnd() + '…', fonte) <= limite) lo = meio
    else hi = meio - 1
  }
  return lo === 0 ? (medir('…', fonte) <= limite ? '…' : '') : chars.slice(0, lo).join('').trimEnd() + '…'
}
