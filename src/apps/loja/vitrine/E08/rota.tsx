import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* E08 · Carrinho como página: /loja/<sigla>/carrinho (link direto e voltar do checkout). O painel é o painel.tsx. */
const rota: RotaTela = {
  codigo: 'E08',
  app: 'loja',
  caminho: ':sigla/carrinho',
  titulo: 'Carrinho',
  Componente: lazy(() => import('./Tela')),
}
export default rota
