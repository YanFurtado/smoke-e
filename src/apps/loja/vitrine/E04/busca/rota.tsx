import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* Resultado da busca (mesma listagem da E04): /loja/<sigla>/busca?q=<texto>. O campo do topo manda para cá. */
const rota: RotaTela = {
  codigo: 'E04-busca',
  app: 'loja',
  caminho: ':sigla/busca',
  titulo: 'Resultado da busca',
  Componente: lazy(() => import('./Tela')),
}
export default rota
