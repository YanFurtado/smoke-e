// Contas do carrinho e do checkout: um lugar só para E08 a E12 (a E09 tinha a cópia marcada "promover").
/*
  Contas do resumo do pedido (E08 a E12), iguais às de loja_criar_pedido (0900_loja.sql), que é quem vale:
  - 3 por 2 (se ligado na loja): a cada 3 unidades de produtos marcados, a de menor valor sai de graça;
  - Pix: desconto da loja (5%) sobre subtotal menos a promoção, arredondado em centavos;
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

const centavos = (v: number) => Math.round(v * 100) / 100

export function calcularTotais(itens: ItemConta[], regras: RegrasLoja, opcoes: { pix?: boolean; taxaEntrega?: number } = {}): Totais {
  const { pix = false, taxaEntrega = 0 } = opcoes
  const subtotal = centavos(itens.reduce((s, i) => s + i.preco * i.quantidade, 0))
  let promocao = 0
  if (regras.promo3por2) {
    const unidades = itens.filter((i) => i.promocao3por2).flatMap((i) => Array<number>(i.quantidade).fill(i.preco))
    unidades.sort((a, b) => a - b)
    promocao = centavos(unidades.slice(0, Math.floor(unidades.length / 3)).reduce((s, p) => s + p, 0))
  }
  const pixValor = centavos(((subtotal - promocao) * regras.descontoPixPct) / 100)
  const descontoPix = pix ? pixValor : 0
  return {
    subtotal,
    promocao,
    descontoPix,
    taxaEntrega,
    total: centavos(subtotal - promocao - descontoPix + taxaEntrega),
    totalPix: centavos(subtotal - promocao - pixValor + taxaEntrega),
    quantidade: itens.reduce((s, i) => s + i.quantidade, 0),
  }
}

/** Parcelas sem juros no crédito: até 3x a partir de R$ 60, parcela mínima de R$ 30. */
export const parcelasMaximas = (valor: number) => (valor >= 60 ? Math.min(3, Math.floor(valor / 30)) : 1)
