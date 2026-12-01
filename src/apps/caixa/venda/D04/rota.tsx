import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

const rota: RotaTela = {
  codigo: 'D04',
  app: 'caixa',
  caminho: 'venda', // /caixa/venda (o Caixa livre D02 fica em /caixa)
  titulo: 'Venda em andamento',
  permissao: 'caixa.vender',
  Componente: lazy(() => import('./Tela')),
}
export default rota
