// Vitrine da H02 (só desenvolvimento): moldura real do HOST, H02 de verdade, sessão falsa e fonte em memória
// com os números do desenho. Nada vai ao banco. Usada pelo H02.e2e.ts.
//   ?semEstoque=1  usuário sem estoque.ver (some Etiquetas e Para repor)
//   ?semCaixas=1   usuário sem host.caixas (Caixas abertos sem os terminais)
import '@/ui/estilos.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type { RotaTela } from '@/app/tipos'
import { definirSessaoTeste, LOJA_PNZ, PERFIS_TESTE } from '@/lib/sessao/testes'
import { MolduraHost } from '@/apps/host/_moldura/moldura'
import { MENU } from '@/apps/host/_moldura/menu'
import { usarFonteH02 } from '../fonte'
import { criarFonteMemoriaH02 } from '../memoria'
import rotaH02 from '../rota'

const busca = new URLSearchParams(location.search)
const semEstoque = busca.get('semEstoque') === '1'
const semCaixas = busca.get('semCaixas') === '1'
const fonte = criarFonteMemoriaH02({ semEstoque, semCaixas, atraso: 80 })
usarFonteH02(fonte)
;(window as unknown as { fonteH02: unknown }).fonteH02 = fonte

const outras: RotaTela[] = MENU.flatMap((g) => g.itens)
  .filter((i) => !i.codigos.includes('H02'))
  .map((i, n) => ({
    codigo: i.codigos[0] ?? `X${n}`,
    app: 'host' as const,
    caminho: `exemplo-${n}`,
    titulo: i.titulos?.[0] ?? i.rotulo,
    Componente: () => <h1 className="text-pagina font-medium">{i.rotulo}</h1>,
  }))
const telas: RotaTela[] = [rotaH02, ...outras]

const permissoes = ['host.acessar', 'host.inicio', 'chamados.usar']
if (!semEstoque) permissoes.push('estoque.ver')
if (!semCaixas) permissoes.push('host.caixas')
definirSessaoTeste({ nome: 'Lucas', perfil: { ...PERFIS_TESTE.gerente, id: 'perfil-vitrine' }, permissoes, loja: LOJA_PNZ, lojas: [LOJA_PNZ] })

const roteador = createMemoryRouter(
  [
    {
      path: '/host',
      element: <MolduraHost telas={telas} />,
      children: telas.map((t) => ({
        ...(t.caminho === '' ? { index: true } : { path: t.caminho }),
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
  { initialEntries: ['/host'] },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
