/*
  Ajudas dos testes Vitest das telas dos donos (só entram em arquivos *.test.tsx).

    vi.mock('@/lib/rpc', async (original) => ({ ...(await original<object>()), ...rpcDonosExemplo() }))   // respostas de exemplo
    vi.mock('../_comum/tempoReal', () => ({ assinarPedidos: () => () => undefined }))                    // sem Realtime
    vi.mock('../_comum/useAgora', () => ({ useAgora: () => '2026-11-30T10:00:00-03:00' }))               // "hoje" fixo

    montarDonos(<Tela />, { url: '/loja/donos/visao-geral' })        // logado como dono, dentro da moldura da loja
    montarDonos(<Tela />, { permissoes: ['loja.pedidos'] })          // só pedidos
    montarDonos(<Tela />, { logado: false })                         // anônimo
*/
import type { ReactElement } from 'react'
import type { RouteObject } from 'react-router-dom'
import { renderComRoteador } from '@testes/unit/utilitarios/render'
import { LOJA_LEM, LOJA_PNZ, definirSessaoTeste } from '@/lib/sessao/testes'
import { ProvedorLoja } from '../../_moldura/contexto'

export interface OpcoesMontarDonos {
  url: string
  /** Padrão de rota da tela (padrão: a parte da URL antes do ?). */
  caminho?: string
  permissoes?: string[]
  logado?: boolean
  nome?: string
  /** Uma loja só (gerente de uma loja). */
  umaLoja?: boolean
  rotas?: RouteObject[]
}

export function montarDonos(tela: ReactElement, o: OpcoesMontarDonos) {
  if (o.logado === false) definirSessaoTeste({ situacao: 'anonimo' })
  else
    definirSessaoTeste({
      nome: o.nome ?? 'Lucas',
      perfil: 'administrador',
      permissoes: o.permissoes ?? ['loja.painel', 'loja.pedidos', 'loja.equipe'],
      loja: LOJA_PNZ,
      lojas: o.umaLoja ? [LOJA_PNZ] : [LOJA_PNZ, LOJA_LEM],
    })
  return renderComRoteador(<ProvedorLoja>{tela}</ProvedorLoja>, {
    url: o.url,
    caminho: o.caminho ?? o.url.split(/[?#]/)[0],
    rotas: [{ path: '/loja/donos', element: <p>tela de entrar</p> }, { path: '/loja/pnz', element: <p>vitrine da PNZ</p> }, ...(o.rotas ?? [])],
  })
}
