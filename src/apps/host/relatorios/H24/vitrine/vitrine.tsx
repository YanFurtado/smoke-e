// Vitrine da H24 (só desenvolvimento, fora do build): a tela de verdade com uma sessão falsa, para os
// testes de ponta a ponta e as capturas sem login no Auth (mesmo jeito da vitrine da moldura do HOST).
//
//   /src/apps/host/relatorios/H24/vitrine/index.html?url=/host/relatorios/visualizar%3Fr%3Dvendas-por-periodo%26de%3D2026-11-01%26ate%3D2026-11-24
//   ...&permissoes=host.acessar            (sem isto: administrador principal, vê tudo)
//   ...&anonimo=1                          (sem login)
import '@/ui/estilos.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { definirSessaoTeste, LOJA_PNZ } from '@/lib/sessao/testes'
import Tela from '../Tela'

const busca = new URLSearchParams(location.search)
const permissoes = busca.get('permissoes')
if (busca.get('anonimo') === '1') definirSessaoTeste({ situacao: 'anonimo' })
else
  definirSessaoTeste({
    nome: 'Lucas',
    perfil: 'administrador',
    principal: !permissoes,
    permissoes: permissoes ? permissoes.split(',') : [],
    loja: LOJA_PNZ,
  })

const roteador = createMemoryRouter(
  [
    { path: '/host/relatorios/visualizar', element: <Tela /> },
    { path: '/host/relatorios', element: <p className="p-6">Relatórios (H23)</p> },
    { path: '/host/entrar', element: <p className="p-6">Aqui abriria o H01 Entrar</p> },
    { path: '*', element: <p className="p-6">Fora da vitrine</p> },
  ],
  { initialEntries: [busca.get('url') ?? '/host/relatorios/visualizar'] },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
