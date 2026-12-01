// Vitrine da H14 (só desenvolvimento, fora do build): a moldura do HOST de verdade com a H14 de verdade e uma
// sessão falsa, para os testes de ponta a ponta e as capturas sem login no Auth. As RPCs vão pela rede e o
// H14.e2e.ts as simula (simularRpc). A lista (H13) aparece como um marcador, para conferir o Esc.
//
//   /src/apps/host/financeiro/H14/vitrine/index.html?url=/host/financeiro/receber/<cliente_id>
import '@/ui/estilos.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom'
import type { RotaTela } from '@/app/tipos'
import { MolduraHost } from '@/apps/host/_moldura/moldura'
import { MENU } from '@/apps/host/_moldura/menu'
import { definirSessaoTeste, LOJA_LEM, LOJA_PNZ } from '@/lib/sessao/testes'
import rotaH14 from '../rota'
import H14 from '../Tela'

const busca = new URLSearchParams(location.search)
definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ, lojas: [LOJA_PNZ, LOJA_LEM] })

function Exemplo({ titulo }: { titulo: string }) {
  return <h1 className="text-pagina-celular font-medium tablet:text-pagina">{titulo}</h1>
}

// Dar baixa (H15) como marcador: mostra a rota com as parcelas marcadas que a H14 mandou.
function MarcadorBaixa() {
  const local = useLocation()
  return (
    <>
      <Exemplo titulo="Dar baixa (marcador da H15)" />
      <output data-testid="rota-baixa">{local.pathname + local.search}</output>
    </>
  )
}

// Contas a receber (H13) como marcador, e o resto do menu com telas de exemplo.
const rotaH13: RotaTela = { codigo: 'H13', app: 'host', caminho: 'financeiro/receber', titulo: 'Contas a receber', Componente: () => <Exemplo titulo="Lista de contas a receber" /> }
const outras: RotaTela[] = MENU.flatMap((g) => g.itens)
  .filter((i) => !i.codigos.includes('H13'))
  .map((i, n) => ({
    codigo: i.codigos[0] ?? `X${n}`,
    app: 'host' as const,
    caminho: `exemplo-${n}`,
    titulo: i.titulos?.[0] ?? i.rotulo,
    Componente: () => <Exemplo titulo={i.rotulo} />,
  }))
const telas: RotaTela[] = [rotaH13, rotaH14, ...outras]

const roteador = createMemoryRouter(
  [
    {
      path: '/host',
      element: <MolduraHost telas={telas} />,
      children: [
        { path: 'financeiro/receber', element: <rotaH13.Componente />, handle: { codigo: 'H13', titulo: 'Contas a receber' } },
        {
          path: 'financeiro/receber/:clienteId',
          element: <H14 />,
          handle: { codigo: 'H14', titulo: 'Ficha do cliente a prazo', permissao: 'financeiro.receber_ver' },
        },
        { path: 'financeiro/receber/:clienteId/baixa', element: <MarcadorBaixa />, handle: { codigo: 'H15', titulo: 'Dar baixa' } },
        ...outras.map((t) => ({ path: t.caminho, element: <t.Componente />, handle: { codigo: t.codigo, titulo: t.titulo } })),
      ],
    },
    { path: '*', element: <p className="p-6">Fora da vitrine</p> },
  ],
  { initialEntries: (busca.get('url') ?? '/host/financeiro/receber/00000000-0000-4000-8000-000000000101').split('|') },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
