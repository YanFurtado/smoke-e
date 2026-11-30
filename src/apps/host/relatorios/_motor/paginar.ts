// Paginação A4: transforma o modelo em folhas com cabeçalho e rodapé (empresa, "Página X de Y",
// data do servidor). Cada texto já sai quebrado em linhas que cabem na sua coluna, então nada
// passa da folha, nem com nome comprido. A mesma lista de desenho vai para a tela, a impressão e o PDF.

import { descreverFiltros } from './filtros'
import { descreverCnpj, formatarDataHora } from './formatos'
import { caber, quebrar, type Medidor } from './metricas'
import { NUMERICOS, alinhamentoDe } from './montar'
import type { BlocoPagina, ColunaDef, Elemento, ElementoTexto, Fonte, LinhaModelo, ModeloRelatorio, Pagina, SecaoModelo } from './tipos'

export const A4 = { largura: 595.28, altura: 841.89 } as const

export const CORES = {
  tinta: '#1c1b18',
  texto2: '#55534d',
  apagado: '#77746c',
  /** Linha fina: tinta a 10% sobre o branco, já misturada (o PDF não tem transparência). */
  linhaFina: '#e8e8e8',
} as const

export const MEDIDAS = {
  margemLateral: 40,
  margemTopo: 36,
  margemBase: 30,
  vaoColunas: 8,
  alturaLinha: 11,
  respiro: 2.75,
}

const SANS = (tamanho: number): Fonte => ({ familia: 'sans', tamanho })
const MONO = (tamanho: number): Fonte => ({ familia: 'mono', tamanho })
const CORPO = 8.25 // 11 px a 100%: o menor texto permitido na tela
const F_TITULO = SANS(12)
const F_META = SANS(CORPO)
const F_SECAO = SANS(9)
const LH_TITULO = 16
const LH_META = 12
const LH_SECAO = 13

export function fonteDaColuna(c: ColunaDef): Fonte {
  return NUMERICOS.has(c.tipo) || c.tipo === 'codigo' ? MONO(CORPO) : SANS(CORPO)
}
function fonteDoRotulo(c: ColunaDef): Fonte {
  return NUMERICOS.has(c.tipo) ? MONO(CORPO) : SANS(CORPO)
}

export interface Geometria {
  largura: number
  altura: number
  util: number
}

export function geometria(orientacao: 'retrato' | 'paisagem' = 'retrato'): Geometria {
  const largura = orientacao === 'paisagem' ? A4.altura : A4.largura
  const altura = orientacao === 'paisagem' ? A4.largura : A4.altura
  return { largura, altura, util: largura - 2 * MEDIDAS.margemLateral }
}

// ---------------------------------------------------------------------------
// Larguras das colunas

/** Número e data não quebram enquanto couberem; o texto divide o que sobra pelo peso. */
export function larguraDasColunas(secao: SecaoModelo, util: number, medir: Medidor): number[] {
  const cols = secao.colunas
  const n = cols.length
  if (n === 0) return []
  const conteudo = util - MEDIDAS.vaoColunas * (n - 1)
  const nat = cols.map((c, i) => {
    let w = medir(c.rotulo, fonteDoRotulo(c))
    const f = fonteDaColuna(c)
    for (const l of secao.linhas) {
      if (l.tipo === 'dados' || l.tipo === 'subtotal' || l.tipo === 'total') {
        const t = l.celulas[i]?.texto
        if (t) w = Math.max(w, medir(t, l.celulas[i].tipo === 'texto' && l.tipo !== 'dados' ? SANS(CORPO) : f))
      }
    }
    return Math.min(Math.ceil(w + 1), conteudo)
  })
  const peso = cols.map((c) => Math.max(0.01, c.peso ?? 1))
  const somaNat = nat.reduce((a, b) => a + b, 0)
  if (somaNat <= conteudo) {
    const sobra = conteudo - somaNat
    const somaPeso = peso.reduce((a, b) => a + b, 0)
    return nat.map((w, i) => w + (sobra * peso[i]) / somaPeso)
  }
  const quebra = cols.map((c) => c.tipo === 'texto')
  const fixo = nat.reduce((a, w, i) => a + (quebra[i] ? 0 : w), 0)
  const idxTexto = cols.map((_, i) => i).filter((i) => quebra[i])
  const MIN = 24
  let resto = conteudo - fixo
  if (idxTexto.length === 0 || resto < MIN * idxTexto.length) {
    // nem o mínimo cabe: tudo encolhe na proporção (até número quebra, mas nada sai da folha)
    return nat.map((w) => (conteudo * w) / somaNat)
  }
  const w = nat.slice()
  let abertos = idxTexto.slice()
  // distribui o resto pelo peso, sem dar a uma coluna mais do que ela precisa
  for (let volta = 0; volta < n && abertos.length; volta++) {
    const somaPeso = abertos.reduce((a, i) => a + peso[i], 0)
    const saturados = abertos.filter((i) => (resto * peso[i]) / somaPeso >= nat[i])
    if (saturados.length === 0) {
      for (const i of abertos) w[i] = Math.max(MIN, (resto * peso[i]) / somaPeso)
      abertos = []
      break
    }
    for (const i of saturados) {
      w[i] = nat[i]
      resto -= nat[i]
    }
    abertos = abertos.filter((i) => !saturados.includes(i))
  }
  // garante a soma exata (o MIN pode ter passado um pouco)
  const total = w.reduce((a, b) => a + b, 0)
  return total > conteudo ? w.map((x) => (x * conteudo) / total) : w
}

