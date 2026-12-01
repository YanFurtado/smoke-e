// Linhas de exemplo do H06 (iguais à prévia do FigCraft) para testes, vitrine e capturas. Não entram no app.
import type { Contagens, LinhaEstoque } from './dados'

const l = (
  codigo: number,
  descricao: string,
  categoria: string,
  ean: string,
  custo: number,
  venda: number,
  qtd: number,
  min: number,
  criado: string,
  ativo = true,
): LinhaEstoque => ({
  id: `prod-${codigo}`,
  codigo,
  codigo_formatado: String(codigo).padStart(6, '0'),
  descricao,
  categoria,
  codigo_barras: ean,
  custo,
  preco_venda: venda,
  margem_pct: Math.round(((venda - custo) / venda) * 10000) / 100,
  quantidade: qtd,
  minimo: min,
  criado_em: `${criado}T10:00:00-03:00`,
  ativo,
  situacao: !ativo ? 'inativo' : min > 0 && qtd <= min ? 'repor' : 'normal',
  foto_path: '',
})

export const FRENTE_EXEMPLO: LinhaEstoque[] = [
  l(6264, 'Seda Zomo King Size Brown', 'Sedas', '7898920550018', 2.6, 5, 42, 20, '2025-03-12'),
  l(6265, 'Seda Zomo King Size Rosa', 'Sedas', '7898920550025', 2.6, 5, 18, 20, '2025-03-12'),
  l(4118, 'Seda Papelito King Size Brown Large', 'Sedas', '7896009401121', 3.9, 7, 31, 20, '2025-05-02'),
  l(4120, 'Papelito Marrom c/ Piteira + Bandeja', 'Sedas', '7896009401206', 8.4, 15, 9, 10, '2025-05-02'),
  l(3301, 'OCB King Size Slim Premium', 'Sedas', '7896066300214', 4.3, 8, 27, 15, '2025-06-19'),
  l(3302, 'OCB King Size Slim Ultimate', 'Sedas', '7896066300221', 5.6, 10, 4, 15, '2025-06-19'),
  l(2210, 'Isqueiro Clipper Largo Estampado', 'Isqueiros', '7891234100016', 7.7, 14, 22, 10, '2025-03-12'),
  l(2251, 'Isqueiro Zippo Classic Brushed Chrome', 'Isqueiros', '0041689103323', 182, 289, 3, 4, '2025-08-07'),
  l(5510, 'Essência Zomo Strong Mint 50 g', 'Essências', '7898941230104', 9.8, 18, 0, 10, '2026-01-15'),
  l(6290, 'Caixa c/50 Seda Zomo KS Brown', 'Sedas', '7898920551299', 98, 120, 2, 3, '2025-03-12', false),
]

export const FUNDO_EXEMPLO: LinhaEstoque[] = FRENTE_EXEMPLO.map((x, i) => {
  const quantidade = [120, 60, 80, 24, 50, 30, 48, 6, 12, 10][i]
  const minimo = [40, 40, 30, 12, 20, 20, 24, 2, 20, 5][i]
  return { ...x, quantidade, minimo, situacao: !x.ativo ? 'inativo' : quantidade <= minimo ? 'repor' : 'normal' }
})

export const CONTAGENS_EXEMPLO: Record<'frente' | 'fundo', Contagens> = {
  frente: { todos: 412, repor: 14, inativos: 6 },
  fundo: { todos: 412, repor: 9, inativos: 6 },
}
