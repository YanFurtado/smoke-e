/*
  Filtros e ordem da listagem (E04 categoria e resultado da busca; a E05 usa os mesmos).
  Ficam na URL (?disponivel=1&promo=1&marca=OCB&marca=Raw&preco=10-30&ordem=menor-preco), então o link
  compartilhado abre igual e o voltar do navegador desfaz o último filtro.
  Faixas de preço do site de hoje (PRICES em smokehouse-ecommerce/src/app.js), sobre o preço no cartão,
  com o limite de cima aberto: "Até R$ 10" não inclui R$ 10,00.
*/
import type { ProdutoVitrine } from '../../_moldura/produtos'

export type Ordem = 'relevancia' | 'menor-preco' | 'maior-preco' | 'nome'

export const ORDENS: Array<{ chave: Ordem; rotulo: string }> = [
  { chave: 'relevancia', rotulo: 'Mais relevantes' },
  { chave: 'menor-preco', rotulo: 'Menor preço' },
  { chave: 'maior-preco', rotulo: 'Maior preço' },
  { chave: 'nome', rotulo: 'Nome (A a Z)' },
]

export const FAIXAS = [
  { chave: 'ate-10', rotulo: 'Até R$ 10', min: 0, max: 10 },
  { chave: '10-30', rotulo: 'R$ 10 a R$ 30', min: 10, max: 30 },
  { chave: '30-100', rotulo: 'R$ 30 a R$ 100', min: 30, max: 100 },
  { chave: 'acima-100', rotulo: 'Acima de R$ 100', min: 100, max: Infinity },
] as const

export type ChaveFaixa = (typeof FAIXAS)[number]['chave']

export interface Filtro {
  disponivel: boolean
  promo: boolean
  marcas: string[]
  preco: ChaveFaixa | null
  /** Tamanho e tipo de papel (sedas): só existem quando o catálogo traz esses campos (E05). */
  tamanhos: string[]
  papeis: string[]
  ordem: Ordem
}

export const FILTRO_VAZIO: Filtro = { disponivel: false, promo: false, marcas: [], preco: null, tamanhos: [], papeis: [], ordem: 'relevancia' }

/**
 * Lê o filtro da URL. `tamanho` e `papel` só valem com `comAtributos` (algum produto do catálogo traz esses campos):
 * sem eles, um link com `?tamanho=` esvaziaria a lista sem que haja filtro para tirar.
 */
export function lerFiltro(params: URLSearchParams, comAtributos = false): Filtro {
  const preco = params.get('preco')
  const ordem = params.get('ordem')
  return {
    disponivel: params.get('disponivel') === '1',
    promo: params.get('promo') === '1',
    marcas: [...new Set(params.getAll('marca').filter(Boolean))],
    preco: FAIXAS.some((f) => f.chave === preco) ? (preco as ChaveFaixa) : null,
    tamanhos: comAtributos ? [...new Set(params.getAll('tamanho').filter(Boolean))] : [],
    papeis: comAtributos ? [...new Set(params.getAll('papel').filter(Boolean))] : [],
    ordem: ORDENS.some((o) => o.chave === ordem) ? (ordem as Ordem) : 'relevancia',
  }
}

/** Novos parâmetros com o filtro, mantendo os outros (ex.: q da busca). */
export function gravarFiltro(params: URLSearchParams, f: Filtro): URLSearchParams {
  const novo = new URLSearchParams(params)
  for (const k of ['disponivel', 'promo', 'marca', 'preco', 'tamanho', 'papel', 'ordem']) novo.delete(k)
  if (f.disponivel) novo.set('disponivel', '1')
  if (f.promo) novo.set('promo', '1')
  for (const m of [...f.marcas].sort()) novo.append('marca', m)
  if (f.preco) novo.set('preco', f.preco)
  for (const t of [...f.tamanhos].sort()) novo.append('tamanho', t)
  for (const t of [...f.papeis].sort()) novo.append('papel', t)
  if (f.ordem !== 'relevancia') novo.set('ordem', f.ordem)
  return novo
}

export function contarFiltros(f: Filtro): number {
  return Number(f.disponivel) + Number(f.promo) + f.marcas.length + Number(!!f.preco) + f.tamanhos.length + f.papeis.length
}

type Faceta = 'disponivel' | 'promo' | 'marcas' | 'preco' | 'tamanhos' | 'papeis'

/** O produto passa nos filtros (menos o ignorado, para contar as opções daquela faceta). */
export function passa(p: ProdutoVitrine, f: Filtro, ignorar?: Faceta): boolean {
  if (ignorar !== 'disponivel' && f.disponivel && p.disponivel <= 0) return false
  if (ignorar !== 'promo' && f.promo && !p.promo3por2) return false
  if (ignorar !== 'marcas' && f.marcas.length && !f.marcas.includes(p.marca)) return false
  if (ignorar !== 'tamanhos' && f.tamanhos.length && !(p.tamanho && f.tamanhos.includes(p.tamanho))) return false
  if (ignorar !== 'papeis' && f.papeis.length && !(p.papel && f.papeis.includes(p.papel))) return false
  if (ignorar !== 'preco' && f.preco) {
    const faixa = FAIXAS.find((x) => x.chave === f.preco)!
    if (p.preco < faixa.min || p.preco >= faixa.max) return false
  }
  return true
}

