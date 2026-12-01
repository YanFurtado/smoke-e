import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// /host/financeiro/receber · HOST › Financeiro › Contas a receber (FI-01). A ficha do cliente (H14) fica em
// /host/financeiro/receber/<cliente_id>.
const rota: RotaTela = {
  codigo: 'H13',
  app: 'host',
  caminho: 'financeiro/receber',
  titulo: 'Contas a receber',
  permissao: 'financeiro.receber_ver',
  Componente: lazy(() => import('./Tela')),
}
export default rota
