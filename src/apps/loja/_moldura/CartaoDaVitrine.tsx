/*
  Cartão de produto ligado ao carrinho da moldura (E03, E04, busca): CartaoProduto de src/ui/loja com
  "Adicionar ao carrinho", limite do disponível na Frente e o aviso "Adicionado ao carrinho".
*/
import { Selo, CartaoProduto } from '@/ui/loja'
import { useLojaAtual } from './contexto'
import type { ProdutoVitrine } from './produtos'

export function CartaoDaVitrine({ produto, className }: { produto: ProdutoVitrine; className?: string }) {
  const { carrinho, avisar, loja } = useLojaAtual()
  const noCarrinho = carrinho.itens.find((i) => i.produtoId === produto.id)?.quantidade ?? 0
  const esgotado = produto.disponivel <= 0

  const adicionar = () => {
    if (noCarrinho >= produto.disponivel) {
      avisar(`Só temos ${produto.disponivel} em estoque na loja ${loja.codigo}`)
      return
    }
    carrinho.adicionar({ produtoId: produto.id, nome: produto.nome, preco: produto.preco })
    avisar(`${produto.nome} no carrinho`)
  }

  return (
    <CartaoProduto
      nome={produto.nome}
      marca={produto.marca || undefined}
      precoPix={produto.precoPix}
      precoCartao={produto.preco}
      parcelas={produto.parcelas}
      imagem={produto.imagem}
      selo={produto.promo3por2 && loja.promo3por2 ? <Selo>3 por 2</Selo> : undefined}
      esgotado={esgotado}
      adicionado={noCarrinho > 0}
      aoAdicionar={adicionar}
      className={className}
    />
  )
}
