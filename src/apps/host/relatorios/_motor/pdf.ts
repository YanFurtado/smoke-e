// PDF sem dependência: escreve as mesmas folhas da pré-visualização com as fontes padrão do PDF
// (Helvetica no lugar da Inter, Courier no lugar da Menlo, WinAnsiEncoding para os acentos).
// Só texto e linhas: o arquivo fica pequeno e o texto continua selecionável.

import { partesNaLoja } from './formatos'
import { bytesCp1252, larguraPdf } from './metricas'
import type { ElementoTexto, Pagina } from './tipos'

export interface InfoPdf {
  titulo: string
  autor?: string
  /** Hora do servidor (ISO) da emissão. */
  criadoEm?: string
}

const num = (n: number) => {
  const t = (Math.round(n * 100) / 100).toFixed(2)
  return t.replace(/\.?0+$/, '') || '0'
}

function cor(hex: string): string {
  const h = hex.replace('#', '')
  const v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  return v.map((x) => (Math.round(x * 1000) / 1000).toString()).join(' ')
}

/** String literal do PDF a partir do texto (cp1252, com escape; só ASCII no arquivo). */
export function stringPdf(texto: string): string {
  let r = '('
  for (const b of bytesCp1252(texto)) {
    if (b === 0x28 || b === 0x29 || b === 0x5c) r += '\\' + String.fromCharCode(b)
    else if (b < 0x20 || b > 0x7e) r += '\\' + b.toString(8).padStart(3, '0')
    else r += String.fromCharCode(b)
  }
  return r + ')'
}

function desenharTexto(e: ElementoTexto, altura: number): string {
  const fonte = e.fonte.familia === 'mono' ? 'F2' : 'F1'
  const fs = e.fonte.tamanho
  let s = `BT /${fonte} ${num(fs)} Tf ${cor(e.cor)} rg\n`
  e.linhas.forEach((linha, i) => {
    if (!linha) return
    const w = larguraPdf(linha, e.fonte)
    // segurança: se a fonte do PDF fosse mais larga que a coluna, comprime a linha (nunca sai da folha)
    const escala = w > e.largura + 0.01 ? (100 * e.largura) / w : 100
    const wFinal = (w * escala) / 100
    const x = e.alinhar === 'direita' ? e.x + e.largura - wFinal : e.x
    const base = altura - (e.y + i * e.alturaLinha + e.alturaLinha / 2 + fs * 0.35)
    s += `${num(escala)} Tz 1 0 0 1 ${num(x)} ${num(base)} Tm ${stringPdf(linha)} Tj\n`
  })
  return s + 'ET\n'
}

function conteudoDaPagina(p: Pagina): string {
  let s = ''
  for (const e of p.elementos) {
    if (e.tipo === 'regua') {
      const y = p.altura - (e.y + e.espessura / 2)
      s += `${cor(e.cor)} RG ${num(e.espessura)} w ${num(e.x)} ${num(y)} m ${num(e.x + e.largura)} ${num(y)} l S\n`
    } else {
      s += desenharTexto(e, p.altura)
    }
  }
  return s
}

function dataPdf(iso?: string): string | null {
  if (!iso) return null
  const p = partesNaLoja(iso)
  if (!p) return null
  const d = (n: number) => String(n).padStart(2, '0')
  return `D:${p.ano}${d(p.mes)}${d(p.dia)}${d(p.hora)}${d(p.minuto)}${d(p.segundo)}-03'00'`
}

/** Gera o PDF das folhas. Uma página do PDF por folha, no mesmo tamanho (A4). */
export function gerarPdf(paginas: Pagina[], info: InfoPdf): Uint8Array {
  const objetos: string[] = []
  const nPag = paginas.length
  const idPagina = (i: number) => 6 + 2 * i
  objetos[1] = '<< /Type /Catalog /Pages 2 0 R >>'
  objetos[2] = `<< /Type /Pages /Kids [${paginas.map((_, i) => `${idPagina(i)} 0 R`).join(' ')}] /Count ${nPag} >>`
  objetos[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
  objetos[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>'
  const data = dataPdf(info.criadoEm)
  objetos[5] =
    `<< /Title ${stringPdf(info.titulo)} /Producer (Smoke House PDV)` +
    (info.autor ? ` /Author ${stringPdf(info.autor)}` : '') +
    (data ? ` /CreationDate (${data})` : '') +
    ' >>'
  paginas.forEach((p, i) => {
    const conteudo = conteudoDaPagina(p)
    objetos[idPagina(i)] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(p.largura)} ${num(p.altura)}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${idPagina(i) + 1} 0 R >>`
    objetos[idPagina(i) + 1] = `<< /Length ${conteudo.length} >>\nstream\n${conteudo}endstream`
  })

  // todo o arquivo é ASCII, menos os 4 bytes do comentário binário: posição = índice na string
  let s = '%PDF-1.4\n%âãÏÓ\n'
  const posicoes: number[] = []
  for (let id = 1; id < objetos.length; id++) {
    posicoes[id] = s.length
    s += `${id} 0 obj\n${objetos[id]}\nendobj\n`
  }
  const inicioXref = s.length
  s += `xref\n0 ${objetos.length}\n0000000000 65535 f \n`
  for (let id = 1; id < objetos.length; id++) s += `${String(posicoes[id]).padStart(10, '0')} 00000 n \n`
  s += `trailer\n<< /Size ${objetos.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`

  const bytes = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i) & 0xff
  return bytes
}
