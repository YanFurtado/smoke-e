/**
 * Render com roteador para os testes unitários (Vitest + Testing Library).
 *
 *   renderComRoteador(<Componente />, { url: '/host/clientes/42', caminho: '/host/clientes/:id' })
 *   renderTela(rota)              // rota = default export do rota.tsx da tela
 *   renderApp('/caixa')           // o app inteiro, com o roteador de verdade (molduras e todas as telas)
 *
 * Os três devolvem o resultado do render + `roteador` + `rotaAtual()` (caminho e busca atuais).
 */
import { Suspense, type ReactElement } from 'react'
import { render, type RenderOptions } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, useLocation, type RouteObject } from 'react-router-dom'
import { onTestFinished } from 'vitest'
import { criarRoteador } from '@/app/roteador'
import type { RotaTela } from '@/app/tipos'

type Roteador = ReturnType<typeof createMemoryRouter>

export interface OpcoesRender extends Omit<RenderOptions, 'wrapper' | 'queries'> {
  /**
   * URL inicial, ex.: '/caixa/venda?cliente=12'. Uma lista monta o histórico
   * (a última é a atual), útil para testar "Esc volta à tela anterior".
   */
  url?: string | string[]
  /** Padrão de rota do componente, ex.: '/host/clientes/:id'. Padrão: o caminho da URL atual. */
  caminho?: string
  /** Outras rotas do teste (ex.: a tela para onde o componente navega). */
  rotas?: RouteObject[]
}

/** Mostra a rota atual quando a navegação cai fora das rotas do teste. */
function RotaDesconhecida() {
  const local = useLocation()
  return <output data-testid="rota-desconhecida">{local.pathname + local.search}</output>
}

function finalizar(roteador: Roteador | ReturnType<typeof criarRoteador>) {
  onTestFinished(() => roteador.dispose())
  return {
    roteador,
    rotaAtual: () => roteador.state.location.pathname + roteador.state.location.search,
  }
}

/** Renderiza um componente solto dentro de um roteador em memória (useNavigate, useParams, useMatches funcionam). */
export function renderComRoteador(ui: ReactElement, opcoes: OpcoesRender = {}) {
  const { url = '/', caminho, rotas = [], ...resto } = opcoes
  const historico = Array.isArray(url) ? url : [url]
  const atual = historico[historico.length - 1]
  const roteador = createMemoryRouter(
    [
      { path: caminho ?? atual.split(/[?#]/)[0], element: <Suspense fallback={null}>{ui}</Suspense> },
      ...rotas,
      { path: '*', element: <RotaDesconhecida /> },
    ],
    { initialEntries: historico, initialIndex: historico.length - 1 },
  )
  const resultado = render(<RouterProvider router={roteador} />, resto)
  return { ...resultado, ...finalizar(roteador) }
}

/**
 * Renderiza uma tela pelo próprio rota.tsx (sem a moldura do app), na URL /<app>/<caminho>.
 * O componente é lazy: use `await screen.findBy...` para esperar a tela aparecer.
 */
export function renderTela(rota: RotaTela, opcoes: OpcoesRender = {}) {
  const base = `/${rota.app}${rota.caminho ? `/${rota.caminho}` : ''}`
  const { Componente } = rota
  return renderComRoteador(<Componente />, { url: base, caminho: base, ...opcoes })
}

/**
 * Renderiza o app inteiro com o roteador de verdade (src/app/roteador.tsx), na URL dada.
 * Inclui as molduras e todas as telas registradas por glob.
 */
export function renderApp(url = '/', opcoes: Omit<RenderOptions, 'wrapper' | 'queries'> = {}) {
  window.history.replaceState(null, '', url)
  const roteador = criarRoteador()
  const resultado = render(<RouterProvider router={roteador} />, opcoes)
  return { ...resultado, ...finalizar(roteador) }
}
