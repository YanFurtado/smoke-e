// Leituras e gravações da H14, todas pelo contrato do banco (src/lib/rpc).
import {
  alterarLimitePrazo,
  autorizadores,
  autorizar,
  contasReceberLista,
  extratoCliente,
  parcelasCliente,
  recibosCliente,
  simularBaixa,
  type ExtratoCliente,
} from '@/lib/rpc'
import { FILTROS_PARCELAS, lerParcela, num, type FiltroParcelas, type Parcela, type ReciboLinha } from './regras'

export interface ResumoPrazo {
  limite: number
  em_aberto: number
  vencido: number
  bloqueado: boolean
  /** Contas a receber da loja não trouxe o cliente (sem parcela nesta loja e sem limite). */
  semLinha: boolean
}

export async function carregarExtrato(clienteId: string): Promise<ExtratoCliente> {
  const e = await extratoCliente({ p_cliente_id: clienteId })
  return { ...e, compras: e.compras ?? [], total_hoje: num(e.total_hoje) }
}

/**
 * Limite, em aberto e vencido do cliente como a H13 mostra (contas_receber_lista da loja, principal em aberto).
 * O contrato não tem leitura da ficha a prazo por cliente com financeiro.receber_ver (ficha_cliente pede
 * clientes.ver e não traz o valor vencido): procura o cliente na lista pela busca e fica com a linha dele.
 * Pedido ao pdv-banco no relatório (ficha_prazo).
 */
export async function carregarResumo(lojaId: string, extrato: ExtratoCliente): Promise<ResumoPrazo> {
  const c = extrato.cliente
  const busca = (c.documento ?? '').replace(/\D/g, '') || (c.telefone ?? '').replace(/\D/g, '') || c.nome
  const linhas = await contasReceberLista({ p_loja_id: lojaId, p_filtro: 'todos', p_busca: busca })
  const l = (linhas ?? []).find((x) => x.cliente_id === c.id)
  if (!l) return { limite: num(c.limite), em_aberto: 0, vencido: 0, bloqueado: !!c.bloqueado, semLinha: true }
  return { limite: num(l.limite), em_aberto: num(l.em_aberto), vencido: num(l.vencido), bloqueado: l.situacao === 'bloqueado', semLinha: false }
}

/** As quatro listas de parcelas (Em aberto, Vencidas, Quitadas, Todas), em paralelo. */
export async function carregarParcelas(clienteId: string): Promise<Record<FiltroParcelas, Parcela[]>> {
  const listas = await Promise.all(FILTROS_PARCELAS.map((f) => parcelasCliente({ p_cliente_id: clienteId, p_filtro: f.id })))
  return Object.fromEntries(FILTROS_PARCELAS.map((f, i) => [f.id, (listas[i] ?? []).map(lerParcela)])) as Record<FiltroParcelas, Parcela[]>
}

export async function carregarRecibos(clienteId: string): Promise<ReciboLinha[]> {
  return ((await recibosCliente({ p_cliente_id: clienteId })) ?? []).map((r) => ({ ...r, valor_pago: num(r.valor_pago) }))
}

/** Total de hoje das parcelas marcadas (multa e juros pelo banco). */
export async function totalHoje(tituloIds: string[]): Promise<number> {
  const s = await simularBaixa({ p_titulo_ids: tituloIds })
  return num(s.total_devido)
}

export async function salvarLimite(clienteId: string, limite: number, bloqueado: boolean, token: string | null): Promise<string | null> {
  const aviso = await alterarLimitePrazo({ p_cliente_id: clienteId, p_limite: limite, p_bloqueado: bloqueado, ...(token ? { p_token: token } : {}) })
  return aviso || null
}

export async function quemAutoriza(acao: string, lojaId?: string) {
  return (await autorizadores({ p_acao: acao, ...(lojaId ? { p_loja_id: lojaId } : {}) })) ?? []
}

export async function pedirToken(acao: string, autorizadorId: string, senha: string, motivo: string): Promise<string> {
  return await autorizar({ p_acao: acao, p_autorizador_id: autorizadorId, p_senha: senha, p_motivo: motivo })
}
