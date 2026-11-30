// Aplica a definição aos dados: formata as células e calcula agrupamentos, subtotais, totais e resumo.
// Os totais são calculados aqui, uma vez, em unidades inteiras (centavos), e a folha, o PDF e o Excel
// mostram exatamente estes números. Nada aqui altera os dados recebidos.

import { periodoNumAno } from './filtros'
import {
  centavos,
  formatarData,
  formatarDataHora,
  formatarDecimal,
  formatarDinheiro,
  formatarInteiro,
  formatarPercentual,
  numero,
} from './formatos'
import type {
  CalculoResumo,
  CelulaModelo,
  ColunaDef,
  CondicaoLinha,
  ContextoEmissao,
  DadosRelatorio,
  DefinicaoRelatorio,
  FiltrosRelatorio,
  Linha,
  LinhaModelo,
  ModeloRelatorio,
  SecaoDef,
  SecaoModelo,
  TipoColuna,
  ValorCelula,
} from './tipos'

export const NUMERICOS: ReadonlySet<TipoColuna> = new Set(['inteiro', 'quantidade', 'dinheiro', 'percentual'])

export function alinhamentoDe(c: ColunaDef) {
  return c.alinhar ?? (NUMERICOS.has(c.tipo) ? 'direita' : 'esquerda')
}

export function agregacaoDe(c: ColunaDef): 'soma' | 'contagem' | 'participacao' | 'razao' | 'nenhum' {
  if (c.tipo === 'percentual' && c.participacaoDe) return 'participacao'
  if (c.tipo === 'percentual' && c.razaoDe) return 'razao'
  if (c.total) return c.total
  return c.tipo === 'dinheiro' || c.tipo === 'inteiro' || c.tipo === 'quantidade' ? 'soma' : 'nenhum'
}

const vazia = (tipo: TipoColuna): CelulaModelo => ({ texto: '', valor: null, tipo })

/** Formata um valor bruto conforme o tipo. Dinheiro chega em reais e é guardado em reais no modelo. */
export function celula(tipo: TipoColuna, v: ValorCelula, opcoes: { casas?: number; semAno?: boolean } = {}): CelulaModelo {
  if (v === null || v === undefined || v === '') return vazia(tipo)
  switch (tipo) {
    case 'dinheiro': {
      const c = centavos(v)
      return c === null ? { texto: String(v), valor: null, tipo } : { texto: formatarDinheiro(c), valor: c / 100, tipo }
    }
    case 'inteiro': {
      const n = numero(v)
      return n === null ? { texto: String(v), valor: null, tipo } : { texto: formatarInteiro(n), valor: Math.round(n), tipo }
    }
    case 'quantidade': {
      const n = numero(v)
      const casas = opcoes.casas ?? 0
      return n === null ? { texto: String(v), valor: null, tipo } : { texto: formatarDecimal(n, casas), valor: arred(n, casas), tipo }
    }
    case 'percentual': {
      const n = numero(v)
      return n === null ? { texto: String(v), valor: null, tipo } : { texto: formatarPercentual(n, opcoes.casas ?? 1), valor: n, tipo }
    }
    case 'data':
      return { texto: formatarData(String(v), opcoes.semAno), valor: String(v).slice(0, 10), tipo }
    case 'dataHora':
      return { texto: formatarDataHora(String(v), opcoes.semAno), valor: String(v), tipo }
    default:
      return { texto: typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : String(v), valor: typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : String(v), tipo }
  }
}

function arred(n: number, casas: number) {
  const f = 10 ** casas
  return Math.round(n * f) / f
}

/** Soma em unidades inteiras: centavos para dinheiro, 10^casas para quantidade. */
function somaInteira(tipo: TipoColuna, linhas: readonly Linha[], chave: string, casas = 0): number {
  let s = 0
  for (const l of linhas) {
    if (tipo === 'dinheiro') s += centavos(l[chave]) ?? 0
    else s += Math.round((numero(l[chave]) ?? 0) * 10 ** (tipo === 'quantidade' ? casas : 0))
  }
  return s
}

