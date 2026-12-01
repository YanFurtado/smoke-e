import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// /host/financeiro/receber/<cliente_id>/baixa?p=<titulo>,<titulo> · Dar baixa (FI-02), aberta pelo botão Dar baixa
// da ficha do cliente (H14) com as parcelas marcadas.
const rota: RotaTela = {
  codigo: 'H15',
  app: 'host',
  caminho: 'financeiro/receber/:clienteId/baixa',
  titulo: 'Dar baixa',
  permissao: 'financeiro.baixa',
  Componente: lazy(() => import('./Tela')),
}
export default rota
