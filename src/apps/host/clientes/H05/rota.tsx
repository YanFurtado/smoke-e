import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// /host/clientes/<cliente_id> edita e /host/clientes/novo cadastra · HOST › Clientes › Editar cliente (CL-04, CL-05).
// Subtela da H04: não entra no menu (o caminho tem parâmetro).
const rota: RotaTela = {
  codigo: 'H05',
  app: 'host',
  caminho: 'clientes/:clienteId',
  titulo: 'Editar cliente',
  permissao: 'clientes.editar',
  Componente: lazy(() => import('./Tela')),
}
export default rota
