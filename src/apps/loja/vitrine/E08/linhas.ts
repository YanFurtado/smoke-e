/*
  Linhas do carrinho com o que vale agora no banco: preço, etiqueta 3 por 2 e disponível na Frente de loja
  (lojaCatalogo com p_ids). O carrinho guarda só id, nome, preço e quantidade; quem confere é esta leitura.
*/
import { useMemo } from 'react'
import { useLojaAtual, type ItemCarrinho } from '../../_moldura/contexto'
import { useCatalogo, type ProdutoVitrine } from '../../_moldura/produtos'
import { calcularTotais, type Totais } from '../../_moldura/totais'

/** A partir de quanto o carrinho avisa "Últimas N unidades" (MIN_STOCK do site de hoje). */
export const POUCAS_UNIDADES = 5

export type SituacaoLinha = 'ok' | 'poucas' | 'acima' | 'esgotado' | 'fora'

export interface LinhaCarrinho {
  item: ItemCarrinho
  produto: ProdutoVitrine | null
  /** Preço que vale: o do banco; sem leitura, o guardado. */
  preco: number
  promo3por2: boolean
  disponivel: number
  situacao: SituacaoLinha
  total: number
}

export function situacaoDe(quantidade: number, produto: ProdutoVitrine | null | undefined): SituacaoLinha {
  if (!produto) return 'fora'
  if (produto.disponivel <= 0) return 'esgotado'
  if (quantidade > produto.disponivel) return 'acima'
  if (produto.disponivel <= POUCAS_UNIDADES) return 'poucas'
  return 'ok'
}

/** produtos null = ainda sem leitura; atualizando = leitura nova a caminho (item recém-posto ainda não veio). */
export function montarLinhas(itens: ItemCarrinho[], produtos: ProdutoVitrine[] | null, promoLigada: boolean, atualizando = false): LinhaCarrinho[] {
  return itens.map((item) => {
    const produto = produtos ? produtos.find((p) => p.id === item.produtoId) ?? null : null
    const preco = produto?.preco ?? item.preco
    return {
      item,
      produto,
      preco,
      promo3por2: promoLigada && !!produto?.promo3por2,
      disponivel: produto?.disponivel ?? 0,
      situacao: !produtos || (!produto && atualizando) ? 'ok' : situacaoDe(item.quantidade, produto),
      total: Math.round(preco * item.quantidade * 100) / 100,
    }
  })
}

/** Só as linhas que podem ir para o pedido entram na conta. */
export function totaisDoCarrinho(linhas: LinhaCarrinho[], regras: { promo3por2: boolean; descontoPixPct: number }): Totais {
  const validas = linhas.filter((l) => l.situacao === 'ok' || l.situacao === 'poucas')
  return calcularTotais(
    validas.map((l) => ({ produtoId: l.item.produtoId, preco: l.preco, quantidade: l.item.quantidade, promocao3por2: l.promo3por2 })),
    regras,
  )
}

/** Unidades com a etiqueta 3 por 2 e quantas faltam para a próxima de graça. */
export function promoDoCarrinho(linhas: LinhaCarrinho[]): { unidades: number; gratis: number; faltam: number } {
  const unidades = linhas.filter((l) => l.promo3por2 && (l.situacao === 'ok' || l.situacao === 'poucas')).reduce((s, l) => s + l.item.quantidade, 0)
  return { unidades, gratis: Math.floor(unidades / 3), faltam: unidades % 3 === 0 ? 0 : 3 - (unidades % 3) }
}

export function useLinhasCarrinho() {
  const { loja, carrinho } = useLojaAtual()
  const ids = useMemo(() => [...new Set(carrinho.itens.map((i) => i.produtoId))].sort(), [carrinho.itens])
  const catalogo = useCatalogo(loja, { p_ids: ids.length ? ids : ['00000000-0000-0000-0000-000000000000'], p_limite: 1000 })
  const lidos = catalogo.carregando && catalogo.produtos.length === 0 ? null : catalogo.produtos
  const linhas = montarLinhas(carrinho.itens, catalogo.erro ? null : lidos, loja.promo3por2, catalogo.carregando)
  const totais = totaisDoCarrinho(linhas, { promo3por2: loja.promo3por2, descontoPixPct: loja.descontoPixPct })
  const problemas = linhas.filter((l) => l.situacao === 'acima' || l.situacao === 'esgotado' || l.situacao === 'fora')
  return { linhas, totais, promo: promoDoCarrinho(linhas), problemas, carregando: catalogo.carregando && !lidos, erro: catalogo.erro, recarregar: catalogo.recarregar }
}
