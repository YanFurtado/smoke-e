/*
  Painéis que abrem por cima da vitrine a partir do cabeçalho ou da barra de baixo.
  Cada tela dona exporta um `painel.tsx` na própria pasta; a moldura acha por glob (como o roteador acha
  os rota.tsx), então nenhuma tela edita a moldura:

    // src/apps/loja/vitrine/E08/painel.tsx
    import { lazy } from 'react'
    import type { PainelLoja } from '@/apps/loja/_moldura/paineis'
    const painel: PainelLoja = { id: 'carrinho', Componente: lazy(() => import('./Carrinho')) }
    export default painel

  busca        E06  sugestões debaixo do campo de busca (no celular, a tela toda abaixo do topo em modo busca)
  categorias   E07  menu de todas as categorias ("Todas categorias" e a aba Categorias da barra de baixo)
  carrinho     E08  gaveta do carrinho (botão Carrinho do topo e da barra de baixo)
  colaborador  E15  faixa "Atendimento: Carla" logo abaixo do topo, sempre que houver colaborador do link

  O painel recebe `fechar` e cuida do próprio Esc e do véu (use os componentes de src/ui). Para se
  posicionar logo abaixo do topo, use a variável CSS --loja-topo (altura do topo fixo, em px).
*/
import type { ComponentType, LazyExoticComponent } from 'react'

export type IdPainel = 'busca' | 'categorias' | 'carrinho' | 'colaborador'

export interface PropsPainel {
  fechar: () => void
}

export interface PainelLoja {
  id: IdPainel
  Componente: ComponentType<PropsPainel> | LazyExoticComponent<ComponentType<PropsPainel>>
}

const modulos = import.meta.glob<{ default: PainelLoja }>('../**/painel.tsx', { eager: true })

export function listarPaineis(): Partial<Record<IdPainel, PainelLoja>> {
  const saida: Partial<Record<IdPainel, PainelLoja>> = {}
  for (const m of Object.values(modulos)) if (m.default?.id) saida[m.default.id] = m.default
  return saida
}
