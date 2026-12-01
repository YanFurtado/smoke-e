// D18 · o que a Troca pede ao banco (um lugar só, para os testes trocarem).
//   configuracoes            regras de Configurações › Troca e devolução (leitura liberada pela RLS)
//   vendas_emitidas          acha o DAV pelo número do ticket (T + número da venda)
//   venda_detalhe            cliente, data, preço de tabela dos itens e parcelas a prazo
//   itens_para_troca         quanto de cada item ainda pode trocar e o valor pago de fato por unidade
//   abrir_venda              venda aberta que recebe o crédito, quando a janela abre fora da tela de venda
//   registrar_troca          P11: itens devolvidos viram crédito de troca na venda aberta (senha e ticket conforme as regras)
//   desfazer_troca           F6 sem produto novo: produtos saem da frente de novo e o crédito some
import { abrirVenda, definirClienteVenda, desfazerTroca, itensParaTroca, registrarTroca, vendaDetalhe, vendasEmitidas, type VendaDetalhe } from '@/lib/rpc'

export type { VendaDetalhe }

export interface RegrasTroca {
  prazoDias: number
  exigeTicket: boolean
  pedeSenha: boolean
  voltaEstoque: boolean
  sobraViraCredito: boolean
}

const REGRAS_PADRAO: RegrasTroca = { prazoDias: 30, exigeTicket: false, pedeSenha: false, voltaEstoque: true, sobraViraCredito: true }

export async function lerRegras(lojaId: string): Promise<RegrasTroca> {
  const { supabase } = await import('@/lib/supabase/cliente')
  const { data, error } = await supabase
    .from('configuracoes')
    .select('troca_prazo_dias, troca_exige_ticket, troca_pede_senha, troca_volta_estoque, sobra_troca_vira_credito')
    .eq('loja_id', lojaId)
    .maybeSingle()
  if (error) throw error
  if (!data) return REGRAS_PADRAO
  return {
    prazoDias: data.troca_prazo_dias,
    exigeTicket: data.troca_exige_ticket,
    pedeSenha: data.troca_pede_senha,
    voltaEstoque: data.troca_volta_estoque,
    sobraViraCredito: data.sobra_troca_vira_credito,
  }
}

export interface VendaAchada {
  id: string
  numero: number
  situacao: string
}

/** O banco compara a busca com o número da venda como texto (sem zeros à esquerda); a lista não tem limite de data. */
export async function acharDavPorNumero(lojaId: string, numero: number): Promise<VendaAchada | null> {
  const linhas = await vendasEmitidas({ p_loja_id: lojaId, p_tipo: 'dav', p_de: '2000-01-01', p_filtro: 'todos', p_busca: String(numero) })
  const l = (linhas ?? []).find((x) => Number(x.numero) === numero)
  return l ? { id: l.id, numero: Number(l.numero), situacao: l.situacao } : null
}

export function lerVenda(vendaId: string): Promise<VendaDetalhe> {
  return vendaDetalhe({ p_venda_id: vendaId })
}

export interface ItemTrocavel {
  itemId: string
  produtoId: string
  descricao: string
  vendida: number
  jaDevolvida: number
  disponivel: number
  /** Valor pago de fato por unidade (desconto da venda já aplicado). */
  valorUnitario: number
}

export async function lerItens(vendaId: string): Promise<ItemTrocavel[]> {
  const linhas = (await itensParaTroca({ p_venda_id: vendaId })) ?? []
  return linhas.map((l) => ({
    itemId: l.venda_item_id,
    produtoId: l.produto_id,
    descricao: l.descricao,
    vendida: Number(l.vendida),
    jaDevolvida: Number(l.ja_devolvida),
    disponivel: Number(l.disponivel),
    valorUnitario: Number(l.valor_unitario),
  }))
}

/** Venda aberta do terminal (a vazia, ou uma nova) para receber o crédito quando a janela não vem da tela de venda. */
export function abrirVendaDoTerminal(terminalId: string): Promise<string> {
  return abrirVenda({ p_terminal_id: terminalId, p_tipo: 'dav' })
}

export function colocarClienteNaVenda(vendaId: string, clienteId: string): Promise<unknown> {
  return definirClienteVenda({ p_venda_id: vendaId, p_cliente_id: clienteId })
}

/**
 * Idempotência no banco: o pdv-banco vai aceitar `p_uuid_local` em registrar_troca (repetir o mesmo uuid devolve a troca
 * já gravada, sem creditar de novo). Enquanto a RPC não tem o parâmetro, não se manda (a RPC recusaria o nome): vire para
 * true quando a migração entrar e o `tipos.ts` ganhar `p_uuid_local`.
 */
export const IDEMPOTENCIA_NO_BANCO = false

export interface PedidoTroca {
  origemId: string
  destinoId: string
  itens: { itemId: string; quantidade: number }[]
  ticket?: string
  token?: string | null
  /** Mesmo valor em todas as tentativas da mesma troca. */
  uuidLocal?: string
}

/** Argumentos de registrar_troca; `p_uuid_local` só quando o banco já aceita. */
export function argsDaTroca(d: PedidoTroca, comUuid = IDEMPOTENCIA_NO_BANCO) {
  return {
    p_venda_origem_id: d.origemId,
    p_venda_destino_id: d.destinoId,
    p_itens: d.itens.map((i) => ({ venda_item_id: i.itemId, quantidade: i.quantidade })),
    ...(d.ticket ? { p_ticket: d.ticket } : {}),
    ...(d.token ? { p_token: d.token } : {}),
    ...(comUuid && d.uuidLocal ? { p_uuid_local: d.uuidLocal } : {}),
  }
}

export function trocar(d: PedidoTroca): Promise<string> {
  return registrarTroca(argsDaTroca(d) as Parameters<typeof registrarTroca>[0])
}

export interface TrocaAberta {
  id: string
  numero: number
  valorCredito: number
}

/** Trocas ainda não usadas cujo crédito está na venda aberta (o F6 sem produto novo oferece desfazer). */
export async function trocasAbertasDaVenda(vendaId: string): Promise<TrocaAberta[]> {
  const { supabase } = await import('@/lib/supabase/cliente')
  const { data, error } = await supabase.from('trocas').select('id, numero, valor_credito').eq('venda_destino_id', vendaId).eq('situacao', 'aberta').order('criado_em')
  if (error) throw error
  return (data ?? []).map((t) => ({ id: t.id, numero: Number(t.numero), valorCredito: Number(t.valor_credito) }))
}

export function desfazer(trocaId: string): Promise<void> {
  return desfazerTroca({ p_troca_id: trocaId }) as Promise<void>
}
