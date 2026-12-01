import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// /host/financeiro/receber/<cliente_id> · Ficha do cliente a prazo (FI-01), aberta pela H13 (Enter ou toque).
const rota: RotaTela = {
  codigo: 'H14',
  app: 'host',
  caminho: 'financeiro/receber/:clienteId',
  titulo: 'Ficha do cliente a prazo',
  permissao: 'financeiro.receber_ver',
  Componente: lazy(() => import('./Tela')),
}
export default rota
