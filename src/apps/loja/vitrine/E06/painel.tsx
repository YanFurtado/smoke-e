import { lazy } from 'react'
import type { PainelLoja } from '@/apps/loja/_moldura/paineis'

/* E06 · Busca com sugestões como painel da moldura (foco ou digitação no campo do topo; "Buscar" no celular). */
const painel: PainelLoja = { id: 'busca', Componente: lazy(() => import('./Sugestoes')) }
export default painel
