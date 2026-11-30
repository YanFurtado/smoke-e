// O que o operador digitou na busca da venda (especificação, "Quantidade e cancelamento de item"):
//   "7891234567895" ou "6264"   código de barras ou cadastro (6264 = 006264)
//   "2*6264" ou "2*" + leitor   quantidade inteira antes do *
//   "0,5*…" ou "0*…"            recusado: só quantidade inteira maior que zero
//   "-2"                        cancelar o item 2 do cupom (único jeito de cancelar item)
//   "essencia"                  busca por nome (janela da D03)

export type Entrada =
  | { tipo: 'vazia' }
  | { tipo: 'cancelar'; item: number }
  | { tipo: 'codigo'; quantidade: number; codigo: string }
  | { tipo: 'nome'; quantidade: number; texto: string }
  | { tipo: 'so_quantidade'; quantidade: number }
  | { tipo: 'erro'; mensagem: string }

export const QUANTIDADE_INVALIDA = 'Só quantidade inteira maior que zero'

export function interpretarEntrada(bruto: string): Entrada {
  const texto = bruto.trim()
  if (!texto) return { tipo: 'vazia' }

  const cancelar = /^-\s*(\d+)$/.exec(texto)
  if (cancelar) {
    const item = Number(cancelar[1])
    return item >= 1 ? { tipo: 'cancelar', item } : { tipo: 'erro', mensagem: 'Item 0 não existe no cupom' }
  }

  let quantidade = 1
  let resto = texto
  const estrela = texto.indexOf('*')
  if (estrela >= 0) {
    const q = texto.slice(0, estrela).trim()
    if (!/^\d+$/.test(q) || Number(q) <= 0) return { tipo: 'erro', mensagem: QUANTIDADE_INVALIDA }
    quantidade = Number(q)
    resto = texto.slice(estrela + 1).trim()
    if (resto.includes('*')) return { tipo: 'erro', mensagem: QUANTIDADE_INVALIDA }
    if (!resto) return { tipo: 'so_quantidade', quantidade }
  }

  if (/^\d+$/.test(resto)) return { tipo: 'codigo', quantidade, codigo: resto }
  return { tipo: 'nome', quantidade, texto: resto }
}

/** Escolhe o produto que bate exatamente com o código (código de barras ou cadastro). */
export function produtoExato<T extends { exato: boolean }>(lista: T[]): T | null {
  const exatos = lista.filter((p) => p.exato)
  return exatos.length === 1 ? exatos[0] : null
}
