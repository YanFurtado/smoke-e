// H12 · Importar XML de compra: regras da tela, sem banco. O banco (ler_xml_compra e importar_xml_compra) repete tudo
// em transação e é quem decide; aqui só se prepara a escolha de cada item e se explica o que falta.
import type { XmlCompraLido } from '@/lib/rpc/tipos-retorno'

export type ItemNota = XmlCompraLido['itens'][number]

/** O que o usuário decidiu para um item. Sem decisão, vale a ligação que o banco achou (se achou). */
export type Escolha =
  | { tipo: 'produto'; produto_id: string; nome: string }
  /** Cadastrado agora pela nota: nasce fora do site e com os dados fiscais pendentes (CSOSN, CFOP...) até o H08. */
  | { tipo: 'novo'; produto_id: string; nome: string }
  | { tipo: 'fora' }

export type StatusItem = 'ligado' | 'escolhido' | 'novo' | 'escolher' | 'fora' | 'bloqueia'

/**
 * Dados fiscais do item, se o banco os devolver na leitura (NCM, CEST e origem do XML). Hoje `ler_xml_compra` ainda
 * não devolve; quando devolver, o cadastro novo já vem preenchido.
 */
export function dadosFiscaisDaNota(item: ItemNota): { ncm: string; cest: string; origem: number | null } {
  const x = item as ItemNota & { ncm?: string | null; cest?: string | null; origem?: number | string | null }
  const origem = x.origem == null || x.origem === '' ? null : Number(x.origem)
  return { ncm: (x.ncm ?? '').replace(/\D/g, ''), cest: (x.cest ?? '').replace(/\D/g, ''), origem: origem != null && Number.isInteger(origem) && origem >= 0 && origem <= 8 ? origem : null }
}

/** Erros do NCM e do CEST como o banco confere (NCM 8 dígitos, CEST 7, tabaco 2402/2403 exige CEST). */
export function errosFiscais(ncm: string, cest: string): { ncm?: string; cest?: string } {
  const erros: { ncm?: string; cest?: string } = {}
  if (ncm && !/^\d{8}$/.test(ncm)) erros.ncm = 'NCM com 8 dígitos'
  if (cest && !/^\d{7}$/.test(cest)) erros.cest = 'CEST com 7 dígitos'
  if (!erros.ncm && !erros.cest && /^(2402|2403)/.test(ncm) && !cest) erros.cest = 'Cigarro, charuto e fumo (NCM 2402 e 2403) exigem CEST'
  return erros
}

export const ROTULO_STATUS: Record<StatusItem, string> = {
  ligado: 'Ligado',
  escolhido: 'Escolhido',
  novo: 'Cadastrado agora',
  escolher: 'Escolher',
  fora: 'Não entra',
  bloqueia: 'Bloqueia',
}

export function statusDoItem(item: ItemNota, escolha: Escolha | undefined): StatusItem {
  if (escolha?.tipo === 'fora') return 'fora'
  // quantidade fracionada não entra: bloqueia até o item ficar de fora
  if (item.fracionada) return 'bloqueia'
  if (escolha?.tipo === 'produto') return 'escolhido'
  if (escolha?.tipo === 'novo') return 'novo'
  return item.produto_id ? 'ligado' : 'escolher'
}

/** Como o banco ligou o item: pelo código de barras da nota ou pelo código que o fornecedor já usou antes. */
export const ligacaoDoItem = (item: ItemNota) => (item.gtin ? 'Código de barras' : 'Código do fornecedor')

/** Produtos cadastrados por esta nota que vão entrar (e por isso ficam com os dados fiscais pendentes). */
export function novosDaNota(itens: ItemNota[], escolhas: Record<number, Escolha>): { id: string; nome: string }[] {
  return itens.flatMap((i) => {
    const e = escolhas[i.n_item]
    return e?.tipo === 'novo' && statusDoItem(i, e) === 'novo' ? [{ id: e.produto_id, nome: e.nome }] : []
  })
}

export function produtoDoItem(item: ItemNota, escolha: Escolha | undefined): { id: string; nome: string } | null {
  if (escolha?.tipo === 'produto' || escolha?.tipo === 'novo') return { id: escolha.produto_id, nome: escolha.nome }
  if (escolha?.tipo === 'fora') return null
  return item.produto_id ? { id: item.produto_id, nome: item.produto ?? 'Produto' } : null
}

export interface Pendencias {
  entram: number
  fora: number
  semDecisao: ItemNota[]
  fracionados: ItemNota[]
}

export function pendencias(itens: ItemNota[], escolhas: Record<number, Escolha>): Pendencias {
  const p: Pendencias = { entram: 0, fora: 0, semDecisao: [], fracionados: [] }
  for (const i of itens) {
    const s = statusDoItem(i, escolhas[i.n_item])
    if (s === 'bloqueia') p.fracionados.push(i)
    else if (s === 'escolher') p.semDecisao.push(i)
    else if (s === 'fora') p.fora++
    else p.entram++
  }
  return p
}

