/*
  O05 · Pedido aberto. Endereço /loja/donos/pedidos/<id>: a lista do O04 com o pedido por cima (janela no tablet e no
  computador, folha de baixo no celular). Esc, Fechar e o toque fora voltam para a lista com o mesmo filtro.
*/
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { caminhosDonos } from '../_comum/caminhos'
import { ListaDePedidos } from '../O04/Tela'
import { PedidoAberto } from './PedidoAberto'

export default function PedidoAbertoRota() {
  const { pedidoId = '' } = useParams()
  const navegar = useNavigate()
  const local = useLocation()
  const fechar = () => navegar({ pathname: caminhosDonos.pedidos, search: local.search })
  return <ListaDePedidos aberto={<PedidoAberto key={pedidoId} pedidoId={pedidoId} aoFechar={fechar} />} />
}
