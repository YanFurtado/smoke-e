import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* O05 · Pedido aberto (/loja/donos/pedidos/<id>): a lista do O04 com o pedido por cima. Pede loja.pedidos ou loja.painel. */
const rota: RotaTela = {
  codigo: 'O05',
  app: 'loja',
  caminho: 'donos/pedidos/:pedidoId',
  titulo: 'Donos · Pedido',
  permissao: 'loja.pedidos',
  Componente: lazy(() => import('./Tela')),
}
export default rota
