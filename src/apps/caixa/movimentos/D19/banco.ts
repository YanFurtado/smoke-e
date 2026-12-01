// D19 · o que a Devolução pede ao banco (um lugar só, para os testes trocarem).
//   configuracoes            prazo, senha e "volta ao estoque" de Configurações › Troca e devolução (leitura liberada pela RLS)
//   vendas_emitidas          acha o DAV de origem pelo número
//   venda_detalhe            cliente, pagamentos, parcelas a prazo e data limite
//   itens_para_troca         quanto de cada item ainda pode voltar e o valor pago de fato por unidade
//   registrar_devolucao      itens pelo valor pago de fato; prazo abate parcelas (a mais nova primeiro, P10); o resto volta em
//                            dinheiro, na forma ou em crédito do cliente. Grava operador e quem autorizou
import { registrarDevolucao } from '@/lib/rpc'

export { acharDavPorNumero, lerItens, lerVenda, type ItemTrocavel, type VendaAchada, type VendaDetalhe } from '../D18/banco'

export interface RegrasDevolucao {
  prazoDias: number
  pedeSenha: boolean
  voltaEstoque: boolean
}

export async function lerRegras(lojaId: string): Promise<RegrasDevolucao> {
  const { supabase } = await import('@/lib/supabase/cliente')
  const { data, error } = await supabase.from('configuracoes').select('troca_prazo_dias, devolucao_pede_senha, troca_volta_estoque').eq('loja_id', lojaId).maybeSingle()
  if (error) throw error
  return data ? { prazoDias: data.troca_prazo_dias, pedeSenha: data.devolucao_pede_senha, voltaEstoque: data.troca_volta_estoque } : { prazoDias: 30, pedeSenha: false, voltaEstoque: true }
}

export type FormaReembolso = 'dinheiro' | 'credito_cliente' | 'forma'

export interface PedidoDevolucao {
  vendaId: string
  itens: { itemId: string; quantidade: number }[]
  forma: FormaReembolso
  /** Só com forma = 'forma' (Pix, Débito…): a forma de pagamento que recebe de volta. */
  formaId?: string
  /** Crédito do cliente de venda sem cliente: o cliente cadastrado que recebe o crédito. */
  clienteId?: string
  /** Terminal deste aparelho: a devolução sai do caixa aberto dele. */
  terminalId?: string
  token?: string | null
}

/** Devolve o id da devolução. */
export function devolver(d: PedidoDevolucao): Promise<string> {
  return registrarDevolucao({
    p_venda_id: d.vendaId,
    p_itens: d.itens.map((i) => ({ venda_item_id: i.itemId, quantidade: i.quantidade })),
    p_forma_reembolso: d.forma,
    ...(d.formaId ? { p_forma_id: d.formaId } : {}),
    ...(d.clienteId ? { p_cliente_id: d.clienteId } : {}),
    ...(d.terminalId ? { p_terminal_id: d.terminalId } : {}),
    ...(d.token ? { p_token: d.token } : {}),
  })
}
