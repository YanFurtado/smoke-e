// Diagramação comum aos dois destinos (ESC/POS e HTML).
//
// Quebra de linha, colunas e separadores são calculados aqui, uma vez, para a
// bobina impressa na térmica e a página do navegador saírem com as mesmas
// linhas. Cada caractere vale uma coluna: por isso o texto é normalizado antes
// (travessão vira hífen, reticências viram três pontos, emoji vira "?").

import type { Alinhamento, Bloco, CorrecaoQr, Documento, FormatoBarras, Tamanho } from './documento'

export type Peca =
  | { tipo: 'linha'; texto: string; negrito: boolean; alinhar: Alinhamento; tamanho: Tamanho }
  | {
      tipo: 'codigo_barras'
      dados: string
      formato: FormatoBarras
      altura: number
      largura: number
      legenda: boolean
      alinhar: Alinhamento
    }
  | { tipo: 'qrcode'; dados: string; modulo: number; correcao: CorrecaoQr; alinhar: Alinhamento }
  | { tipo: 'avanco'; linhas: number }
  | { tipo: 'corte'; parcial: boolean }

const TROCAS: Record<string, string> = {
  '\t': ' ',
  ' ': ' ', // espaço inseparável
  ' ': ' ',
  ' ': ' ',
  '‐': '-',
  '‑': '-',
  '‒': '-',
  '–': '-', // meia-risca
  '—': '-', // travessão
  '−': '-', // sinal de menos
  '‘': "'",
  '’': "'",
  '‚': "'",
  '“': '"',
  '”': '"',
  '„': '"',
  '•': '*',
  '…': '...',
}

/** Deixa o texto com um caractere por coluna e sem controle. */
export function normalizarTexto(texto: string): string {
  let saida = ''
  for (const ch of texto.normalize('NFC')) {
    const troca = TROCAS[ch]
    if (troca !== undefined) {
      saida += troca
      continue
    }
    const cp = ch.codePointAt(0)!
    if (cp < 0x20 || (cp >= 0x7f && cp < 0xa0)) continue // controle
    if (cp > 0xffff) {
      saida += '?' // fora do plano básico (emoji): ocupa 2 unidades em JS e não existe na térmica
      continue
    }
    if (cp >= 0x0300 && cp <= 0x036f) continue // acento solto que sobrou do NFC
    saida += ch
  }
  return saida
}

/**
 * Quebra por palavra. Linha que cabe sai igual (espaços mantidos); a que não
 * cabe é refeita palavra a palavra, com o mesmo recuo da primeira linha.
 * Palavra maior que a linha é cortada. Sempre devolve pelo menos uma linha.
 */
export function quebrarTexto(texto: string, largura: number): string[] {
  const linhas: string[] = []
  for (const paragrafo of texto.replace(/\r\n?/g, '\n').split('\n')) {
    const semFim = normalizarTexto(paragrafo).trimEnd()
    if (semFim.length <= largura) {
      linhas.push(semFim)
      continue
    }
    const recuoOriginal = semFim.length - semFim.trimStart().length
    const recuo = ' '.repeat(recuoOriginal < largura / 2 ? recuoOriginal : 0)
    const util = largura - recuo.length
    let atual = ''
    const fechar = () => {
      linhas.push(recuo + atual)
      atual = ''
    }
    for (let palavra of semFim.trim().split(/ +/)) {
      while (palavra.length > util) {
        if (atual) fechar()
        linhas.push(recuo + palavra.slice(0, util))
        palavra = palavra.slice(util)
      }
      if (!palavra) continue
      if (!atual) atual = palavra
      else if (atual.length + 1 + palavra.length <= util) atual += ' ' + palavra
      else {
        fechar()
        atual = palavra
      }
    }
    if (atual) fechar()
  }
  return linhas.length ? linhas : ['']
}

/** Esquerda e direita na largura exata; se não cabem, a esquerda quebra e a direita fica na última linha. */
export function montarColunas(esquerda: string, direita: string, largura: number): string[] {
  const dir = normalizarTexto(direita).slice(0, largura)
  const esq = normalizarTexto(esquerda)
  if (esq.length + (dir ? 1 : 0) + dir.length <= largura) {
    return [esq + ' '.repeat(largura - esq.length - dir.length) + dir]
  }
  const linhas = quebrarTexto(esq, largura)
  const ultima = linhas[linhas.length - 1]
  if (ultima.length + 1 + dir.length <= largura) {
    linhas[linhas.length - 1] = ultima + ' '.repeat(largura - ultima.length - dir.length) + dir
  } else if (dir) {
    linhas.push(dir.padStart(largura))
  }
  return linhas
}

export function diagramar(doc: Documento): Peca[] {
  const pecas: Peca[] = []
  for (const bloco of doc.blocos) pecas.push(...diagramarBloco(bloco, doc.colunas))
  return pecas
}

function diagramarBloco(bloco: Bloco, colunas: number): Peca[] {
  switch (bloco.tipo) {
    case 'texto': {
      const largura = Math.floor(colunas / bloco.estilo.tamanho)
      return quebrarTexto(bloco.texto, largura).map((texto) => ({ tipo: 'linha' as const, texto, ...bloco.estilo }))
    }
    case 'colunas': {
      const largura = Math.floor(colunas / bloco.estilo.tamanho)
      return montarColunas(bloco.esquerda, bloco.direita, largura).map((texto) => ({
        tipo: 'linha' as const,
        texto,
        negrito: bloco.estilo.negrito,
        tamanho: bloco.estilo.tamanho,
        alinhar: 'esquerda' as const,
      }))
    }
    case 'separador':
      return [{ tipo: 'linha', texto: normalizarTexto(bloco.caractere).repeat(colunas), negrito: false, alinhar: 'esquerda', tamanho: 1 }]
    case 'codigo_barras':
      return [{ ...bloco }]
    case 'qrcode':
      return [{ ...bloco }]
    case 'avanco':
      return [{ ...bloco }]
    case 'corte':
      return [{ ...bloco }]
  }
}

/** Linhas de texto como sairão na bobina (útil em teste e na pré-visualização em texto). */
export function comoTexto(doc: Documento): string {
  return diagramar(doc)
    .map((p) => {
      if (p.tipo !== 'linha') return `[${p.tipo}]`
      const largura = Math.floor(doc.colunas / p.tamanho)
      if (p.alinhar === 'centro') {
        const sobra = largura - p.texto.length
        return ' '.repeat(Math.floor(sobra / 2)) + p.texto
      }
      if (p.alinhar === 'direita') return p.texto.padStart(largura)
      return p.texto
    })
    .join('\n')
}
