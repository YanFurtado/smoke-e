import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* E04 · Categoria: /loja/<sigla>/categoria/<slug> (também "ofertas" e "mais-vendidos"). */
const rota: RotaTela = {
  codigo: 'E04',
  app: 'loja',
  caminho: ':sigla/categoria/:categoria',
  titulo: 'Categoria',
  Componente: lazy(() => import('./Tela')),
}
export default rota
