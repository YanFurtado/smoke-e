import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

const rota: RotaTela = {
  codigo: 'H25',
  app: 'host',
  caminho: 'fiscal',
  titulo: 'Fiscal',
  permissao: 'fiscal.configurar',
  Componente: lazy(() => import('./Tela')),
}
export default rota