// ---------------------------------------------------------------------------
// Itens do corpo (já com altura e desenho relativo ao topo do item)

interface Item {
  altura: number
  /** Elementos com y relativo ao topo do item. */
  elementos: Elemento[]
  bloco: BlocoPagina | null
  /** Junta com o próximo item (título, cabeçalho de colunas, grupo). */
  prende?: boolean
}

interface LayoutSecao {
  secao: SecaoModelo
  indice: number
  xs: number[]
  ws: number[]
}

function texto(x: number, y: number, largura: number, linhas: string[], fonte: Fonte, cor: string, alinhar: 'esquerda' | 'direita', papel: ElementoTexto['papel'], alturaLinha = MEDIDAS.alturaLinha): ElementoTexto {
  return { tipo: 'texto', x, y, largura, alturaLinha, linhas, fonte, cor, alinhar, papel }
}

function itemTitulo(lay: LayoutSecao, x: number, util: number, medir: Medidor, continua: boolean): Item | null {
  const t = lay.secao.titulo
  if (!t) return null
  const rot = continua ? `${t} (continuação)` : t
  const linhas = quebrar(rot, util, F_SECAO, medir)
  return {
    altura: linhas.length * LH_SECAO + 6,
    elementos: [texto(x, 0, util, linhas, F_SECAO, continua ? CORES.texto2 : CORES.tinta, 'esquerda', 'titulo', LH_SECAO)],
    bloco: { tipo: 'titulo', secao: lay.indice, texto: rot, continua },
    prende: true,
  }
}

function itemColunas(lay: LayoutSecao, medir: Medidor): Item {
  const { secao, xs, ws } = lay
  const linhasPorCol = secao.colunas.map((c, i) => quebrar(c.rotulo, ws[i], fonteDoRotulo(c), medir))
  const n = Math.max(1, ...linhasPorCol.map((l) => l.length))
  return {
    altura: n * MEDIDAS.alturaLinha + 2 * MEDIDAS.respiro,
    elementos: secao.colunas.map((c, i) => texto(xs[i], MEDIDAS.respiro, ws[i], linhasPorCol[i], fonteDoRotulo(c), CORES.apagado, alinhamentoDe(c), 'coluna')),
    bloco: { tipo: 'colunas', secao: lay.indice },
    prende: true,
  }
}

