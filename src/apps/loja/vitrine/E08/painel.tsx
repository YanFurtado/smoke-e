import { lazy } from 'react'
import type { PainelLoja } from '@/apps/loja/_moldura/paineis'

/* E08 · Carrinho como painel da moldura (botão Carrinho do topo e da barra de baixo). */
const painel: PainelLoja = { id: 'carrinho', Componente: lazy(() => import('./Carrinho')) }
export default painel
