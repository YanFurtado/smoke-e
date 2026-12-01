import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// /host/estoque/importar. Aberta pelo botão Importar XML do Estoque (H06). Janela por cima da lista do estoque.
// Ler e dar entrada exigem estoque.importar_xml (o banco confere nas duas RPCs).
const rota: RotaTela = {
  codigo: 'H12',
  app: 'host',
  caminho: 'estoque/importar',
  titulo: 'Importar XML de compra',
  permissao: 'estoque.importar_xml',
  Componente: lazy(() => import('./Tela')),
}
export default rota
