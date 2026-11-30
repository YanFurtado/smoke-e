import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* Link de venda do colaborador: /loja/<sigla>/v/<colaborador> (no protótipo, #pnz-vendedor-carla). */
const rota: RotaTela = {
  codigo: 'E15',
  app: 'loja',
  caminho: ':sigla/v/:colaborador',
  titulo: 'Link do colaborador',
  Componente: lazy(() => import('./Tela')),
}
export default rota
