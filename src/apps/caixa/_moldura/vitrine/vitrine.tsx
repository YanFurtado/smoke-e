// Vitrine do caixa (só desenvolvimento, fora do build): a moldura de verdade com as telas do caixa já
// juntadas e uma sessão falsa (Arthur no Terminal 01 da PNZ). Serve para conferir, testar e capturar
// sem login no Auth (o e2e não pode gravar no banco). Tela do caixa que ainda não existe vira um aviso.
//
//   /src/apps/caixa/_moldura/vitrine/index.html?url=/caixa
//   ...&usuario=Ana&terminal=2
//   ...&caixa=aberto | fechado | sem_caixa: situação do caixa fixa para o portão (não vai ao banco). Sem o
//   parâmetro o portão deixa passar (o terminal da vitrine não é um terminal do banco).
import '@/ui/estilos.css'
import React, { Suspense } from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router-dom'
import { listarTelas } from '@/app/roteador'
import { definirSessaoTeste, LOJA_PNZ, TERMINAL_01 } from '@/lib/sessao/testes'
import MolduraCaixa from '../moldura'
import { caminhoDaTela } from '../navegacao'
import type { SituacaoCaixa } from '../portao'

const busca = new URLSearchParams(location.search)
const numeroTerminal = Number(busca.get('terminal') ?? 1)
definirSessaoTeste({
  nome: busca.get('usuario') ?? 'Arthur',
  login: 'arthur',
  perfil: 'operador_caixa',
  permissoes: ['caixa.abrir', 'caixa.fechar', 'caixa.vender', 'nfce.vender', 'caixa.sangria', 'caixa.suprimento', 'caixa.divergencia', 'clientes.ver', 'venda.ver_emitidas', 'venda.importar_nfce', 'venda.troca', 'venda.devolucao'],
  loja: LOJA_PNZ,
  terminal: {
    ...TERMINAL_01,
    id: `term-pnz-${String(numeroTerminal).padStart(2, '0')}`,
    numero: numeroTerminal,
    nome: `Terminal ${String(numeroTerminal).padStart(2, '0')}`,
    serieNfce: numeroTerminal,
  },
})
const situacaoCaixa = (busca.get('caixa') ?? undefined) as SituacaoCaixa | undefined

const telas = listarTelas().filter((t) => t.app === 'caixa' && !t.semMoldura)

// Abas que apontam para telas que ainda não chegaram: um aviso dentro da moldura.
const PENDENTES: [string, string][] = [
  ['D16', 'DAVs emitidos'],
  ['D22', 'Fechamento de caixa'],
  ['N01', 'Venda no cupom fiscal'],
  ['N04', 'Notas emitidas'],
]
const pendentes: RouteObject[] = PENDENTES.filter(([codigo]) => !telas.some((t) => t.codigo === codigo)).map(([codigo, titulo]) => ({
  path: caminhoDaTela(codigo).replace(/^\/caixa\//, ''),
  element: (
    <p className="p-6 text-corpo text-secundario">
      Aqui abriria o {codigo} {titulo}
    </p>
  ),
}))

const roteador = createMemoryRouter(
  [
    {
      path: '/caixa',
      element: <MolduraCaixa situacaoCaixa={situacaoCaixa} />,
      children: [
        ...telas.map(
          (t): RouteObject => ({
            ...(t.caminho === '' ? { index: true } : { path: t.caminho }),
            element: (
              <Suspense fallback={null}>
                <t.Componente />
              </Suspense>
            ),
            handle: { codigo: t.codigo, titulo: t.titulo, permissao: t.permissao },
          }),
        ),
        ...pendentes,
      ],
    },
    { path: '*', element: <p className="p-6">Fora da vitrine do caixa</p> },
  ],
  { initialEntries: [busca.get('url') ?? '/caixa'] },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