function deInteiro(tipo: TipoColuna, s: number, casas = 0): number {
  return tipo === 'dinheiro' ? s / 100 : tipo === 'quantidade' ? s / 10 ** casas : s
}

function atende(l: Linha, c?: CondicaoLinha): boolean {
  if (!c) return true
  const v = l[c.chave]
  if (c.igual !== undefined && v !== c.igual) return false
  const n = numero(v)
  if (c.maiorQueZero && !(n !== null && n > 0)) return false
  if (c.menorQueZero && !(n !== null && n < 0)) return false
  return true
}

export function calcularResumo(calculo: CalculoResumo, tipo: TipoColuna, linhas: readonly Linha[], casas = 0): number {
  if (typeof calculo === 'function') return calculo(linhas)
  const filtradas = linhas.filter((l) => atende(l, calculo.onde))
  if (calculo.tipo === 'contagem') return filtradas.length
  return deInteiro(tipo, somaInteira(tipo, filtradas, calculo.chave, casas), casas)
}

interface Contexto {
  semAno: boolean
  /** Soma (inteira) de cada coluna da seção, para a participação. */
  somasSecao: Map<string, number>
  tipos: Map<string, TipoColuna>
}

/** Razão entre somas (inteiras) de duas colunas; null se o denominador é zero. */
function razao(col: ColunaDef, linhas: readonly Linha[], ctx: Contexto): number | null {
  const { numerador, denominador } = col.razaoDe!
  const den = somaInteira(tipoDe(ctx, denominador), linhas, denominador)
  return den === 0 ? null : somaInteira(tipoDe(ctx, numerador), linhas, numerador) / den
}

function celulaDaLinha(col: ColunaDef, l: Linha, ctx: Contexto): CelulaModelo {
  if (agregacaoDe(col) === 'razao') return celula('percentual', razao(col, [l], ctx), { casas: col.casas })
  if (agregacaoDe(col) === 'participacao') {
    const base = ctx.somasSecao.get(col.participacaoDe!) ?? 0
    const ref = col.participacaoDe!
    const parte = somaInteira(tipoDe(ctx, ref), [l], ref)
    return celula('percentual', base === 0 ? null : parte / base, { casas: col.casas })
  }
  return celula(col.tipo, l[col.chave], { casas: col.casas, semAno: col.semAno && ctx.semAno })
}

function tipoDe(ctx: Contexto, chave: string): TipoColuna {
  return ctx.tipos.get(chave) ?? 'dinheiro'
}

function linhaAgregada(tipo: 'subtotal' | 'total', secao: SecaoDef, linhas: readonly Linha[], ctx: Contexto, rotulo: string): LinhaModelo {
  let rotuloPosto = false
  const celulas = secao.colunas.map((col) => {
    const ag = agregacaoDe(col)
    if (ag === 'soma') {
      // coluna sem nenhum valor (ex.: dado que a consulta ainda não traz) fica vazia, e não "0"
      if (linhas.every((l) => numero(l[col.chave]) === null)) return vazia(col.tipo)
      const casas = col.casas ?? 0
      return celula(col.tipo, deInteiro(col.tipo, somaInteira(col.tipo, linhas, col.chave, casas), casas), { casas })
    }
    if (ag === 'contagem') return celula('inteiro', linhas.length)
    if (ag === 'razao') return celula('percentual', razao(col, linhas, ctx), { casas: col.casas })
    if (ag === 'participacao') {
      const ref = col.participacaoDe!
      const base = ctx.somasSecao.get(ref) ?? 0
      const parte = somaInteira(tipoDe(ctx, ref), linhas, ref)
      return celula('percentual', base === 0 ? null : parte / base, { casas: col.casas })
    }
    if (!rotuloPosto) {
      rotuloPosto = true
      return { texto: rotulo, valor: rotulo, tipo: 'texto' as TipoColuna }
    }
    return vazia(col.tipo)
  })
  return { tipo, celulas, rotulo }
}