function itemLinha(lay: LayoutSecao, linha: LinhaModelo, x: number, util: number, medir: Medidor): Item {
  const { secao, xs, ws, indice } = lay
  const R = MEDIDAS.respiro
  const LH = MEDIDAS.alturaLinha
  const bloco: BlocoPagina = { tipo: 'linha', secao: indice, linha }
  if (linha.tipo === 'grupo' || linha.tipo === 'vazio') {
    const f = SANS(CORPO)
    const linhas = quebrar(linha.texto, util, f, medir)
    const topo = linha.tipo === 'grupo' ? 4 : 0
    return {
      altura: topo + linhas.length * LH + 2 * R,
      elementos: [
        { tipo: 'regua', x, y: 0, largura: util, espessura: 0.5, cor: CORES.linhaFina },
        texto(x, topo + R, util, linhas, f, linha.tipo === 'grupo' ? CORES.tinta : CORES.apagado, 'esquerda', linha.tipo),
      ],
      bloco,
      prende: linha.tipo === 'grupo',
    }
  }
  if (linha.tipo === 'resumo') {
    const fv = MONO(CORPO)
    const valor = linha.valores.map((v) => v.texto).join(' / ')
    const wValor = Math.min(util * 0.6, medir(valor, fv) + 1)
    const wRot = util - wValor - MEDIDAS.vaoColunas
    const lr = quebrar(linha.rotulo, wRot, SANS(CORPO), medir)
    const lv = quebrar(valor, wValor, fv, medir)
    const n = Math.max(lr.length, lv.length)
    return {
      altura: n * LH + 2 * R,
      elementos: [
        texto(x, R, wRot, lr, SANS(CORPO), CORES.texto2, 'esquerda', 'resumo'),
        texto(x + util - wValor, R, wValor, lv, fv, CORES.tinta, 'direita', 'resumo'),
      ],
      bloco,
    }
  }
  // dados, subtotal, total
  const linhasPorCol = secao.colunas.map((c, i) => {
    const cel = linha.celulas[i]
    if (!cel || !cel.texto) return ['']
    const f = cel.tipo === 'texto' && linha.tipo !== 'dados' ? SANS(CORPO) : fonteDaColuna(c)
    return quebrar(cel.texto, ws[i], f, medir)
  })
  const n = Math.max(1, ...linhasPorCol.map((l) => l.length))
  const regua: Elemento =
    linha.tipo === 'total'
      ? { tipo: 'regua', x, y: 0, largura: util, espessura: 0.75, cor: CORES.tinta }
      : linha.tipo === 'subtotal'
        ? { tipo: 'regua', x, y: 0, largura: util, espessura: 0.5, cor: CORES.apagado }
        : { tipo: 'regua', x, y: 0, largura: util, espessura: 0.5, cor: CORES.linhaFina }
  return {
    altura: n * LH + 2 * R,
    elementos: [
      regua,
      ...secao.colunas.map((c, i) => {
        const cel = linha.celulas[i]
        const f = cel && cel.tipo === 'texto' && linha.tipo !== 'dados' ? SANS(CORPO) : fonteDaColuna(c)
        return texto(xs[i], R, ws[i], linhasPorCol[i], f, CORES.tinta, alinhamentoDe(c), linha.tipo === 'dados' ? 'celula' : 'total')
      }),
    ],
    bloco,
  }
}

/** Item maior que a folha inteira: corta as linhas que não cabem (com "…"). Só em caso extremo. */
function cortarItem(item: Item, alturaMax: number, medir: Medidor): Item {
  const R = MEDIDAS.respiro
  const maxLinhas = Math.max(1, Math.floor((alturaMax - 2 * R - 4) / MEDIDAS.alturaLinha))
  const elementos = item.elementos.map((e) => {
    if (e.tipo !== 'texto' || e.linhas.length <= maxLinhas) return e
    const linhas = e.linhas.slice(0, maxLinhas)
    linhas[maxLinhas - 1] = caber(linhas[maxLinhas - 1] + '…', e.largura, e.fonte, medir)
    return { ...e, linhas }
  })
  return { ...item, elementos, altura: Math.min(item.altura, maxLinhas * MEDIDAS.alturaLinha + 2 * R + 4) }
}

// ---------------------------------------------------------------------------
// Cabeçalho e rodapé

interface Cabecalho {
  elementos: Elemento[]
  /** y onde começa o corpo. */
  corpo: number
}

function duasColunas(esq: string[], dir: string[], fEsq: Fonte[], fDir: Fonte[], util: number, medir: Medidor): [number, number] {
  // +1 pt: a quebra de linha guarda uma folga, então a coluna precisa de um pouco mais que o texto
  const natE = Math.ceil(Math.max(0, ...esq.map((t, i) => medir(t, fEsq[i])))) + 1
  const natD = Math.ceil(Math.max(0, ...dir.map((t, i) => medir(t, fDir[i])))) + 1
  const vao = 16
  if (natE + natD + vao <= util) return [util - natD - vao, natD]
  const metade = (util - vao) / 2
  if (natE <= metade) return [natE, util - vao - natE]
  if (natD <= metade) return [util - vao - natD, natD]
  return [metade, metade]
}

