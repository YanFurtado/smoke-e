// D19 · o que a Devolução pede ao banco (um lugar só, para os testes trocarem).
//   configuracoes            prazo, senha e "volta ao estoque" de Configurações › Troca e devolução (leitura liberada pela RLS)
//   vendas_emitidas          acha o DAV de origem pelo número
//   venda_detalhe            cliente, pagamentos, parcelas a prazo e data limite
//   itens_para_troca         quanto de cada item ainda pode voltar e o valor pago de fato por unidade
//   registrar_devolucao      itens pelo valor pago de fato; prazo abate parcelas (a mais nova primeiro, P10); o resto volta em
//                            dinheiro, na forma ou em crédito do cliente. Grava operador e quem autorizou
import { registrarDevolucao } from '@/lib/rpc'

export { acharDavPorNumero, lerItens, lerVenda, type ItemTrocavel, type VendaAchada, type VendaDetalhe } from '../D18/banco'

export type ModoReembolso = 'escolher' | 'dinheiro' | 'credito_cliente' | 'forma_original'

export interface RegrasDevolucao {
  prazoDias: number
  pedeSenha: boolean
  voltaEstoque: boolean
  /** Configurações › Troca e devolução › Forma de reembolso: deixa escolher ou fixa uma. */
  formaReembolso: ModoReembolso
}

const MODOS: ModoReembolso[] = ['escolher', 'dinheiro', 'credito_cliente', 'forma_original']

export async function lerRegras(lojaId: string): Promise<RegrasDevolucao> {
  const { supabase } = await import('@/lib/supabase/cliente')
  const { data, error } = await supabase
    .from('configuracoes')
    .select('troca_prazo_dias, devolucao_pede_senha, troca_volta_estoque, devolucao_forma_reembolso')
    .eq('loja_id', lojaId)
    .maybeSingle()
  if (error) throw error
  if (!data) return { prazoDias: 30, pedeSenha: false, voltaEstoque: true, formaReembolso: 'escolher' }
  const modo = MODOS.includes(data.devolucao_forma_reembolso as ModoReembolso) ? (data.devolucao_forma_reembolso as ModoReembolso) : 'escolher'
  return { prazoDias: data.troca_prazo_dias, pedeSenha: data.devolucao_pede_senha, voltaEstoque: data.troca_volta_estoque, formaReembolso: modo }
}

export type FormaReembolso = 'dinheiro' | 'credito_cliente' | 'forma'

/**
 * O pdv-banco vai aceitar, em registrar_devolucao, `p_uuid_local` (repetir o mesmo uuid devolve a devolução já gravada, sem
 * abater nem reembolsar de novo) e `p_reembolso_esperado` (a RPC recusa se o reembolso que ela calcular for outro). Enquanto
 * os parâmetros não existem a RPC recusaria o nome: vire para true quando a migração entrar e o `tipos.ts` ganhar os dois.
 */
export const IDEMPOTENCIA_NO_BANCO = false
export const REEMBOLSO_ESPERADO_NO_BANCO = false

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
  /** Mesmo valor em todas as tentativas da mesma devolução. */
  uuidLocal?: string
  /** O que a tela previu que volta ao cliente: é só conferência, o banco calcula e decide. */
  reembolsoEsperado?: number
}

/** Argumentos de registrar_devolucao; os dois parâmetros novos só quando o banco já aceita. */
export function argsDaDevolucao(d: PedidoDevolucao, flags = { uuid: IDEMPOTENCIA_NO_BANCO, esperado: REEMBOLSO_ESPERADO_NO_BANCO }) {
  return {
    p_venda_id: d.vendaId,
    p_itens: d.itens.map((i) => ({ venda_item_id: i.itemId, quantidade: i.quantidade })),
    p_forma_reembolso: d.forma,
    ...(d.formaId ? { p_forma_id: d.formaId } : {}),
    ...(d.clienteId ? { p_cliente_id: d.clienteId } : {}),
    ...(d.terminalId ? { p_terminal_id: d.terminalId } : {}),
    ...(d.token ? { p_token: d.token } : {}),
    ...(flags.uuid && d.uuidLocal ? { p_uuid_local: d.uuidLocal } : {}),
    ...(flags.esperado && d.reembolsoEsperado != null ? { p_reembolso_esperado: d.reembolsoEsperado } : {}),
  }
}

/** Devolve o id da devolução. */
export function devolver(d: PedidoDevolucao): Promise<string> {
  return registrarDevolucao(argsDaDevolucao(d) as Parameters<typeof registrarDevolucao>[0])
}

export interface DevolucaoGravada {
  id: string
  numero: number
  valorTotal: number
  /** O que o banco abateu das parcelas a prazo. */
  abatido: number
  /** O que o banco mandou voltar ao cliente pela forma escolhida. */
  reembolsado: number
}

/** Devoluções gravadas da venda (leitura liberada pela RLS): é de onde sai o que o banco abateu e reembolsou de verdade. */
export async function lerDevolucoesDaVenda(vendaId: string): Promise<DevolucaoGravada[]> {
  const { supabase } = await import('@/lib/supabase/cliente')
  const { data, error } = await supabase.from('devolucoes').select('id, numero, valor_total, abatido_prazo, reembolsado').eq('venda_id', vendaId).order('criado_em')
  if (error) throw error
  return (data ?? []).map((d) => ({ id: d.id, numero: Number(d.numero), valorTotal: Number(d.valor_total), abatido: Number(d.abatido_prazo), reembolsado: Number(d.reembolsado) }))
}
