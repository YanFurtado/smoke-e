import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

const rota: RotaTela = {
  codigo: 'D23',
  app: 'caixa',
  caminho: 'fechado', // /caixa/fechado (a moldura também pode mostrar no lugar do D02: ver index.ts)
  titulo: 'Caixa fechado',
  Componente: lazy(() => import('./Tela')),
}
export default rota
