import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// /host/estoque/transferir?origem=fundo|frente (aberta pelo botão Transferir do H06, a partir do estoque aberto).
// Sem estoque.transferir, o banco pede a senha do supervisor.
const rota: RotaTela = {
  codigo: 'H07',
  app: 'host',
  caminho: 'estoque/transferir',
  titulo: 'Transferir',
  permissao: 'estoque.ver',
  Componente: lazy(() => import('./Tela')),
}
export default rota
