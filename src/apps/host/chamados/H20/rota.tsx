import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// H20 Chamados (HOST). Cada usuário vê só os chamados dele; o F11 do DAV abre o mesmo "Novo chamado".
const rota: RotaTela = {
  codigo: 'H20',
  app: 'host',
  caminho: 'chamados',
  titulo: 'Chamados',
  permissao: 'chamados.usar',
  Componente: lazy(() => import('./Tela')),
}
export default rota
