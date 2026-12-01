// Vitrine da H04 (só desenvolvimento, fora do build): a moldura do HOST de verdade com a H04 de verdade e uma
// sessão falsa, para os testes de ponta a ponta e as capturas sem login no Auth. As RPCs e as leituras de tabela
// vão pela rede e o H04.e2e.ts as simula; a edição (H05) aparece como um marcador com o endereço aberto.
//
//   /src/apps/host/clientes/H04/vitrine/index.html?url=/host/clientes
//   ...&perfil=gerente     (gerente: sem clientes.excluir e sem clientes.credito_ajustar)
import '@/ui/estilos.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider, useParams } from 'react-router-dom'
import type { RotaTela } from '@/app/tipos'
import { MolduraHost } from '@/apps/host/_moldura/moldura'
import { MENU } from '@/apps/host/_moldura/menu'
import { definirSessaoTeste, LOJA_LEM, LOJA_PNZ } from '@/lib/sessao/testes'
import rotaH04 from '../rota'
import H04 from '../Tela'

const busca = new URLSearchParams(location.search)
if (busca.get('perfil') === 'gerente') {
  definirSessaoTeste({ nome: 'Ana', perfil: 'gerente', permissoes: ['host.acessar', 'clientes.ver', 'clientes.editar', 'clientes.regras_etiquetas'], loja: LOJA_PNZ, lojas: [LOJA_PNZ] })
} else {
  definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ, lojas: [LOJA_PNZ, LOJA_LEM] })
}

function Exemplo({ titulo }: { titulo: string }) {
  return <h1 className="text-pagina-celular font-medium tablet:text-pagina">{titulo}</h1>
}

function EdicaoMarcador() {
  const { clienteId } = useParams()
  return <h1 className="text-pagina">Edição do cliente {clienteId}</h1>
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
const telas: RotaTela[] = [rotaH04, ...outras]

const roteador = createMemoryRouter(
  [
    {
      path: '/host',
      element: <MolduraHost telas={telas} />,
      children: [
        { path: 'clientes', element: <H04 />, handle: { codigo: 'H04', titulo: 'Clientes', permissao: 'clientes.ver' } },
        { path: 'clientes/:clienteId', element: <EdicaoMarcador />, handle: { codigo: 'H05', titulo: 'Editar cliente', permissao: 'clientes.editar' } },
        ...outras.map((t) => ({ path: t.caminho, element: <t.Componente />, handle: { codigo: t.codigo, titulo: t.titulo } })),
      ],
    },
    { path: '*', element: <p className="p-6">Fora da vitrine</p> },
  ],
  { initialEntries: [busca.get('url') ?? '/host/clientes'] },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