function montarSecao(secao: SecaoDef, linhas: readonly Linha[], filtros: FiltrosRelatorio): SecaoModelo | null {
  const tipos = new Map(secao.colunas.map((c) => [c.chave, c.tipo] as const))
  const somasSecao = new Map<string, number>()
  for (const c of secao.colunas) {
    if (c.participacaoDe && !somasSecao.has(c.participacaoDe)) {
      const ref = c.participacaoDe
      somasSecao.set(ref, somaInteira(tipos.get(ref) ?? 'dinheiro', linhas, ref))
    }
  }
  const ctx: Contexto = { semAno: periodoNumAno(filtros), somasSecao, tipos }

  const saida: LinhaModelo[] = []
  if (linhas.length === 0 && secao.ocultarSeVazia) return null
  if (linhas.length === 0) {
    saida.push({ tipo: 'vazio', texto: secao.vazio ?? 'Nenhum registro no período' })
  } else if (secao.agrupar) {
    const g = secao.agrupar
    const grupos = new Map<string, Linha[]>()
    for (const l of linhas) {
      const k = l[g.chave] === null || l[g.chave] === undefined ? '' : String(l[g.chave])
      const lista = grupos.get(k)
      if (lista) lista.push(l)
      else grupos.set(k, [l])
    }
    for (const [k, doGrupo] of grupos) {
      const nome = k || 'Sem informação'
      saida.push({ tipo: 'grupo', texto: g.rotulo ? `${g.rotulo}: ${nome}` : nome })
      for (const l of doGrupo) saida.push({ tipo: 'dados', celulas: secao.colunas.map((c) => celulaDaLinha(c, l, ctx)) })
      if (g.subtotal !== false && temAgregacao(secao)) saida.push(linhaAgregada('subtotal', secao, doGrupo, ctx, `Subtotal ${nome}`))
    }
  } else {
    for (const l of linhas) saida.push({ tipo: 'dados', celulas: secao.colunas.map((c) => celulaDaLinha(c, l, ctx)) })
  }

  if (linhas.length > 0 && secao.total !== false && temAgregacao(secao)) {
    saida.push(linhaAgregada('total', secao, linhas, ctx, (secao.total && secao.total.rotulo) || 'Total'))
  }
  for (const r of secao.resumo ?? []) {
    saida.push({
      tipo: 'resumo',
      rotulo: r.rotulo,
      valores: r.valores.map((v) => celula(v.tipo, calcularResumo(v.calculo, v.tipo, linhas, v.casas ?? 0), { casas: v.casas })),
    })
  }

  return { id: secao.id, titulo: secao.titulo, colunas: secao.colunas, linhas: saida, celular: celularDe(secao) }
}

function temAgregacao(secao: SecaoDef) {
  return secao.colunas.some((c) => agregacaoDe(c) !== 'nenhum')
}

function celularDe(secao: SecaoDef): SecaoModelo['celular'] {
  const idx = (k: string) => secao.colunas.findIndex((c) => c.chave === k)
  if (secao.celular) {
    return {
      esquerda: secao.celular.esquerda.map(idx).filter((i) => i >= 0),
      direita: secao.celular.direita ? (idx(secao.celular.direita) >= 0 ? idx(secao.celular.direita) : null) : null,
      separador: secao.celular.separador ?? ' · ',
    }
  }
  let direita: number | null = null
  for (let i = secao.colunas.length - 1; i > 0; i--) {
    if (NUMERICOS.has(secao.colunas[i].tipo)) {
      direita = i
      break
    }
  }
  return { esquerda: [0], direita, separador: ' · ' }
}

export function montarModelo(
  definicao: DefinicaoRelatorio,
  dados: DadosRelatorio,
  filtros: FiltrosRelatorio,
  contexto: ContextoEmissao,
): ModeloRelatorio {
  return {
    definicao,
    filtros,
    contexto,
    secoes: definicao.secoes.map((s) => montarSecao(s, dados[s.id] ?? [], filtros)).filter((s): s is SecaoModelo => s !== null),
  }
}
