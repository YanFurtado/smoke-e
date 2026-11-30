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
  const filhos: RouteObject[] = APPS.map((app) => {
    const Moldura = molduras[`../apps/${app}/_moldura/moldura.tsx`]?.default ?? Passa
    return {
      path: `/${app}`,
      element: <Moldura />,
      children: todas
        .filter((t) => t.app === app)
        .map((t) => ({
          ...(t.caminho === '' ? { index: true } : { path: t.caminho }),
          element: (
            <Suspense fallback={null}>
              <t.Componente />
            </Suspense>
          ),
          handle: { codigo: t.codigo, titulo: t.titulo, permissao: t.permissao },
        })),
    }
  })
  const raiz = import.meta.env.DEV ? <Mapa /> : <Navigate to="/loja" replace />
  return createBrowserRouter([{ path: '/', element: raiz }, ...filhos], {
    future: { v7_relativeSplatPath: true, v7_fetcherPersist: true, v7_normalizeFormMethod: true, v7_partialHydration: true, v7_skipActionErrorRevalidation: true },
  })
}
