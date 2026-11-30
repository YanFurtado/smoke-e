// Vitrine da H19 (só desenvolvimento, fora do build): a moldura real do HOST com a H19 de verdade, sessão
// falsa do administrador principal e a fonte em memória (nada vai ao banco). Usada pelo H19.e2e.ts.
//
//   /src/apps/host/acesso/H19/vitrine/index.html
//   ?pedeSenha=1     quem está logado não tem usuarios.gerenciar: gravar pede a senha do administrador (Lucas, 1234)
//   ?senhaPronta=1   definir_senha_usuario já grava (hoje o banco responde nao_implementado)
//   ?contaPronta=1   a função de borda usuarios-admin já existe
import '@/ui/estilos.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type { RotaTela } from '@/app/tipos'
import { definirSessaoTeste, LOJA_LEM, LOJA_PNZ, PERFIS_TESTE } from '@/lib/sessao/testes'
import { MolduraHost } from '@/apps/host/_moldura/moldura'
import { MENU } from '@/apps/host/_moldura/menu'
import { usarFonteH19 } from '../fonte'
import { criarFonteMemoria } from '../memoria'
import rotaH19 from '../rota'

const busca = new URLSearchParams(location.search)
const fonte = criarFonteMemoria({
  pedeSenha: busca.get('pedeSenha') === '1',
  senhaPronta: busca.get('senhaPronta') === '1',
  contaPronta: busca.get('contaPronta') === '1',
  atraso: 120,
})
usarFonteH19(fonte)
;(window as unknown as { fonteH19: unknown }).fonteH19 = fonte

function Exemplo({ titulo }: { titulo: string }) {
  return <h1 className="text-pagina-celular font-medium tablet:text-pagina">{titulo}</h1>
}

// O resto do menu com telas de exemplo, para o menu lateral ficar como no desenho.
const outras: RotaTela[] = MENU.flatMap((g) => g.itens)
  .filter((i) => !i.codigos.includes('H19'))
  .map((i, n) => ({
    codigo: i.codigos[0] ?? `X${n}`,
    app: 'host' as const,
    caminho: `exemplo-${n}`,
    titulo: i.titulos?.[0] ?? i.rotulo,
    Componente: () => <Exemplo titulo={i.rotulo} />,
  }))
const telas: RotaTela[] = [rotaH19, ...outras]

const pedeSenha = busca.get('pedeSenha') === '1'
definirSessaoTeste({
  nome: pedeSenha ? 'Marcos' : 'Lucas',
  // id de perfil próprio: gravar um perfil da fonte em memória não recarrega a sessão (iria ao banco).
  perfil: { ...PERFIS_TESTE[pedeSenha ? 'gerente' : 'administrador'], id: 'perfil-da-vitrine' },
  principal: !pedeSenha,
  // Com pedeSenha a tela fica visível (para o roteiro), mas o banco em memória recusa sem token.
  permissoes: ['host.acessar', 'usuarios.gerenciar'],
  loja: LOJA_PNZ,
  lojas: [LOJA_PNZ, LOJA_LEM],
})

const roteador = createMemoryRouter(
  [
    {
      path: '/host',
      element: <MolduraHost telas={telas} />,
      children: telas.map((t) => ({
        path: t.caminho,
        element: (
          <React.Suspense fallback={null}>
            <t.Componente />
          </React.Suspense>
        ),
        handle: { codigo: t.codigo, titulo: t.titulo, permissao: t.permissao },
      })),
    },
    { path: '*', element: <p className="p-6">Fora da vitrine</p> },
  ],
  { initialEntries: ['/host/usuarios'] },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
