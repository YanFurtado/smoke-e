/*
  URLs da loja. A sigla da loja vai na URL (/loja/pnz/...), assim um link compartilhado abre na loja certa.
  Use estas funções em vez de montar a string na tela: se um caminho mudar, muda aqui.
  Os caminhos de cada tela (rota.tsx) estão no README desta pasta.
*/
import { ehSigla, type Sigla } from './dados'

export { slugDe } from './slug'

export const caminhoLoja = {
  /** E02. Com trocar = true mostra a escolha mesmo com uma loja salva. */
  escolher: (trocar = false) => (trocar ? '/loja?trocar=1' : '/loja'),
  /** E01 em rota própria (a moldura também mostra a E01 no lugar de qualquer tela enquanto não houver 18+). */
  idade: '/loja/idade',
  inicio: (s: Sigla) => `/loja/${s}`,
  categoria: (s: Sigla, slug: string) => `/loja/${s}/categoria/${slug}`,
  ofertas: (s: Sigla) => `/loja/${s}/categoria/ofertas`,
  busca: (s: Sigla, texto: string) => `/loja/${s}/busca?q=${encodeURIComponent(texto.trim())}`,
  /** E08 como página (o painel abre com abrirPainel('carrinho')) */
  carrinho: (s: Sigla) => `/loja/${s}/carrinho`,
  /** E09 Seus dados (primeira etapa do checkout) */
  checkout: (s: Sigla) => `/loja/${s}/checkout`,
  /** E10 Entrega ou retirada */
  checkoutEntrega: (s: Sigla) => `/loja/${s}/checkout/entrega`,
  /** E11 Pagamento */
  checkoutPagamento: (s: Sigla) => `/loja/${s}/checkout/pagamento`,
  /** E12 Pedido enviado */
  pedido: (s: Sigla, codigo: string) => `/loja/${s}/pedido/${encodeURIComponent(codigo)}`,
  /** E13: entrega, trocas, pagamento, promocoes, privacidade, termos, sobre */
  ajuda: (s: Sigla, slug: string) => `/loja/${s}/ajuda/${slug}`,
  /** E14 */
  guias: (s: Sigla) => `/loja/${s}/guias`,
  /** E15: link de venda do colaborador (confere no banco, grava a atribuição e abre a vitrine). */
  linkColaborador: (s: Sigla, slug: string) => `/loja/${s}/v/${encodeURIComponent(slug)}`,
  /** C01 em diante */
  colaborador: '/loja/colaborador',
  /** O01 em diante */
  donos: '/loja/donos',
} as const

/** Sigla do primeiro pedaço depois de /loja ('/loja/pnz/categoria/sedas' → 'pnz'). Só pnz e lem. */
export function siglaDoCaminho(pathname: string): Sigla | null {
  const m = /^\/loja\/([^/?#]+)/.exec(pathname)
  const s = m?.[1]?.toLowerCase()
  return ehSigla(s) ? s : null
}

/** Identificador do colaborador no link: minúsculas, sem acento (mesmo formato que a E15 aceita). */
export function normalizarSlug(bruto: string | null | undefined): string | null {
  if (!bruto) return null
  const s = bruto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
  return /^[a-z0-9._-]{2,40}$/.test(s) ? s : null
}

export type HashAntigo = { tipo: 'loja'; sigla: Sigla; colaborador: string | null } | { tipo: 'area'; para: string }

/**
 * Links do protótipo (index.html#...): #pnz, #lem, #pnz-vendedor-carla, #colaborador, #donos.
 * Devolve para onde ir no app novo, ou null se o hash não é um desses.
 */
export function lerHashAntigo(hash: string): HashAntigo | null {
  const h = hash.replace(/^#/, '').toLowerCase()
  if (h === 'colaborador') return { tipo: 'area', para: caminhoLoja.colaborador }
  if (h === 'donos') return { tipo: 'area', para: caminhoLoja.donos }
  const m = /^(pnz|lem)(?:-vendedor-([a-z0-9._-]+))?$/.exec(h)
  if (!m || !ehSigla(m[1])) return null
  return { tipo: 'loja', sigla: m[1], colaborador: normalizarSlug(m[2]) }
}

/** Para onde vai um link antigo do protótipo. */
export function destinoDoHashAntigo(antigo: HashAntigo): string {
  if (antigo.tipo === 'area') return antigo.para
  return antigo.colaborador ? caminhoLoja.linkColaborador(antigo.sigla, antigo.colaborador) : caminhoLoja.inicio(antigo.sigla)
}
