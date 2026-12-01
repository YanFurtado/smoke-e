// Vitrine da H05 (só desenvolvimento, fora do build): a moldura do HOST de verdade com a H05 de verdade e uma
// sessão falsa. As RPCs vão pela rede e o H05.e2e.ts as simula; a lista (H04) aparece como um marcador com o
// endereço aberto.
//
//   /src/apps/host/clientes/H05/vitrine/index.html?url=/host/clientes/<id>
//   ...&perfil=gerente     (gerente: sem clientes.excluir, clientes.credito_ajustar e clientes.limite_prazo)
import '@/ui/estilos.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom'
import type { RotaTela } from '@/app/tipos'
import { MolduraHost } from '@/apps/host/_moldura/moldura'
import { MENU } from '@/apps/host/_moldura/menu'
import { definirSessaoTeste, LOJA_LEM, LOJA_PNZ } from '@/lib/sessao/testes'
import rotaH05 from '../rota'
import H05 from '../Tela'

const busca = new URLSearchParams(location.search)
if (busca.get('perfil') === 'gerente') {
  definirSessaoTeste({ nome: 'Ana', perfil: 'gerente', permissoes: ['host.acessar', 'clientes.ver', 'clientes.editar'], loja: LOJA_PNZ, lojas: [LOJA_PNZ] })
} else {
  definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ, lojas: [LOJA_PNZ, LOJA_LEM] })
}

function Exemplo({ titulo }: { titulo: string }) {
  return <h1 className="text-pagina-celular font-medium tablet:text-pagina">{titulo}</h1>
}

function ListaMarcador() {
  const l = useLocation()
  return (
    <div>
      <h1 className="text-pagina">Lista de clientes</h1>
      <output data-testid="endereco">{l.pathname + l.search}</output>
    </div>
  )
}

// O resto do menu com telas de exemplo, para o menu lateral ficar como no desenho.
const outras: RotaTela[] = MENU.flatMap((g) => g.itens)
  .filter((i) => !i.codigos.includes('H04'))
  .map((i, n) => ({
    codigo: i.codigos[0] ?? `X${n}`,
    app: 'host' as const,
    caminho: `exemplo-${n}`,
    titulo: i.titulos?.[0] ?? i.rotulo,
    Componente: () => <Exemplo titulo={i.rotulo} />,
  }))
// A moldura acende "Clientes" pelo caminho; a lista é o marcador.
const lista: RotaTela = { codigo: 'H04', app: 'host', caminho: 'clientes', titulo: 'Clientes', permissao: 'clientes.ver', Componente: ListaMarcador }
const telas: RotaTela[] = [lista, rotaH05, ...outras]

const roteador = createMemoryRouter(
  [
    {
      path: '/host',
      element: <MolduraHost telas={telas} />,
      children: [
        { path: 'clientes', element: <ListaMarcador />, handle: { codigo: 'H04', titulo: 'Clientes', permissao: 'clientes.ver' } },
        { path: 'clientes/:clienteId', element: <H05 />, handle: { codigo: 'H05', titulo: 'Editar cliente', permissao: 'clientes.editar' } },
        ...outras.map((t) => ({ path: t.caminho, element: <t.Componente />, handle: { codigo: t.codigo, titulo: t.titulo } })),
      ],
    },
    { path: '*', element: <p className="p-6">Fora da vitrine</p> },
  ],
  { initialEntries: [busca.get('url') ?? '/host/clientes/novo'] },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
