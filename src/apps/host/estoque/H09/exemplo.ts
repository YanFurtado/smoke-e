// Produto de exemplo do H09 (o mesmo da prévia do H08) para testes, vitrine e capturas. Não entra no app.
import type { ProdutoMov } from './dados'

export const PRODUTO_MOV: ProdutoMov = {
  id: 'prod-2210',
  descricao: 'Isqueiro Clipper Largo Estampado',
  codigo_formatado: '002210',
  codigo_barras: '7891234100016',
  unidade: 'UN',
  frente: 22,
  fundo: 48,
  custo: 7.7,
}

export const BUSCA_MOV: ProdutoMov[] = [
  { ...PRODUTO_MOV, custo: null },
  { id: 'prod-2251', descricao: 'Isqueiro Zippo Classic Brushed Chrome', codigo_formatado: '002251', codigo_barras: '0041689103323', unidade: 'UN', frente: 3, fundo: 6, custo: null },
]
