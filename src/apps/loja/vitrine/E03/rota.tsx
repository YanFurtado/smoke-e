import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* E03 · Início da loja: /loja/<sigla> (pnz ou lem). A moldura põe topo, rodapé e barra de baixo. */
const rota: RotaTela = {
  codigo: 'E03',
  app: 'loja',
  caminho: ':sigla',
  titulo: 'Início da loja',
  Componente: lazy(() => import('./Tela')),
}
export default rota
