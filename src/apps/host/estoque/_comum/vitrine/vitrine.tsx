// Vitrine das telas do estoque (só desenvolvimento, fora do build): as telas de verdade dentro da moldura do
// HOST, com sessão falsa. As chamadas ao banco são respondidas pelo Playwright (<código>.e2e.ts de cada tela).
//
//   /src/apps/host/estoque/_comum/vitrine/index.html?url=/host/estoque/transferir%3Forigem%3Dfundo
//   ...&permissoes=host.acessar,estoque.ver           (sem isto: administrador principal, vê tudo)
import '@/ui/estilos.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { listarTelas } from '@/app/roteador'
import { MolduraHost } from '@/apps/host/_moldura/moldura'
import { definirSessaoTeste, LOJA_PNZ } from '@/lib/sessao/testes'

const telas = listarTelas().filter((t) => t.app === 'host' && !t.semMoldura)

const busca = new URLSearchParams(location.search)
const permissoes = busca.get('permissoes')
definirSessaoTeste({
  nome: 'Lucas',
  perfil: 'administrador',
  principal: !permissoes,
  permissoes: permissoes ? permissoes.split(',') : [],
  loja: LOJA_PNZ,
})

const roteador = createMemoryRouter(
  [
    {
      path: '/host',
      element: <MolduraHost telas={telas} />,
      children: telas.map((t) => ({
        ...(t.caminho === '' ? { index: true } : { path: t.caminho }),
        element: (
          <React.Suspense fallback={null}>
            <t.Componente />
          </React.Suspense>
        ),
        handle: { codigo: t.codigo, titulo: t.titulo, permissao: t.permissao },
      })),
    },
    { path: '*', element: <p className="p-6">Fora da vitrine</p> },
  ],
  { initialEntries: [busca.get('url') ?? '/host/estoque'] },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
