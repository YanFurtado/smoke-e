import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// /host/financeiro/receber/<cliente_id>/recibo/<recibo_id> · Recibo da baixa (FI-03), aberto pela aba Pagamentos e
// recibos da ficha (H14). Imprimir, WhatsApp e Desfazer baixa (só no mesmo dia, com motivo e senha do administrador).
const rota: RotaTela = {
  codigo: 'H16',
  app: 'host',
  caminho: 'financeiro/receber/:clienteId/recibo/:reciboId',
  titulo: 'Recibo',
  permissao: 'financeiro.receber_ver',
  Componente: lazy(() => import('./Tela')),
}
export default rota
