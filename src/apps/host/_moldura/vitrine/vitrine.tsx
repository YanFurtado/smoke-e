// Vitrine da moldura do HOST (só desenvolvimento, fora do build): a moldura de verdade com uma tela de
// exemplo para cada item do menu e uma sessão falsa. Serve para conferir e capturar o menu cheio antes
// de as telas da Onda 1 existirem.
//
//   /src/apps/host/_moldura/vitrine/index.html?url=/host/caixas
//   ...&permissoes=host.acessar,vitrine.h03,vitrine.h04     (sem isto: administrador principal, vê tudo)
//   ...&lojas=2                                            (quem vê as duas lojas)
import '@/ui/estilos.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type { RotaTela } from '@/app/tipos'
import { definirSessaoTeste, LOJA_LEM, LOJA_PNZ } from '@/lib/sessao/testes'
import { MolduraHost } from '../moldura'
import { MENU } from '../menu'

const CAMINHOS: Record<string, string> = {
  Início: '',
  Caixas: 'caixas',
  Clientes: 'clientes',
  Estoque: 'estoque',
  'Contas a receber': 'financeiro/receber',
  'Contas a pagar': 'financeiro/pagar',
  Relatórios: 'relatorios',
  Chamados: 'chamados',
  Fornecedores: 'fornecedores',
  'Formas de pagamento': 'formas-de-pagamento',
  Usuários: 'usuarios',
  Configurações: 'configuracoes',
  Fiscal: 'fiscal',
  Integrações: 'integracoes',
}

function TelaExemplo({ titulo }: { titulo: string }) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-pagina-celular font-medium tablet:text-pagina">{titulo}</h1>
        <p className="mt-1 text-celula text-secundario">Segunda, 30 de novembro de 2026 · Loja PNZ</p>
      </div>
      <div className="flex h-64 items-center justify-center rounded-cartao border border-dashed border-linha-forte bg-cartao text-celula text-apagado">
        Conteúdo da tela
      </div>
    </div>
  )
}

const telas: RotaTela[] = MENU.flatMap((g) =>
  g.itens.map((item): RotaTela => {
    const caminho = CAMINHOS[item.rotulo] ?? item.rotulo.toLowerCase()
    return {
      codigo: item.codigos[0] ?? `X-${caminho.replace(/\W+/g, '-')}`,
      app: 'host',
      caminho,
      titulo: item.titulos?.[0] ?? item.rotulo,
      // Permissão de exemplo: o código da tela em minúsculas (a vitrine não usa as chaves reais).
      permissao: `vitrine.${(item.codigos[0] ?? 'x').toLowerCase()}`,
      Componente: () => <TelaExemplo titulo={item.rotulo} />,
    }
  }),
)

const busca = new URLSearchParams(location.search)
const permissoes = busca.get('permissoes')
definirSessaoTeste({
  nome: 'Lucas',
  perfil: 'administrador',
  principal: !permissoes,
  permissoes: permissoes ? permissoes.split(',') : [],
  loja: LOJA_PNZ,
  lojas: busca.get('lojas') === '2' ? [LOJA_PNZ, LOJA_LEM] : [LOJA_PNZ],
})

const roteador = createMemoryRouter(
  [
    {
      path: '/host',
      element: <MolduraHost telas={telas} />,
      children: telas.map((t) => ({
        ...(t.caminho === '' ? { index: true } : { path: t.caminho }),
        element: <t.Componente />,
        handle: { codigo: t.codigo, titulo: t.titulo, permissao: t.permissao },
      })),
    },
    { path: '/host/entrar', element: <p className="p-6">Aqui abriria o H01 Entrar</p> },
    { path: '*', element: <p className="p-6">Fora da vitrine</p> },
  ],
  { initialEntries: [busca.get('url') ?? '/host'] },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
