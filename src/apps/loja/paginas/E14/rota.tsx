import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* /loja/<sigla>/guias (lista) e /loja/<sigla>/guias/<guia> (seda, tattoo, presente). */
const rota: RotaTela = {
  codigo: 'E14',
  app: 'loja',
  caminho: ':sigla/guias/:guia?',
  titulo: 'Guias',
  Componente: lazy(() => import('./Tela')),
}
export default rota
