import { Suspense, type ComponentType } from 'react'
import { createBrowserRouter, Navigate, Outlet, type RouteObject } from 'react-router-dom'
import type { App, RotaTela } from './tipos'
import Mapa from './Mapa'

// Cada tela registra a própria rota em src/apps/<app>/<area>/<codigo>/rota.tsx.
// Nenhuma tela edita este arquivo: o glob encontra todas.
const telas = import.meta.glob<{ default: RotaTela }>('../apps/*/**/rota.tsx', { eager: true })
const molduras = import.meta.glob<{ default: ComponentType }>('../apps/*/_moldura/moldura.tsx', { eager: true })

const APPS: App[] = ['caixa', 'host', 'loja']
const Passa = () => <Outlet />

export function listarTelas(): RotaTela[] {
  return Object.values(telas).map((m) => m.default).filter(Boolean)
}

export function criarRoteador() {
  const todas = listarTelas()
  const elemento = (t: RotaTela) => ({
    element: (
      <Suspense fallback={null}>
        <t.Componente />
      </Suspense>
    ),
    handle: { codigo: t.codigo, titulo: t.titulo, permissao: t.permissao },
  })
  const filhos: RouteObject[] = APPS.flatMap((app) => {
    const Moldura = molduras[`../apps/${app}/_moldura/moldura.tsx`]?.default ?? Passa
    const doApp = todas.filter((t) => t.app === app)
    const soltas: RouteObject[] = doApp
      .filter((t) => t.semMoldura)
      .map((t) => ({ path: t.caminho === '' ? `/${app}` : `/${app}/${t.caminho}`, ...elemento(t) }))
    const comMoldura: RouteObject = {
      path: `/${app}`,
      element: <Moldura />,
      children: doApp
        .filter((t) => !t.semMoldura)
        .map((t): RouteObject => (t.caminho === '' ? { index: true, ...elemento(t) } : { path: t.caminho, ...elemento(t) })),
    }
    return [...soltas, comMoldura]
  })
  const raiz = import.meta.env.DEV ? <Mapa /> : <Navigate to="/loja" replace />
  return createBrowserRouter([{ path: '/', element: raiz }, ...filhos], {
    future: { v7_relativeSplatPath: true, v7_fetcherPersist: true, v7_normalizeFormMethod: true, v7_partialHydration: true, v7_skipActionErrorRevalidation: true },
  })
}
