// Vitrine do H08 (só desenvolvimento, fora do build): a tela de verdade dentro da moldura do HOST, com
// sessão falsa, para os testes de ponta a ponta e as capturas sem login no Auth. As chamadas ao banco
// (RPC e leitura de tabela) são respondidas pelo Playwright (H08.e2e.ts).
//
//   /src/apps/host/estoque/H08/vitrine/index.html?url=/host/estoque/produtos/prod-2210
//   ...&permissoes=host.acessar,estoque.ver           (sem isto: administrador principal, vê tudo)
import '@/ui/estilos.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type { RotaTela } from '@/app/tipos'
import { MolduraHost } from '@/apps/host/_moldura/moldura'
import { definirSessaoTeste, LOJA_PNZ } from '@/lib/sessao/testes'
import rota from '../rota'

function Lista() {
  return <h1 className="text-pagina">Lista do estoque (H06)</h1>
}

const telas: RotaTela[] = [{ codigo: 'H06', app: 'host', caminho: 'estoque', titulo: 'Estoque', permissao: 'estoque.ver', Componente: Lista }, rota]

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
        path: t.caminho,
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
  { initialEntries: [busca.get('url') ?? '/host/estoque/produtos/novo'] },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
