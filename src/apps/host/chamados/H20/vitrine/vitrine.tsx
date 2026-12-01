// Vitrine da H20 (só desenvolvimento): moldura real do HOST, H20 de verdade, sessão falsa e fonte em memória.
//   ?perfil=operador_caixa | supervisor_caixa  muda quem está logado (e para quem pode abrir chamado)
//   ?vazio=1  sem chamados   ?falha=1  o servidor não responde
import '@/ui/estilos.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type { RotaTela } from '@/app/tipos'
import { criarSessaoTeste, definirSessaoTeste, LOJA_PNZ } from '@/lib/sessao/testes'
import { MolduraHost } from '@/apps/host/_moldura/moldura'
import { MENU } from '@/apps/host/_moldura/menu'
import { usarFonteH20 } from '../fonte'
import { AGORA_EXEMPLO, criarFonteMemoriaH20 } from '../memoria'
import rotaH20 from '../rota'

const busca = new URLSearchParams(location.search)
const perfil = (busca.get('perfil') ?? 'administrador') as 'administrador' | 'supervisor_caixa' | 'operador_caixa'
const EU = { administrador: { id: 'u-lucas', nome: 'Lucas' }, supervisor_caixa: { id: 'u-carla', nome: 'Carla' }, operador_caixa: { id: 'u-ana', nome: 'Ana' } }[perfil]

const fonte = criarFonteMemoriaH20({
  eu: EU.nome,
  atraso: 80,
  falhaCarregar: busca.get('falha') === '1',
  ...(busca.get('vazio') === '1' ? { abertos: [], concluidos: [] } : {}),
})
usarFonteH20(fonte)
;(window as unknown as { fonteH20: unknown }).fonteH20 = fonte

const outras: RotaTela[] = MENU.flatMap((g) => g.itens)
  .filter((i) => !i.codigos.includes('H20'))
  .map((i, n) => ({
    codigo: i.codigos[0] ?? `X${n}`,
    app: 'host' as const,
    caminho: `exemplo-${n}`,
    titulo: i.titulos?.[0] ?? i.rotulo,
    Componente: () => <h1 className="text-pagina font-medium">{i.rotulo}</h1>,
  }))
const telas: RotaTela[] = [rotaH20, ...outras]

const base = criarSessaoTeste({ nome: EU.nome, perfil, permissoes: ['host.acessar', 'chamados.usar'], loja: LOJA_PNZ, lojas: [LOJA_PNZ], agoraServidor: AGORA_EXEMPLO })
definirSessaoTeste({ ...base, usuario: { ...base.usuario, id: EU.id } })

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
  { initialEntries: ['/host/chamados'] },
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={roteador} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
