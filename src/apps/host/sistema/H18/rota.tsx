import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// H18 Configurações (HOST › Sistema).
const rota: RotaTela = {
  codigo: 'H18',
  app: 'host',
  caminho: 'configuracoes',
  titulo: 'Configurações',
  permissao: 'config.editar',
  Componente: lazy(() => import('./Tela')),
}
export default rota
