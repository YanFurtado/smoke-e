// Produtos de exemplo do H07 (Fundo → Frente) para testes, vitrine e capturas. Não entram no app.
import type { ProdutoTransf } from './dados'

const p = (codigo: number, descricao: string, origem: number, destino: number, minimoDestino: number, reservado = 0): ProdutoTransf => ({
  id: `prod-${codigo}`,
  codigo_formatado: String(codigo).padStart(6, '0'),
  descricao,
  categoria: 'Sedas',
  codigo_barras: null,
  ativo: true,
  origem,
  reservado,
  destino,
  minimoDestino,
  destinoPrecisa: minimoDestino > 0 && destino <= minimoDestino,
})

export const TRANSF_EXEMPLO: ProdutoTransf[] = [
  p(6264, 'Seda Zomo King Size Brown', 120, 42, 20),
  p(6265, 'Seda Zomo King Size Rosa', 60, 18, 20),
  p(3302, 'OCB King Size Slim Ultimate', 30, 4, 15),
  p(2210, 'Isqueiro Clipper Largo Estampado', 48, 22, 10),
  p(5510, 'Essência Zomo Strong Mint 50 g', 12, 0, 10),
  p(4120, 'Papelito Marrom c/ Piteira + Bandeja', 0, 9, 10),
]
