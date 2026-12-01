// Vitrine da H15 (só desenvolvimento, fora do build): a moldura do HOST de verdade com a H15 de verdade e uma
// sessão falsa, para os testes de ponta a ponta e as capturas sem login no Auth. As RPCs vão pela rede e o
// H15.e2e.ts as simula (simularRpc). A ficha (H14) e a lista (H13) aparecem como marcadores, para conferir a volta.
//
//   /src/apps/host/financeiro/H15/vitrine/index.html?url=/host/financeiro/receber/<cliente_id>/baixa?p=<titulo>,<titulo>
import '@/ui/estilos.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider, useParams } from 'react-router-dom'
import type { RotaTela } from '@/app/tipos'
import { MolduraHost } from '@/apps/host/_moldura/moldura'
import { MENU } from '@/apps/host/_moldura/menu'
import { definirSessaoTeste, LOJA_LEM, LOJA_PNZ } from '@/lib/sessao/testes'
import { pegarRecado } from '../../H14/recado'
import rotaH15 from '../rota'
import H15 from '../Tela'

const busca = new URLSearchParams(location.search)
definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ, lojas: [LOJA_PNZ, LOJA_LEM] })

function Exemplo({ titulo }: { titulo: string }) {
  return <h1 className="text-pagina-celular font-medium tablet:text-pagina">{titulo}</h1>
}

// A ficha (H14) como marcador: mostra o recado que a baixa deixou (o aviso de recibo).
function FichaMarcador() {
  const { clienteId = '' } = useParams()
  const [recado, setRecado] = React.useState<{ titulo: string } | null>(null)
  React.useEffect(() => {
    const r = pegarRecado(clienteId)
    if (r) setRecado(r)
  }, [clienteId])
  return (
    <>
      <Exemplo titulo="Ficha do cliente (marcador da H14)" />
      {recado && <output data-testid="recado">{recado.titulo}</output>}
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
const telas: RotaTela[] = [rotaH13, rotaH15, ...outras]

const roteador = createMemoryRouter(
  [
    {
      path: '/host',
      element: <MolduraHost telas={telas} />,
      children: [
        { path: 'financeiro/receber', element: <rotaH13.Componente />, handle: { codigo: 'H13', titulo: 'Contas a receber' } },
        { path: 'financeiro/receber/:clienteId', element: <FichaMarcador />, handle: { codigo: 'H14', titulo: 'Ficha do cliente a prazo', permissao: 'financeiro.receber_ver' } },
        {
          path: 'financeiro/receber/:clienteId/baixa',
          element: <H15 />,
          handle: { codigo: 'H15', titulo: 'Dar baixa', permissao: 'financeiro.baixa' },
        },
        ...outras.map((t) => ({ path: t.caminho, element: <t.Componente />, handle: { codigo: t.codigo, titulo: t.titulo } })),
      ],
    },
    { path: '*', element: <p className="p-6">Fora da vitrine</p> },
  ],
  { initialEntries: (busca.get('url') ?? '/host/financeiro/receber/00000000-0000-4000-8000-000000000101/baixa').split('|') },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