/** O que impede o botão Dar entrada (null = pode). Texto curto para ficar embaixo do botão. */
export function motivoDeNaoEntrar(nota: XmlCompraLido, escolhas: Record<number, Escolha>, vencimento: string): string | null {
  if (nota.ja_importada) return 'Esta nota já foi importada'
  const p = pendencias(nota.itens, escolhas)
  if (p.fracionados.length > 0) return `Quantidade fracionada no item ${p.fracionados.map((i) => numeroDoItem(i.n_item)).join(', ')}: deixe de fora`
  if (p.semDecisao.length > 0) return `Decida o item ${p.semDecisao.map((i) => numeroDoItem(i.n_item)).join(', ')}: escolher, cadastrar ou não dar entrada`
  if (p.entram === 0) return 'Nenhum item vai dar entrada'
  const v = erroVencimento(vencimento, nota.data_emissao)
  if (v) return v
  return null
}

export const numeroDoItem = (n: number) => String(n).padStart(2, '0')

/** `p_itens` da RPC: cada item da nota com o produto escolhido; item de fora vai com produto_id nulo. */
export function montarItens(itens: ItemNota[], escolhas: Record<number, Escolha>): { n_item: number; produto_id: string | null }[] {
  return itens.map((i) => ({ n_item: i.n_item, produto_id: produtoDoItem(i, escolhas[i.n_item])?.id ?? null }))
}

// ── datas ──────────────────────────────────────────────────────────────────────

const DATA = /^\d{4}-\d{2}-\d{2}$/

export function somarDias(data: string, dias: number): string {
  const [a, m, d] = data.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10)
}

export function diasEntre(de: string, ate: string): number {
  const t = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10))
  return Math.round((t(ate) - t(de)) / 86_400_000)
}

/** Vencimento padrão: 30 dias depois da emissão. */
export const vencimentoPadrao = (emissao: string | null, hoje: string) => somarDias(emissao && DATA.test(emissao) ? emissao : hoje, 30)

function dataValida(s: string): boolean {
  if (!DATA.test(s)) return false
  const [a, m, d] = s.split('-').map(Number)
  const x = new Date(Date.UTC(a, m - 1, d))
  return x.getUTCFullYear() === a && x.getUTCMonth() === m - 1 && x.getUTCDate() === d
}

export function erroVencimento(vencimento: string, emissao: string | null): string | null {
  if (!dataValida(vencimento)) return 'Informe o vencimento'
  if (emissao && vencimento < emissao) return 'O vencimento não pode ser antes da emissão da nota'
  return null
}

/** Só números → dd/mm/aaaa enquanto digita (8 dígitos no máximo). */
export function mascaraData(texto: string): string {
  const d = texto.replace(/\D/g, '').slice(0, 8)
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/')
}

/** dd/mm/aaaa → 'AAAA-MM-DD'; texto incompleto ou data que não existe vira ''. */
export function isoDeBr(texto: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto.trim())
  if (!m) return ''
  const iso = `${m[3]}-${m[2]}-${m[1]}`
  return dataValida(iso) ? iso : ''
}

export const dataBr = (d: string | null) => (d && DATA.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '')

// ── textos da nota ─────────────────────────────────────────────────────────────

/** 23456789000110 → 23.456.789/0001-10. */
export function formatarCnpj(c: string | null): string {
  const d = (c ?? '').replace(/\D/g, '')
  return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : (c ?? '')
}

/** 1245 → 001.245 (como vem impresso na nota). */
export function formatarNumeroNota(n: string): string {
  const d = n.replace(/\D/g, '')
  if (!d) return n
  const p = d.padStart(6, '0')
  return `${p.slice(0, -3)}.${p.slice(-3)}`
}

/** "SEDA ZOMO SLIM KS PRETA" → "Seda zomo slim ks preta" (nome sugerido para o cadastro). */
export function nomeSugerido(descricao: string): string {
  const t = descricao.trim().replace(/\s+/g, ' ').toLowerCase()
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** Unidade da nota → unidade do cadastro (UN, CX, PCT, KIT, PAR). Desconhecida vira UN. */
export function unidadeDoCadastro(u: string): 'UN' | 'CX' | 'PCT' | 'KIT' | 'PAR' {
  const x = u.trim().toUpperCase()
  if (x === 'CX' || x === 'CAIXA') return 'CX'
  if (x === 'PCT' || x === 'PC' || x === 'PACOTE') return 'PCT'
  if (x === 'KIT') return 'KIT'
  if (x === 'PAR') return 'PAR'
  return 'UN'
}

export const quantidadeTexto = (q: number) => (Number.isInteger(q) ? q.toLocaleString('pt-BR') : q.toLocaleString('pt-BR', { maximumFractionDigits: 3 }))
