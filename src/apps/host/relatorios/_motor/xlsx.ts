// Excel (.xlsx) sem dependência: uma planilha por seção, com o mesmo cabeçalho da folha,
// números como número (dinheiro com 2 casas, % como fração, datas como data do Excel) e
// os mesmos totais do modelo, para bater com a pré-visualização e o PDF.

import { descreverFiltros } from './filtros'
import { descreverCnpj, formatarDataHora, lerDataIso, partesNaLoja } from './formatos'
import type { CelulaModelo, ModeloRelatorio, SecaoModelo, TipoColuna } from './tipos'
import { criarZip } from './zip'

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

export function esc(t: string): string {
  return t
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function letraColuna(i: number): string {
  let s = ''
  let n = i + 1
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

const DIA = 86400000
const EPOCA_EXCEL = 25569 // 1970-01-01 no sistema de 1900

/** 'AAAA-MM-DD' -> número de série do Excel. */
export function serieData(texto: string): number | null {
  const p = lerDataIso(texto.slice(0, 10))
  return p ? Date.UTC(p.ano, p.mes - 1, p.dia) / DIA + EPOCA_EXCEL : null
}

/** Timestamptz ISO -> série do Excel na hora da loja (o Excel não tem fuso). */
export function serieDataHora(iso: string): number | null {
  const p = partesNaLoja(iso)
  return p ? Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo) / DIA + EPOCA_EXCEL : null
}

// ---------------------------------------------------------------------------
// Estilos

interface Estilo {
  fmt?: string
  negrito?: boolean
  tamanho?: number
  cinza?: boolean
  bordaTopo?: boolean
  bordaBase?: boolean
  direita?: boolean
}

class Estilos {
  private fmts = new Map<string, number>()
  private fontes = ['<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>']
  private bordas = ['<border><left/><right/><top/><bottom/><diagonal/></border>']
  private xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>']
  private chaves = new Map<string, number>()

  id(e: Estilo): number {
    const chave = JSON.stringify(e)
    const salvo = this.chaves.get(chave)
    if (salvo !== undefined) return salvo
    let numFmt = 0
    if (e.fmt) {
      if (!this.fmts.has(e.fmt)) this.fmts.set(e.fmt, 164 + this.fmts.size)
      numFmt = this.fmts.get(e.fmt)!
    }
    const fonte =
      `<font>${e.negrito ? '<b/>' : ''}<sz val="${e.tamanho ?? 11}"/>` +
      `${e.cinza ? '<color rgb="FF77746C"/>' : ''}<name val="Calibri"/><family val="2"/></font>`
    let idFonte = this.fontes.indexOf(fonte)
    if (idFonte < 0) idFonte = this.fontes.push(fonte) - 1
    const borda =
      `<border><left/><right/>${e.bordaTopo ? '<top style="thin"><color rgb="FF1C1B18"/></top>' : '<top/>'}` +
      `${e.bordaBase ? '<bottom style="thin"><color rgb="FF1C1B18"/></bottom>' : '<bottom/>'}<diagonal/></border>`
    let idBorda = this.bordas.indexOf(borda)
    if (idBorda < 0) idBorda = this.bordas.push(borda) - 1
    const xf =
      `<xf numFmtId="${numFmt}" fontId="${idFonte}" fillId="0" borderId="${idBorda}" xfId="0"` +
      `${numFmt ? ' applyNumberFormat="1"' : ''} applyFont="1"${idBorda ? ' applyBorder="1"' : ''}` +
      (e.direita ? ' applyAlignment="1"><alignment horizontal="right"/></xf>' : '/>')
    const id = this.xfs.push(xf) - 1
    this.chaves.set(chave, id)
    return id
  }

  xml(): string {
    const fmts = [...this.fmts].map(([f, id]) => `<numFmt numFmtId="${id}" formatCode="${esc(f)}"/>`).join('')
    return (
      XML +
      `<styleSheet xmlns="${NS}">` +
      (this.fmts.size ? `<numFmts count="${this.fmts.size}">${fmts}</numFmts>` : '') +
      `<fonts count="${this.fontes.length}">${this.fontes.join('')}</fonts>` +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      `<borders count="${this.bordas.length}">${this.bordas.join('')}</borders>` +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${this.xfs.length}">${this.xfs.join('')}</cellXfs>` +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>'
    )
  }
}

function formatoNumero(tipo: TipoColuna, casas?: number): string | undefined {
  switch (tipo) {
    case 'dinheiro':
      return '#,##0.00'
    case 'inteiro':
      return '#,##0'
    case 'quantidade':
      return casas ? `#,##0.${'0'.repeat(casas)}` : '#,##0'
    case 'percentual': {
      const c = casas ?? 1
      return c ? `0.${'0'.repeat(c)}%` : '0%'
    }
    case 'data':
      return 'dd/mm/yyyy'
    case 'dataHora':
      return 'dd/mm/yyyy hh:mm'
    default:
      return undefined
  }
}

// ---------------------------------------------------------------------------
// Planilhas

interface Celula {
  xml: string
  largura: number
}

function celulaXml(ref: string, c: CelulaModelo, estilos: Estilos, base: Estilo, casas?: number): Celula {
  const largura = c.texto.length
  if (c.valor === null || c.valor === '') {
    if (!c.texto) return { xml: '', largura: 0 }
    return { xml: textoXml(ref, c.texto, estilos.id(base)), largura }
  }
  let n: number | null = null
  if (c.tipo === 'data') n = serieData(String(c.valor))
  else if (c.tipo === 'dataHora') n = serieDataHora(String(c.valor))
  else if (typeof c.valor === 'number') n = c.valor
  if (n === null || !Number.isFinite(n)) return { xml: textoXml(ref, c.texto, estilos.id(base)), largura }
  const s = estilos.id({ ...base, fmt: formatoNumero(c.tipo, casas) })
  return { xml: `<c r="${ref}" s="${s}"><v>${n}</v></c>`, largura }
}

function textoXml(ref: string, t: string, s: number): string {
  return `<c r="${ref}" t="inlineStr" s="${s}"><is><t xml:space="preserve">${esc(t)}</t></is></c>`
}

function planilha(m: ModeloRelatorio, secao: SecaoModelo, estilos: Estilos): string {
  const linhas: string[] = []
  const larguras: number[] = secao.colunas.map((c) => Math.max(8, c.rotulo.length))
  const casasDe = (i: number) => secao.colunas[i]?.casas
  let r = 0
  const linha = (cels: string[], altura?: number) => {
    r++
    linhas.push(`<row r="${r}"${altura ? ` ht="${altura}" customHeight="1"` : ''}>${cels.join('')}</row>`)
  }
  const { empresa, usuario, emitidoEm } = m.contexto
  linha([textoXml(`A${r + 1}`, empresa.nomeFantasia, estilos.id({ negrito: true, tamanho: 12 }))])
  linha([textoXml(`A${r + 1}`, m.definicao.titulo, estilos.id({ negrito: true, tamanho: 12 }))])
  linha([textoXml(`A${r + 1}`, descreverFiltros(m.filtros, m.definicao.filtros), estilos.id({}))])
  linha([
    textoXml(
      `A${r + 1}`,
      `Loja ${empresa.loja} · ${empresa.cidade}-${empresa.uf} · ${descreverCnpj(empresa.cnpj)} · Emitido por ${usuario} em ${formatarDataHora(emitidoEm)}`,
      estilos.id({ cinza: true }),
    ),
  ])
  linha(secao.titulo ? [textoXml(`A${r + 1}`, secao.titulo, estilos.id({ negrito: true }))] : [])
  const linhaCabecalho = r + 1
  linha(
    secao.colunas.map((c, i) =>
      textoXml(`${letraColuna(i)}${r + 1}`, c.rotulo, estilos.id({ negrito: true, bordaBase: true, direita: c.tipo !== 'texto' && c.tipo !== 'codigo' && c.tipo !== 'data' && c.tipo !== 'dataHora' })),
    ),
  )

  for (const l of secao.linhas) {
    const ref = (i: number) => `${letraColuna(i)}${r + 1}`
    if (l.tipo === 'dados' || l.tipo === 'subtotal' || l.tipo === 'total') {
      const base: Estilo = l.tipo === 'dados' ? {} : { negrito: true, bordaTopo: true }
      const cels = l.celulas.map((c, i) => {
        const x = celulaXml(ref(i), c, estilos, base, casasDe(i))
        larguras[i] = Math.max(larguras[i] ?? 8, x.largura)
        return x.xml
      })
      linha(cels)
    } else if (l.tipo === 'grupo') {
      linha([textoXml(ref(0), l.texto, estilos.id({ negrito: true }))])
    } else if (l.tipo === 'vazio') {
      linha([textoXml(ref(0), l.texto, estilos.id({ cinza: true }))])
    } else if (l.tipo === 'resumo') {
      const cels = [textoXml(ref(0), l.rotulo, estilos.id({}))]
      l.valores.forEach((v, j) => cels.push(celulaXml(ref(j + 1), v, estilos, {}, undefined).xml))
      linha(cels)
    }
  }

  const cols = larguras.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(60, w + 3)}" customWidth="1"/>`).join('')
  const orientacao = m.definicao.orientacao === 'paisagem' ? 'landscape' : 'portrait'
  return (
    XML +
    `<worksheet xmlns="${NS}" xmlns:r="${NS_R}">` +
    '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${linhaCabecalho}" topLeftCell="A${linhaCabecalho + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    '<sheetFormatPr defaultRowHeight="15"/>' +
    (cols ? `<cols>${cols}</cols>` : '') +
    `<sheetData>${linhas.join('')}</sheetData>` +
    '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>' +
    `<pageSetup paperSize="9" orientation="${orientacao}" fitToWidth="1" fitToHeight="0"/>` +
    '</worksheet>'
  )
}

