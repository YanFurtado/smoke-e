import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// /host/clientes · HOST › Clientes (CL-04). A edição (H05) fica em /host/clientes/<cliente_id> e /host/clientes/novo.
const rota: RotaTela = {
  codigo: 'H04',
  app: 'host',
  caminho: 'clientes',
  titulo: 'Clientes',
  permissao: 'clientes.ver',
  Componente: lazy(() => import('./Tela')),
}
export default rota