const porNome = new Intl.Collator('pt-BR', { sensitivity: 'base' })

export function ordenar(lista: ProdutoVitrine[], ordem: Ordem): ProdutoVitrine[] {
  const copia = [...lista]
  if (ordem === 'menor-preco') copia.sort((a, b) => a.preco - b.preco || porNome.compare(a.nome, b.nome))
  else if (ordem === 'maior-preco') copia.sort((a, b) => b.preco - a.preco || porNome.compare(a.nome, b.nome))
  else if (ordem === 'nome') copia.sort((a, b) => porNome.compare(a.nome, b.nome))
  return copia
}

export function aplicar(lista: ProdutoVitrine[], f: Filtro): ProdutoVitrine[] {
  return ordenar(
    lista.filter((p) => passa(p, f)),
    f.ordem,
  )
}

export interface Facetas {
  disponivel: number
  promo: number
  marcas: Array<{ nome: string; n: number }>
  precos: Array<{ chave: ChaveFaixa; rotulo: string; n: number }>
  /** Vazios quando o catálogo não traz o campo (ou só há um valor, como no site de hoje: filtro de uma opção só não ajuda). */
  tamanhos: Array<{ nome: string; n: number }>
  papeis: Array<{ nome: string; n: number }>
}

function facetaDeTexto(lista: ProdutoVitrine[], f: Filtro, campo: 'tamanho' | 'papel', chave: 'tamanhos' | 'papeis') {
  const valores = [...new Set(lista.map((p) => p[campo]).filter((v): v is string => !!v))].sort(porNome.compare)
  const outros = lista.filter((p) => passa(p, f, chave))
  const itens = valores.map((nome) => ({ nome, n: outros.filter((p) => p[campo] === nome).length }))
  return itens.length > 1 || f[chave].length ? itens : []
}

/** Quantos produtos cada opção mostraria com os outros filtros como estão. */
export function facetas(lista: ProdutoVitrine[], f: Filtro): Facetas {
  const marcas = [...new Set(lista.map((p) => p.marca).filter(Boolean))].sort(porNome.compare)
  const semMarca = lista.filter((p) => passa(p, f, 'marcas'))
  const semPreco = lista.filter((p) => passa(p, f, 'preco'))
  return {
    disponivel: lista.filter((p) => passa(p, f, 'disponivel') && p.disponivel > 0).length,
    promo: lista.filter((p) => passa(p, f, 'promo') && p.promo3por2).length,
    marcas: marcas.map((nome) => ({ nome, n: semMarca.filter((p) => p.marca === nome).length })),
    precos: FAIXAS.map((x) => ({ chave: x.chave, rotulo: x.rotulo, n: semPreco.filter((p) => p.preco >= x.min && p.preco < x.max).length })),
    tamanhos: facetaDeTexto(lista, f, 'tamanho', 'tamanhos'),
    papeis: facetaDeTexto(lista, f, 'papel', 'papeis'),
  }
}

export interface ChipAtivo {
  chave: string
  rotulo: string
  /** O filtro sem esta escolha. */
  remover: (f: Filtro) => Filtro
}

/** Os filtros ligados, um chip para cada escolha (E05): o que aparece acima da grade, com o X para tirar. */
export function chipsAtivos(f: Filtro, codigoLoja: string): ChipAtivo[] {
  const chips: ChipAtivo[] = []
  if (f.disponivel) chips.push({ chave: 'disponivel', rotulo: `Disponível na ${codigoLoja}`, remover: (x) => ({ ...x, disponivel: false }) })
  if (f.promo) chips.push({ chave: 'promo', rotulo: 'Em promoção', remover: (x) => ({ ...x, promo: false }) })
  for (const m of f.marcas) chips.push({ chave: `marca:${m}`, rotulo: m, remover: (x) => ({ ...x, marcas: x.marcas.filter((y) => y !== m) }) })
  if (f.preco) {
    const faixa = FAIXAS.find((x) => x.chave === f.preco)!
    chips.push({ chave: 'preco', rotulo: faixa.rotulo, remover: (x) => ({ ...x, preco: null }) })
  }
  for (const t of f.tamanhos) chips.push({ chave: `tamanho:${t}`, rotulo: t, remover: (x) => ({ ...x, tamanhos: x.tamanhos.filter((y) => y !== t) }) })
  for (const t of f.papeis) chips.push({ chave: `papel:${t}`, rotulo: `Papel ${t}`, remover: (x) => ({ ...x, papeis: x.papeis.filter((y) => y !== t) }) })
  return chips
}
