/*
  Regras da busca da vitrine (E06 sugestões e E04 resultado da busca), as mesmas do site de hoje
  (BUSCA em smokehouse-ecommerce/src/app.js): texto sem acento nem pontuação, sinônimos (papel = seda,
  acendedor = isqueiro...), tolerância a erro de digitação (até 1 letra errada em palavras de 4 a 6 letras,
  até 2 em palavras de 7 ou mais) e esgotado no fim da fila.
  Roda no navegador sobre o catálogo da loja (lojaCatalogo, Frente, P6): sem consulta a cada tecla.
*/
import type { ProdutoVitrine } from '../../_moldura/produtos'

/** Buscas mais comuns (POPULAR do site de hoje). */
export const BUSCAS_POPULARES = ['Raw', 'OCB', 'Zomo', 'Isqueiro', 'Tattoo Supply', 'Piteira de vidro', 'Caixa de seda', 'Kit presente']

/** Sem acento, minúsculo, só letras e números separados por um espaço. */
export const normalizar = (s: string): string =>
  String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** Palavra da busca → palavras que valem o mesmo (SYN do site de hoje). */
const SINONIMOS: Array<[string, string[]]> = [
  ['isqueiro', ['acendedor', 'macarico', 'zippo', 'clipper', 'isqueiros']],
  ['seda', ['papel', 'sedas', 'papelito', 'livreto']],
  ['tattoo', ['tatuagem', 'tatuador', 'tatoo', 'tatto', 'cartucho', 'pele']],
  ['presente', ['kit', 'presentes', 'gift']],
  ['piteira', ['filtro', 'tip', 'piteiras']],
  ['vinho', ['vinhos', 'tinto', 'branco']],
  ['atacado', ['caixa', 'revenda', 'caixas']],
  ['dichavador', ['triturador', 'moedor']],
  ['bandeja', ['bandejas']],
  ['incenso', ['incensos']],
]
const SINONIMOS_DE = new Map<string, string[]>(SINONIMOS)
/** Qualquer palavra do grupo → a palavra-chave dele. */
const CHAVE_DO_GRUPO = new Map<string, string>()
for (const [chave, outras] of SINONIMOS) {
  CHAVE_DO_GRUPO.set(chave, chave)
  for (const o of outras) CHAVE_DO_GRUPO.set(o, chave)
}