export function nomesDasPlanilhas(m: ModeloRelatorio): string[] {
  const usados = new Set<string>()
  return m.secoes.map((s) => {
    const base = (s.titulo || m.definicao.titulo).replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Relatório'
    let nome = base
    for (let n = 2; usados.has(nome.toLowerCase()); n++) nome = `${base.slice(0, 31 - ` (${n})`.length)} (${n})`
    usados.add(nome.toLowerCase())
    return nome
  })
}

export function gerarXlsx(m: ModeloRelatorio): Uint8Array {
  const estilos = new Estilos()
  const enc = new TextEncoder()
  const nomes = nomesDasPlanilhas(m)
  const folhas = m.secoes.map((s) => planilha(m, s, estilos))
  const n = folhas.length

  const tipos =
    XML +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    folhas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
    '</Types>'
  const rels =
    XML +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
    '</Relationships>'
  const pasta =
    XML +
    `<workbook xmlns="${NS}" xmlns:r="${NS_R}"><sheets>` +
    nomes.map((nome, i) => `<sheet name="${esc(nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
    '</sheets></workbook>'
  const relsPasta =
    XML +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    folhas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
    `<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    '</Relationships>'
  const criado = new Date(m.contexto.emitidoEm)
  const core =
    XML +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    `<dc:title>${esc(m.definicao.titulo)}</dc:title><dc:creator>${esc(m.contexto.usuario)}</dc:creator>` +
    (Number.isNaN(criado.getTime()) ? '' : `<dcterms:created xsi:type="dcterms:W3CDTF">${criado.toISOString().replace(/\.\d{3}Z$/, 'Z')}</dcterms:created>`) +
    '</cp:coreProperties>'

  const p = partesNaLoja(m.contexto.emitidoEm)
  return criarZip(
    [
      { nome: '[Content_Types].xml', dados: enc.encode(tipos) },
      { nome: '_rels/.rels', dados: enc.encode(rels) },
      { nome: 'docProps/core.xml', dados: enc.encode(core) },
      { nome: 'xl/workbook.xml', dados: enc.encode(pasta) },
      { nome: 'xl/_rels/workbook.xml.rels', dados: enc.encode(relsPasta) },
      { nome: 'xl/styles.xml', dados: enc.encode(estilos.xml()) },
      ...folhas.map((f, i) => ({ nome: `xl/worksheets/sheet${i + 1}.xml`, dados: enc.encode(f) })),
    ],
    p ?? undefined,
  )
}