function cabecalhoPrimeira(m: ModeloRelatorio, g: Geometria, medir: Medidor): Cabecalho {
  const x = MEDIDAS.margemLateral
  const y0 = MEDIDAS.margemTopo
  const { empresa, usuario, emitidoEm } = m.contexto
  const local = `Loja ${empresa.loja} · ${empresa.cidade}-${empresa.uf} · ${descreverCnpj(empresa.cnpj)}`
  const filtros = descreverFiltros(m.filtros, m.definicao.filtros)
  const emitido = `Emitido por ${usuario} em ${formatarDataHora(emitidoEm)}`
  const [wE, wD] = duasColunas(
    [empresa.nomeFantasia, local],
    [m.definicao.titulo, filtros, emitido],
    [F_TITULO, F_META],
    [F_TITULO, F_META, F_META],
    g.util,
    medir,
  )
  const xD = x + g.util - wD
  const els: Elemento[] = []
  let yE = y0
  const nome = quebrar(empresa.nomeFantasia, wE, F_TITULO, medir)
  els.push(texto(x, yE, wE, nome, F_TITULO, CORES.tinta, 'esquerda', 'cabecalho', LH_TITULO))
  yE += nome.length * LH_TITULO + 4
  const loc = quebrar(local, wE, F_META, medir)
  els.push(texto(x, yE, wE, loc, F_META, CORES.apagado, 'esquerda', 'cabecalho', LH_META))
  yE += loc.length * LH_META
  let yD = y0
  const tit = quebrar(m.definicao.titulo, wD, F_TITULO, medir)
  els.push(texto(xD, yD, wD, tit, F_TITULO, CORES.tinta, 'direita', 'cabecalho', LH_TITULO))
  yD += tit.length * LH_TITULO + 4
  const fil = quebrar(filtros, wD, F_META, medir)
  els.push(texto(xD, yD, wD, fil, F_META, CORES.texto2, 'direita', 'cabecalho', LH_META))
  yD += fil.length * LH_META
  const emi = quebrar(emitido, wD, F_META, medir)
  els.push(texto(xD, yD, wD, emi, F_META, CORES.apagado, 'direita', 'cabecalho', LH_META))
  yD += emi.length * LH_META
  const yRegua = Math.max(yE, yD) + 10
  els.push({ tipo: 'regua', x, y: yRegua, largura: g.util, espessura: 0.75, cor: CORES.tinta })
  return { elementos: els, corpo: yRegua + 0.75 + 14 }
}

function cabecalhoSeguinte(m: ModeloRelatorio, g: Geometria, medir: Medidor): Cabecalho {
  const x = MEDIDAS.margemLateral
  const y0 = MEDIDAS.margemTopo
  const esq = m.contexto.empresa.nomeFantasia
  const dir = `${m.definicao.titulo} · ${descreverFiltros(m.filtros, m.definicao.filtros)}`
  const [wE, wD] = duasColunas([esq], [dir], [F_META], [F_META], g.util, medir)
  const le = quebrar(esq, wE, F_META, medir)
  const ld = quebrar(dir, wD, F_META, medir)
  const h = Math.max(le.length, ld.length) * LH_META
  const yRegua = y0 + h + 6
  return {
    elementos: [
      texto(x, y0, wE, le, F_META, CORES.texto2, 'esquerda', 'cabecalho', LH_META),
      texto(x + g.util - wD, y0, wD, ld, F_META, CORES.apagado, 'direita', 'cabecalho', LH_META),
      { tipo: 'regua', x, y: yRegua, largura: g.util, espessura: 0.5, cor: CORES.linhaFina },
    ],
    corpo: yRegua + 0.5 + 12,
  }
}

/** y do topo do rodapé (texto); o corpo termina antes disso. */
function topoRodape(g: Geometria) {
  return g.altura - MEDIDAS.margemBase - LH_META
}
function fimDoCorpo(g: Geometria) {
  return topoRodape(g) - 6 - 8
}

function rodape(m: ModeloRelatorio, g: Geometria, numero: number, total: number, medir: Medidor): Elemento[] {
  const x = MEDIDAS.margemLateral
  const y = topoRodape(g)
  const pag = `Página ${numero} de ${total}`
  const wPag = medir(`Página ${total} de ${total}`, F_META) + 2
  const { empresa, emitidoEm } = m.contexto
  const esq = caber(`${empresa.nomeFantasia} · Loja ${empresa.loja} · ${m.definicao.titulo} · ${formatarDataHora(emitidoEm)}`, g.util - wPag - 16, F_META, medir)
  return [
    { tipo: 'regua', x, y: y - 6, largura: g.util, espessura: 0.5, cor: CORES.linhaFina },
    texto(x, y, g.util - wPag - 16, [esq], F_META, CORES.apagado, 'esquerda', 'rodape', LH_META),
    texto(x + g.util - wPag, y, wPag, [pag], F_META, CORES.apagado, 'direita', 'rodape', LH_META),
  ]
}

