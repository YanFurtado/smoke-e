import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* /loja/<sigla>/pedido/<código>: pedido registrado pela E11; envia pelo WhatsApp da loja. */
const rota: RotaTela = {
  codigo: 'E12',
  app: 'loja',
  caminho: ':sigla/pedido/:codigo',
  titulo: 'Pedido enviado',
  Componente: lazy(() => import('./Tela')),
}
export default rota
