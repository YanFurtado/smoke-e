/*
  Para os testes de ponta a ponta das telas C02 a C07: deixa o colaborador "logado" (sessão do PIN no localStorage,
  com validade de 12 h a partir do carregamento da página) e responde às RPCs da área com os exemplos de
  exemplos.ts, sem ir ao banco. Chame antes do page.goto:

    import { prepararColaborador } from '../_comum/preparar-e2e'
    const rpc = await prepararColaborador(page)                       // Carla, PNZ
    const rpc = await prepararColaborador(page, { semDono: [PEDIDO_SEM_DONO] })
    await prepararColaborador(page, { sessao: false })                 // só as respostas, sem sessão

  Devolve a lista de chamadas de cada RPC (corpos enviados), para conferir os argumentos.
*/
import type { Page } from '@playwright/test'
import { simularRpc } from '@testes/e2e/utilitarios/teste'
import type { ColaboradorComissoes, ColaboradorInicio, PedidoSite } from '@/lib/rpc'
import type { LinhaEstoque } from './dados'
import { comissoesExemplo, ESTOQUE_EXEMPLO, ID_CARLA, inicioExemplo, PEDIDOS_EXEMPLO, TOKEN_EXEMPLO } from './exemplos'

export interface OpcoesColaborador {
  /** false: não grava a sessão (testa a guarda). Padrão: true. */
  sessao?: boolean
  sigla?: 'pnz' | 'lem'
  inicio?: Partial<ColaboradorInicio>
  pedidos?: PedidoSite[]
  semDono?: PedidoSite[]
  estoque?: LinhaEstoque[]
  comissoes?: ColaboradorComissoes
}

export async function prepararColaborador(page: Page, opcoes: OpcoesColaborador = {}) {
  const { sessao = true, sigla = 'pnz', inicio, pedidos = PEDIDOS_EXEMPLO, semDono = [], estoque = ESTOQUE_EXEMPLO, comissoes = comissoesExemplo() } = opcoes
  if (sessao) {
    await page.addInitScript(
      ([token, id, sigla]) => {
        localStorage.setItem(
          'smokehouse.colaborador.sessao',
          JSON.stringify({ token, expiraEm: new Date(Date.now() + 12 * 3600_000).toISOString(), id, nome: 'Carla', slug: 'carla', sigla }),
        )
      },
      [TOKEN_EXEMPLO, ID_CARLA, sigla] as const,
    )
  }
  const filtro = (corpo: unknown) => ((corpo ?? {}) as { p_filtro?: string }).p_filtro
  return {
    inicio: await simularRpc(page, 'colaborador_inicio', inicioExemplo({ pedidos_sem_dono: semDono.length, ...inicio })),
    pedidos: await simularRpc(page, 'colaborador_pedidos', (corpo) => (filtro(corpo) === 'sem_dono' ? semDono : pedidos)),
    estoque: await simularRpc(page, 'colaborador_estoque', estoque),
    comissoes: await simularRpc(page, 'colaborador_comissoes', comissoes),
    tarefa: await simularRpc(page, 'colaborador_tarefa', null),
    avancar: await simularRpc(page, 'colaborador_avancar_pedido', null),
    assumir: await simularRpc(page, 'colaborador_assumir_pedido', null),
    sair: await simularRpc(page, 'colaborador_sair', null),
  }
}