/** Distância de edição (inserir, tirar ou trocar uma letra); 9 quando o tamanho já difere demais. */
export function distancia(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 9
  let anterior = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const atual = [i]
    for (let j = 1; j <= b.length; j++) {
      atual[j] = Math.min(anterior[j] + 1, atual[j - 1] + 1, anterior[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    anterior = atual
  }
  return anterior[b.length]
}

/** Quantas letras erradas a palavra aceita. */
const tolerancia = (palavra: string) => (palavra.length >= 7 ? 2 : palavra.length >= 4 ? 1 : 0)

interface Entrada {
  produto: ProdutoVitrine
  /** Nome, marca e categoria normalizados, mais as palavras do mesmo grupo de sinônimos. */
  texto: string
  palavras: string[]
}

export interface Indice {
  entradas: Entrada[]
  /** Palavras do catálogo (para sugerir a grafia certa). */
  vocabulario: string[]
}

/** Prepara o catálogo para buscar (faça uma vez por catálogo, ex.: useMemo). */
export function indexar(produtos: ProdutoVitrine[]): Indice {
  const vocabulario = new Set<string>()
  const entradas = produtos.map((produto) => {
    const base = normalizar([produto.nome, produto.marca, produto.categoria ?? ''].join(' '))
    const extras = new Set<string>()
    for (const palavra of base.split(' ')) {
      if (palavra.length >= 3) vocabulario.add(palavra)
      const chave = CHAVE_DO_GRUPO.get(palavra)
      if (!chave) continue
      extras.add(chave)
      for (const s of SINONIMOS_DE.get(chave) ?? []) extras.add(s)
    }
    const texto = `${base} ${[...extras].join(' ')}`.trim()
    return { produto, texto, palavras: [...new Set(texto.split(' '))] }
  })
  for (const [chave] of SINONIMOS) vocabulario.add(chave)
  return { entradas, vocabulario: [...vocabulario] }
}

export interface ResultadoBusca {
  /** Do mais para o menos parecido; esgotados depois dos iguais. */
  produtos: ProdutoVitrine[]
  /** Quando a busca só achou com erro de digitação: a grafia certa ("seda" para "sdea"). */
  corrigido: string | null
}

export function buscar(indice: Indice, consulta: string): ResultadoBusca {
  const tokens = normalizar(consulta).split(' ').filter(Boolean)
  if (!tokens.length) return { produtos: [], corrigido: null }
  let usouCorrecao = false
  const pontuados: Array<{ produto: ProdutoVitrine; nota: number }> = []
  for (const { produto, texto, palavras } of indice.entradas) {
    let nota = 0
    let descartado = false
    for (const t of tokens) {
      if (texto.includes(t)) {
        nota += palavras.some((w) => w.startsWith(t)) ? 4 : 2
        continue
      }
      const chave = CHAVE_DO_GRUPO.get(t)
      if (chave && texto.includes(chave)) {
        nota += 3
        continue
      }
      const k = tolerancia(t)
      let melhor: number | null = null
      if (k) {
        for (const w of palavras) {
          if (w.length < 3) continue
          const d = distancia(t, w.slice(0, Math.max(t.length, Math.min(w.length, t.length + 1))))
          if (d <= k && (melhor === null || d < melhor)) melhor = d
        }
      }
      if (melhor === null) {
        descartado = true
        break
      }
      nota += 1.5 - melhor * 0.4
      usouCorrecao = true
    }
    if (descartado) continue
    if (produto.destaque) nota += 0.3
    if (produto.disponivel <= 0) nota -= 0.5
    pontuados.push({ produto, nota })
  }
  // Array.prototype.sort é estável: empate fica na ordem do catálogo
  const produtos = pontuados.sort((a, b) => b.nota - a.nota).map((x) => x.produto)

  let corrigido: string | null = null
  if (usouCorrecao) {
    const certas = tokens.map((t) => {
      if (indice.vocabulario.includes(t) || indice.vocabulario.some((w) => w.startsWith(t))) return t
      let melhor = t
      let melhorDistancia = 9
      for (const w of indice.vocabulario) {
        const d = distancia(t, w)
        if (d < melhorDistancia && d <= tolerancia(t)) {
          melhorDistancia = d
          melhor = w
        }
      }
      return melhor
    })
    const texto = certas.join(' ')
    corrigido = texto !== tokens.join(' ') ? texto : null
  }
  return { produtos, corrigido }
}

/** Atalho: indexa e busca (use `indexar` + `buscar` quando buscar várias vezes no mesmo catálogo). */
export const buscarProdutos = (produtos: ProdutoVitrine[], consulta: string): ResultadoBusca => buscar(indexar(produtos), consulta)

export interface Trecho {
  texto: string
  /** true = parte que casa com o que foi digitado (vai em destaque). */
  destaque: boolean
}

/** Parte o texto no que casa com as palavras buscadas (sem acento, sem diferença de maiúscula). */
export function destacar(texto: string, consulta: string): Trecho[] {
  const tokens = normalizar(consulta).split(' ').filter((t) => t.length > 1)
  if (!tokens.length || !texto) return [{ texto, destaque: false }]
  // uma letra simples por letra do texto, para os índices baterem com o texto original
  let simples = ''
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    const s = c.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    simples += s.length === c.length ? s : c.toLowerCase().length === c.length ? c.toLowerCase() : c
  }
  const marcado = new Array<boolean>(texto.length).fill(false)
  for (const t of tokens) {
    let i = simples.indexOf(t)
    while (i > -1) {
      for (let k = i; k < i + t.length; k++) marcado[k] = true
      i = simples.indexOf(t, i + 1)
    }
  }
  const trechos: Trecho[] = []
  for (let i = 0; i < texto.length; i++) {
    const ultimo = trechos[trechos.length - 1]
    if (ultimo && ultimo.destaque === marcado[i]) ultimo.texto += texto[i]
    else trechos.push({ texto: texto[i], destaque: marcado[i] })
  }
  return trechos
}

/**
 * Categorias com 2 ou mais dos produtos achados (uma categoria com 1 só já aparece na lista de produtos),
 * da que tem mais para a que tem menos, no máximo `limite`. A quantidade é a dos produtos achados nela.
 */
export function categoriasDosResultados(
  produtos: ProdutoVitrine[],
  categorias: Array<{ id: string; nome: string; slug: string }>,
  limite = 4,
): Array<{ id: string; nome: string; slug: string; quantidade: number }> {
  const contagem = new Map<string, number>()
  for (const p of produtos) if (p.categoriaId) contagem.set(p.categoriaId, (contagem.get(p.categoriaId) ?? 0) + 1)
  return categorias
    .map((c, ordem) => ({ ...c, quantidade: contagem.get(c.id) ?? 0, ordem }))
    .filter((c) => c.quantidade >= 2)
    .sort((a, b) => b.quantidade - a.quantidade || a.ordem - b.ordem)
    .slice(0, limite)
    .map(({ ordem: _ordem, ...c }) => c)
}

/** Texto curto para o bloco de cor da marca (sem foto): "Lion Rolling Circus" vira "Lion". */
export function rotuloDaMarca(marca: string): string {
  const limpa = marca.replace(/^linha\s+/i, '').trim()
  if (limpa.length <= 10) return limpa
  return limpa.split(/\s+/)[0]
}
