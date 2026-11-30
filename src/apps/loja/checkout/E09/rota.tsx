import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* /loja/<sigla>/checkout: primeira etapa do checkout (seus dados). E10 em /checkout/entrega (caminhos.ts). */
const rota: RotaTela = {
  codigo: 'E09',
  app: 'loja',
  caminho: ':sigla/checkout',
  titulo: 'Finalizar pedido',
  Componente: lazy(() => import('./Tela')),
}
export default rota
