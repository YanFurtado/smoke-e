import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* /loja/<sigla>/checkout/pagamento: terceira etapa; cria o pedido. Sem dados ou entrega, volta para a etapa que falta. */
const rota: RotaTela = {
  codigo: 'E11',
  app: 'loja',
  caminho: ':sigla/checkout/pagamento',
  titulo: 'Finalizar pedido · pagamento',
  Componente: lazy(() => import('./Tela')),
}
export default rota
