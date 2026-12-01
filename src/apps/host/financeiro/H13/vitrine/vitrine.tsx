// Vitrine da H13 (só desenvolvimento, fora do build): a moldura do HOST de verdade com a H13 de verdade e uma
// sessão falsa, para os testes de ponta a ponta e as capturas sem login no Auth. As RPCs vão pela rede e o
// H13.e2e.ts as simula (simularRpc); a ficha (H14) aparece como um marcador com o endereço aberto.
//
//   /src/apps/host/financeiro/H13/vitrine/index.html?url=/host/financeiro/receber
import '@/ui/estilos.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider, useParams } from 'react-router-dom'
import type { RotaTela } from '@/app/tipos'
import { MolduraHost } from '@/apps/host/_moldura/moldura'
import { MENU } from '@/apps/host/_moldura/menu'
import { definirSessaoTeste, LOJA_LEM, LOJA_PNZ } from '@/lib/sessao/testes'
import rotaH13 from '../rota'
import H13 from '../Tela'

const busca = new URLSearchParams(location.search)
definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ, lojas: [LOJA_PNZ, LOJA_LEM] })

function Exemplo({ titulo }: { titulo: string }) {
  return <h1 className="text-pagina-celular font-medium tablet:text-pagina">{titulo}</h1>
}

function FichaMarcador() {
  const { clienteId } = useParams()
  return <h1 className="text-pagina">Ficha do cliente {clienteId}</h1>
}

// O resto do menu com telas de exemplo, para o menu lateral ficar como no desenho.
const outras: RotaTela[] = MENU.flatMap((g) => g.itens)
  .filter((i) => !i.codigos.includes('H13'))
  .map((i, n) => ({
    codigo: i.codigos[0] ?? `X${n}`,
    app: 'host' as const,
    caminho: `exemplo-${n}`,
    titulo: i.titulos?.[0] ?? i.rotulo,
    Componente: () => <Exemplo titulo={i.rotulo} />,
  }))
const telas: RotaTela[] = [rotaH13, ...outras]

const roteador = createMemoryRouter(
  [
    {
      path: '/host',
      element: <MolduraHost telas={telas} />,
      children: [
        { path: 'financeiro/receber', element: <H13 />, handle: { codigo: 'H13', titulo: 'Contas a receber', permissao: 'financeiro.receber_ver' } },
        {
          path: 'financeiro/receber/:clienteId',
          element: <FichaMarcador />,
          handle: { codigo: 'H14', titulo: 'Ficha do cliente a prazo', permissao: 'financeiro.receber_ver' },
        },
        ...outras.map((t) => ({ path: t.caminho, element: <t.Componente />, handle: { codigo: t.codigo, titulo: t.titulo } })),
      ],
    },
    { path: '*', element: <p className="p-6">Fora da vitrine</p> },
  ],
  { initialEntries: [busca.get('url') ?? '/host/financeiro/receber'] },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
