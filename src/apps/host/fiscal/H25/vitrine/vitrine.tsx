// Vitrine da H25 (só desenvolvimento, fora do build): a moldura do HOST de verdade com a H25 e uma sessão
// falsa (administrador, PNZ e LEM), para o ponta a ponta e as capturas sem login no Auth.
//   /src/apps/host/fiscal/H25/vitrine/index.html?url=/host/fiscal
import '@/ui/estilos.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { MolduraHost } from '@/apps/host/_moldura/moldura'
import { definirSessaoTeste, LOJA_LEM, LOJA_PNZ } from '@/lib/sessao/testes'
import rota from '../rota'
import H25 from '../Tela'

definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, permissoes: [], loja: LOJA_PNZ, lojas: [LOJA_PNZ, LOJA_LEM] })

const roteador = createMemoryRouter(
  [
    {
      path: '/host',
      element: <MolduraHost telas={[rota]} />,
      children: [{ path: 'fiscal', element: <H25 />, handle: { codigo: 'H25', titulo: 'Fiscal', permissao: 'fiscal.configurar' } }],
    },
    { path: '*', element: <p className="p-6">Fora da vitrine</p> },
  ],
  { initialEntries: [new URLSearchParams(location.search).get('url') ?? '/host/fiscal'] },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