// ---------------------------------------------------------------------------

function deslocar(els: Elemento[], dy: number): Elemento[] {
  return els.map((e) => ({ ...e, y: e.y + dy }))
}

/** Pagina o relatório em folhas A4. Determinístico para o mesmo medidor. */
export function paginar(m: ModeloRelatorio, medir: Medidor): Pagina[] {
  const g = geometria(m.definicao.orientacao)
  const x = MEDIDAS.margemLateral
  const cab1 = cabecalhoPrimeira(m, g, medir)
  const cabN = cabecalhoSeguinte(m, g, medir)
  const fim = fimDoCorpo(g)

  interface Corpo {
    elementos: Elemento[]
    blocos: BlocoPagina[]
  }
  const corpos: Corpo[] = []
  let atual: Corpo = { elementos: [], blocos: [] }
  let y = cab1.corpo
  let topoPagina = cab1.corpo
  corpos.push(atual)

  const novaPagina = () => {
    atual = { elementos: [], blocos: [] }
    corpos.push(atual)
    y = cabN.corpo
    topoPagina = cabN.corpo
  }
  const colocar = (it: Item) => {
    atual.elementos.push(...deslocar(it.elementos, y))
    if (it.bloco) atual.blocos.push(it.bloco)
    y += it.altura
  }
  const alturaMax = fim - cabN.corpo

  m.secoes.forEach((secao, indice) => {
    const ws = larguraDasColunas(secao, g.util, medir)
    const xs: number[] = []
    ws.reduce((acc, w) => {
      xs.push(acc)
      return acc + w + MEDIDAS.vaoColunas
    }, x)
    const lay: LayoutSecao = { secao, indice, xs, ws }
    const temTabela = secao.linhas.some((l) => l.tipo === 'dados' || l.tipo === 'total' || l.tipo === 'subtotal')

    // espaço antes da seção (menos no topo da folha)
    if (y > topoPagina) y += 16

    const abertura = (continua: boolean): Item[] => {
      const its: Item[] = []
      const t = itemTitulo(lay, x, g.util, medir, continua)
      if (t) its.push(t)
      if (temTabela) its.push(itemColunas(lay, medir))
      return its
    }

    // um item nunca pode ser maior que a folha vazia (com o título e as colunas repetidos)
    const limiteItem = alturaMax - abertura(true).reduce((a, p) => a + p.altura, 0) - 2
    const itens: Item[] = secao.linhas.map((l) => itemLinha(lay, l, x, g.util, medir))
    // total + resumo andam juntos
    const iTotal = secao.linhas.findIndex((l) => l.tipo === 'total' || l.tipo === 'resumo')

    let pendentes = abertura(false)
    for (let i = 0; i < itens.length; i++) {
      let it = itens[i]
      if (it.altura > limiteItem) it = cortarItem(it, limiteItem, medir)
      // altura que precisa caber junto: o que está preso + este item (+ o próximo, se este prende)
      let precisa = pendentes.reduce((a, p) => a + p.altura, 0) + it.altura
      if (it.prende && i + 1 < itens.length) precisa += Math.min(itens[i + 1].altura, alturaMax / 4)
      if (i === iTotal) precisa = pendentes.reduce((a, p) => a + p.altura, 0) + itens.slice(i).reduce((a, p) => a + p.altura, 0)
      if (y + precisa > fim && y > topoPagina) {
        novaPagina()
        pendentes = abertura(i > 0)
      }
      for (const p of pendentes) colocar(p)
      pendentes = []
      colocar(it)
    }
    for (const p of pendentes) colocar(p) // seção sem linhas (não acontece: há sempre "vazio")
  })

  const total = corpos.length
  return corpos.map((c, i) => ({
    numero: i + 1,
    total,
    largura: g.largura,
    altura: g.altura,
    elementos: [...(i === 0 ? cab1.elementos : cabN.elementos), ...c.elementos, ...rodape(m, g, i + 1, total, medir)],
    blocos: c.blocos,
  }))
}
