// Só para testes (Vitest): os wrappers de @/lib/rpc que a venda usa, respondidos pelo servidor em memória.
//   vi.mock('@/lib/rpc', async (original) => ({ ...(await original()), ...(await import('../D04/rpc-falso')).rpcFalso(() => estado.srv) }))
import { ErroRpc } from '@/lib/rpc'
import { ErroFalso, type ServidorFalso } from './servidor-falso'

type Args = Record<string, unknown>

export function rpcFalso(srv: () => ServidorFalso) {
  const r =
    <R>(fn: (a: Args) => R) =>
    async (a: Args = {}): Promise<R> => {
      try {
        return fn(a)
      } catch (e) {
        if (e instanceof ErroFalso) throw new ErroRpc(e.codigo, e.message, e.detalhe)
        throw e
      }
    }
  return {
    vendasAbertas: r((a) => srv().vendasAbertas(String(a.p_terminal_id), a.p_tipo as 'dav')),
    vendaDetalhe: r((a) => srv().detalhe(String(a.p_venda_id))),
    preVisualizarCupom: r((a) => srv().detalhe(String(a.p_venda_id))),
    abrirVenda: r((a) => srv().abrirVenda(String(a.p_terminal_id), a.p_tipo as 'dav')),
    buscarProdutos: r((a) => srv().buscar(String(a.p_texto))),
    lancarItem: r((a) => srv().lancar(String(a.p_venda_id), String(a.p_produto_id), Number(a.p_quantidade ?? 1))),
    cancelarItem: r((a) => srv().cancelarItem(String(a.p_item_id))),
    cancelarVendaAberta: r((a) => srv().cancelarCupom(String(a.p_venda_id))),
    formasPagamentoCaixa: r((a) => srv().formas((a.p_cliente_id as string) ?? null)),
    finalizarVenda: r((a) =>
      srv().finalizar(
        String(a.p_venda_id),
        a.p_pagamentos as { forma_id: string; valor: number }[],
        Number(a.p_desconto ?? 0),
        Number(a.p_acrescimo ?? 0),
        (a.p_token_desconto as string) ?? null,
        (a.p_token_prazo as string) ?? null,
        (a.p_prazo as { parcelas?: number; primeiro_vencimento?: string } | null) ?? null,
      ),
    ),
    hoje: r(() => srv().hoje()),
    alterarPrecoItem: r((a) => srv().alterarPreco(String(a.p_item_id), Number(a.p_preco_unitario), (a.p_token as string) ?? null)),
    definirObservacaoVenda: r((a) => srv().definirObservacao(String(a.p_venda_id), String(a.p_observacao ?? ''))),
    autorizadores: r(() => srv().autorizadores()),
    autorizar: r((a) => srv().autorizar(String(a.p_acao), String(a.p_autorizador_id), String(a.p_senha))),
  }
}
