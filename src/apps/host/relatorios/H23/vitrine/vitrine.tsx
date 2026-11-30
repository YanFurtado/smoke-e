// Vitrine da H23 (só desenvolvimento, fora do build): a moldura do HOST de verdade com a H23 e a H24
// de verdade e uma sessão falsa, para os testes de ponta a ponta e as capturas sem login no Auth.
//
//   /src/apps/host/relatorios/H23/vitrine/index.html?url=/host/relatorios
//   ...&permissoes=host.acessar,relatorios.ver      (sem isto: administrador principal, vê tudo)
import '@/ui/estilos.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { MolduraHost } from '@/apps/host/_moldura/moldura'
import { definirSessaoTeste, LOJA_PNZ } from '@/lib/sessao/testes'
import H24 from '../../H24/Tela'
import rotaH23 from '../rota'
import H23 from '../Tela'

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
      element: <MolduraHost telas={[rotaH23]} />,
      children: [{ path: 'relatorios', element: <H23 />, handle: { codigo: 'H23', titulo: 'Relatórios', permissao: 'relatorios.ver' } }],
    },
    { path: '/host/relatorios/visualizar', element: <H24 /> },
    { path: '/host/entrar', element: <p className="p-6">Aqui abriria o H01 Entrar</p> },
    { path: '*', element: <p className="p-6">Fora da vitrine</p> },
  ],
  { initialEntries: [busca.get('url') ?? '/host/relatorios'] },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
