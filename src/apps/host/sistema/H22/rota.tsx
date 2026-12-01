import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// H22 Integrações (HOST › Sistema).
const rota: RotaTela = {
  codigo: 'H22',
  app: 'host',
  caminho: 'integracoes',
  titulo: 'Integrações',
  permissao: 'integracoes.editar',
  Componente: lazy(() => import('./Tela')),
}
export default rota
