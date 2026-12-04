import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* C03 · Pedidos, em /loja/colaborador/pedidos (?filtro=… e ?pedido=<código>). Guarda de sessão na Casca. */
const rota: RotaTela = {
  codigo: 'C03',
  app: 'loja',
  caminho: 'colaborador/pedidos',
  titulo: 'Pedidos · Área do colaborador',
  Componente: lazy(() => import('./Tela')),
}
export default rota
