import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// H19 Usuários e permissões: só quem tem usuarios.gerenciar vê no menu e abre (a moldura registra o acesso).
const rota: RotaTela = {
  codigo: 'H19',
  app: 'host',
  caminho: 'usuarios',
  titulo: 'Usuários e permissões',
  permissao: 'usuarios.gerenciar',
  Componente: lazy(() => import('./Tela')),
}
export default rota
