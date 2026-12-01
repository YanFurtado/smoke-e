// Contas do F10 (Alterar valor do item), em centavos. Só para mostrar o efeito e avisar cedo: quem decide é
// alterar_preco_item (o desconto é sempre contra o preço de TABELA do item, e o limite é o do produto, se tiver,
// senão o da loja). Mesmas contas do banco: pct = round(max(tabela − novo, 0) / tabela × 100, 2).
export const LIMITE_PADRAO = 5

const centavos = (n: number) => Math.round(Number(n) * 100)
const reaisDe = (c: number) => c / 100

export interface EfeitoDoPreco {
  /** Desconto por unidade contra a tabela (0 se o novo preço é igual ou maior). */
  descontoUnidade: number
  /** Em %, duas casas, como o banco. */
  pct: number
  /** Desconto no item todo (quantidade × desconto por unidade). */
  descontoItem: number
  /** Total da venda depois da troca (sobe se o preço sobe). */
  totalDepois: number
  /** Passa do máximo sem senha: o banco vai pedir o supervisor. */
  pedeSenha: boolean
}

export function efeitoDoPreco(i: { quantidade: number; precoTabela: number; precoAtual: number }, novo: number, totalAntes: number, limite: number): EfeitoDoPreco {
  const tabela = centavos(i.precoTabela)
  const descontoUn = Math.max(tabela - centavos(novo), 0)
  const pct = tabela > 0 ? Math.round((descontoUn / tabela) * 10000) / 100 : 0
  return {
    descontoUnidade: reaisDe(descontoUn),
    pct,
    descontoItem: reaisDe(descontoUn * i.quantidade),
    totalDepois: reaisDe(centavos(totalAntes) + (centavos(novo) - centavos(i.precoAtual)) * i.quantidade),
    pedeSenha: pct > limite,
  }
}

/** O limite que vale para o item: o do produto quando cadastrado (> 0), senão o da loja (padrão 5%). */
export function limiteDoItem(limiteProduto: number | null | undefined, limiteLoja: number | null | undefined): number {
  const p = Number(limiteProduto ?? 0)
  if (p > 0) return p
  const l = Number(limiteLoja)
  return Number.isFinite(l) && limiteLoja != null ? l : LIMITE_PADRAO
}

/** 8.33 → "8,3%"; 5 → "5%". */
export function textoPct(pct: number): string {
  return `${pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
}

/** "Item 004" no número do item digitado; null se não for um número inteiro positivo. */
export function lerNumeroDoItem(texto: string): number | null {
  const s = texto.trim()
  if (!/^\d+$/.test(s)) return null
  const n = Number(s)
  return n > 0 ? n : null
}
