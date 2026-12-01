import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* /loja/<sigla>/checkout/entrega: segunda etapa (entrega ou retirada). Sem os dados da E09, volta para ela. */
const rota: RotaTela = {
  codigo: 'E10',
  app: 'loja',
  caminho: ':sigla/checkout/entrega',
  titulo: 'Finalizar pedido · entrega',
  Componente: lazy(() => import('./Tela')),
}
export default rota
