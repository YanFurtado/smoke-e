// D05 · Produto sem estoque na frente. A D04 abre quando lancar_item recusa com sem_estoque_frente:
//
//   <ProdutoSemEstoque produto={linhaDeBuscarProdutos} mensagem={erro.message} aoVoltar={() => voltarParaABusca()} />
//
// Mostra o aviso do banco (fundo de loja: "peça a reposição", ou "Em falta na frente e no fundo"), frente, fundo e
// mínimo, e o alerta de estoque baixo. O produto não entrou na venda. Esc volta à busca com o texto selecionado.
export { ProdutoSemEstoque, dividirMensagem, type ProdutoParaAviso, type ProdutoSemEstoqueProps } from './ProdutoSemEstoque'
