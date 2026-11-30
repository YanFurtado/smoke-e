// D03 · Busca de produto (pdv-venda). A tela de venda (D04, N01) abre a janela:
//
//   import { BuscaProduto, type ProdutoBusca } from '@/apps/caixa/venda/D03'
//   <BuscaProduto aberta={busca !== null} termoInicial={busca ?? ''}
//     aoEscolher={(produto, quantidade) => lancar(produto.id, quantidade)}   // lancar_item é da venda
//     aoFechar={() => setBusca(null)} />
//
// Opcionais: selecionarTexto (volta do aviso D05: texto selecionado), aoCancelarItem(n) para "-n" + Enter
// digitado com a busca aberta, aoMenu (botão ☰) e buscar (troca a RPC, para testes).
export { BuscaProduto, type BuscaProdutoProps } from './BuscaProduto'
export { FotoProduto, type FotoProdutoProps } from './FotoProduto'
export { interpretarTexto, MSG_QUANTIDADE, urlDaFoto, type ProdutoBusca, type TextoBusca } from './busca'
