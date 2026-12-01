import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* O04 · Pedidos do site (/loja/donos/pedidos). Abre com loja.pedidos ou loja.painel; o pedido aberto (O05) é /loja/donos/pedidos/<id>. */
const rota: RotaTela = {
  codigo: 'O04',
  app: 'loja',
  caminho: 'donos/pedidos',
  titulo: 'Donos · Pedidos',
  permissao: 'loja.pedidos',
  Componente: lazy(() => import('./Tela')),
}
export default rota
