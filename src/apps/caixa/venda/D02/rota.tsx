import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

const rota: RotaTela = {
  codigo: 'D02',
  app: 'caixa',
  caminho: '', // índice do caixa: /caixa
  titulo: 'Caixa livre',
  permissao: 'caixa.vender',
  Componente: lazy(() => import('./Tela')),
}
export default rota
