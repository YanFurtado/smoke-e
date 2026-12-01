// Vitrine da H22 (só desenvolvimento): moldura real do HOST, H22 de verdade, sessão falsa e fonte em memória.
//   ?pedeSenha=1  gravar pede a senha do administrador (Lucas, 1234)   ?falha=1  o servidor não responde
import '@/ui/estilos.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type { RotaTela } from '@/app/tipos'
import { definirSessaoTeste, LOJA_PNZ, PERFIS_TESTE } from '@/lib/sessao/testes'
import { MolduraHost } from '@/apps/host/_moldura/moldura'
import { MENU } from '@/apps/host/_moldura/menu'
import { usarFonteH22 } from '../fonte'
import { AGORA_EXEMPLO, criarFonteMemoriaH22 } from '../memoria'
import rotaH22 from '../rota'

const busca = new URLSearchParams(location.search)
const fonte = criarFonteMemoriaH22({ atraso: 80, pedeSenha: busca.get('pedeSenha') === '1', falhaCarregar: busca.get('falha') === '1' })
usarFonteH22(fonte)
;(window as unknown as { fonteH22: unknown }).fonteH22 = fonte

const outras: RotaTela[] = MENU.flatMap((g) => g.itens)
  .filter((i) => !i.codigos.includes('H22'))
  .map((i, n) => ({
    codigo: i.codigos[0] ?? `X${n}`,
    app: 'host' as const,
    caminho: `exemplo-${n}`,
    titulo: i.titulos?.[0] ?? i.rotulo,
    Componente: () => <h1 className="text-pagina font-medium">{i.rotulo}</h1>,
  }))
const telas: RotaTela[] = [rotaH22, ...outras]

definirSessaoTeste({
  nome: 'Lucas',
  perfil: { ...PERFIS_TESTE.administrador, id: 'perfil-vitrine' },
  permissoes: ['host.acessar', 'integracoes.editar'],
  loja: LOJA_PNZ,
  lojas: [LOJA_PNZ],
  agoraServidor: AGORA_EXEMPLO,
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
  { initialEntries: ['/host/integracoes'] },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
