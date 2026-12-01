/*
  O que a loja guarda no navegador. Tudo em try/catch: janela anônima, armazenamento cheio ou bloqueado
  não pode derrubar a vitrine (o site só perde a memória entre visitas).

  localStorage (fica entre visitas):
    smokehouse.loja.idade             confirmação de 18+  { confirmadaEm: ISO }
    smokehouse.loja.sigla             última loja escolhida  'pnz' | 'lem'
    smokehouse.loja.carrinho.<sigla>  itens do carrinho de cada loja
    smokehouse.loja.cookies           escolha do aviso de cookies  'todos' | 'essenciais'
    smokehouse.loja.buscas-recentes   as 5 últimas buscas digitadas e enviadas (E06)  string[]
  O colaborador do link é guardado pela E15 (loja.colaborador, ver vitrine/E15/atribuicao.ts).
*/

export const CHAVES = {
  idade: 'smokehouse.loja.idade',
  sigla: 'smokehouse.loja.sigla',
  carrinho: (sigla: string) => `smokehouse.loja.carrinho.${sigla}`,
  cookies: 'smokehouse.loja.cookies',
  buscasRecentes: 'smokehouse.loja.buscas-recentes',
} as const

type Onde = 'local' | 'sessao'

function armazem(onde: Onde): Storage | null {
  try {
    if (typeof window === 'undefined') return null
    return onde === 'local' ? window.localStorage : window.sessionStorage
  } catch {
    return null
  }
}

export function lerJson<T>(chave: string, onde: Onde = 'local'): T | null {
  try {
    const bruto = armazem(onde)?.getItem(chave)
    return bruto ? (JSON.parse(bruto) as T) : null
  } catch {
    return null
  }
}

export function gravarJson(chave: string, valor: unknown, onde: Onde = 'local'): void {
  try {
    armazem(onde)?.setItem(chave, JSON.stringify(valor))
  } catch {
    /* sem armazenamento: segue só na memória */
  }
}

export function apagar(chave: string, onde: Onde = 'local'): void {
  try {
    armazem(onde)?.removeItem(chave)
  } catch {
    /* idem */
  }
}
