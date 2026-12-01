import { lazy } from 'react'
import type { PainelLoja } from '@/apps/loja/_moldura/paineis'

/* E07 · Menu de categorias como painel da moldura ("Todas categorias" do topo e "Categorias" da barra de baixo). */
const painel: PainelLoja = { id: 'categorias', Componente: lazy(() => import('./Menu')) }
export default painel
