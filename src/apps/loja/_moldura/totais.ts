// Contas do carrinho e do checkout: um lugar só para E08 a E12 (a E09 tinha a cópia marcada "promover").
/*
  Contas do resumo do pedido (E08 a E12), iguais às de loja_criar_pedido (0900_loja.sql), que é quem vale:
  - 3 por 2 (se ligado na loja): a cada 3 unidades de produtos marcados, a de menor valor sai de graça;
  - Pix: desconto da loja (5%) sobre subtotal menos a promoção, em centavos inteiros e meio para cima
    (round(..., 2) do Postgres): 20,30 a 5% dá R$ 1,02, não R$ 1,01;
  - taxa de entrega soma no fim; cartão até 3x sem juros a partir de R$ 60 (parcela mínima de R$ 30).
*/

export interface ItemConta {
  produtoId: string
  preco: number
  quantidade: number
  /** Produto com a etiqueta "3 por 2" (promocao_3por2 do loja_catalogo). */
  promocao3por2?: boolean
}

export interface RegrasLoja {
  promo3por2: boolean
  descontoPixPct: number
}

export interface Totais {
  subtotal: number
  promocao: number
  descontoPix: number
  taxaEntrega: number
  total: number
  /** Total pagando no Pix (para mostrar antes de escolher a forma). */
  totalPix: number
  quantidade: number
}

/** Reais (com no máximo 2 casas) → centavos inteiros. */
export const emCentavos = (reais: number) => Math.round(reais * 100)
const emReais = (centavos: number) => centavos / 100

/**
 * Desconto Pix em centavos, como `round(base * pct / 100, 2)` do Postgres (numeric): meio para cima.
 * Tudo em inteiros (pct em centésimos, como numeric(5,2)): nenhuma conta passa por ponto flutuante.
 */
export function descontoPixEmCentavos(baseEmCentavos: number, pct: number): number {
  const pctCentesimos = Math.round((pct || 0) * 100)
  return Math.floor((baseEmCentavos * pctCentesimos + 5000) / 10000)
}

/** As contas são feitas em centavos inteiros e só no fim voltam para reais (centavos / 100). */
export function calcularTotais(itens: ItemConta[], regras: RegrasLoja, opcoes: { pix?: boolean; taxaEntrega?: number } = {}): Totais {
  const { pix = false, taxaEntrega = 0 } = opcoes
  const subtotal = itens.reduce((s, i) => s + emCentavos(i.preco) * i.quantidade, 0)
  let promocao = 0
  if (regras.promo3por2) {
    const unidades = itens.filter((i) => i.promocao3por2).flatMap((i) => Array<number>(i.quantidade).fill(emCentavos(i.preco)))
    unidades.sort((a, b) => a - b)
    promocao = unidades.slice(0, Math.floor(unidades.length / 3)).reduce((s, p) => s + p, 0)
  }
  const taxa = emCentavos(taxaEntrega)
  const pixValor = descontoPixEmCentavos(subtotal - promocao, regras.descontoPixPct)
  const descontoPix = pix ? pixValor : 0
  return {
    subtotal: emReais(subtotal),
    promocao: emReais(promocao),
    descontoPix: emReais(descontoPix),
    taxaEntrega: emReais(taxa),
    total: emReais(subtotal - promocao - descontoPix + taxa),
    totalPix: emReais(subtotal - promocao - pixValor + taxa),
    quantidade: itens.reduce((s, i) => s + i.quantidade, 0),
  }
}

/** Parcelas sem juros no crédito: até 3x a partir de R$ 60, parcela mínima de R$ 30. */
export const parcelasMaximas = (valor: number) => {
  const centavos = emCentavos(valor)
  return centavos >= 6000 ? Math.min(3, Math.floor(centavos / 3000)) : 1
}
