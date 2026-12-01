// Vitrine da H17 (só desenvolvimento): moldura real do HOST, H17 de verdade, sessão falsa e fonte em memória.
//   ?pedeSenha=1  gravar pede a senha do administrador (Lucas, 1234)
import '@/ui/estilos.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type { RotaTela } from '@/app/tipos'
import { definirSessaoTeste, LOJA_PNZ, PERFIS_TESTE } from '@/lib/sessao/testes'
import { MolduraHost } from '@/apps/host/_moldura/moldura'
import { MENU } from '@/apps/host/_moldura/menu'
import { usarFonteH17 } from '../fonte'
import { criarFonteMemoriaH17 } from '../memoria'
import rotaH17 from '../rota'

const busca = new URLSearchParams(location.search)
const fonte = criarFonteMemoriaH17({ pedeSenha: busca.get('pedeSenha') === '1', atraso: 80 })
usarFonteH17(fonte)
;(window as unknown as { fonteH17: unknown }).fonteH17 = fonte

const outras: RotaTela[] = MENU.flatMap((g) => g.itens)
  .filter((i) => !i.codigos.includes('H17'))
  .map((i, n) => ({
    codigo: i.codigos[0] ?? `X${n}`,
    app: 'host' as const,
    caminho: `exemplo-${n}`,
    titulo: i.titulos?.[0] ?? i.rotulo,
    Componente: () => <h1 className="text-pagina font-medium">{i.rotulo}</h1>,
  }))
const telas: RotaTela[] = [rotaH17, ...outras]

definirSessaoTeste({
  nome: 'Lucas',
  perfil: { ...PERFIS_TESTE.administrador, id: 'perfil-vitrine' },
  permissoes: ['host.acessar', 'config.formas_pagamento'],
  loja: LOJA_PNZ,
  lojas: [LOJA_PNZ],
  agoraServidor: '2026-11-30T10:00:00-03:00',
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
  { initialEntries: ['/host/formas-de-pagamento'] },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
