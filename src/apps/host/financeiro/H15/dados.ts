// Leituras e gravação da H15, todas pelo contrato do banco (src/lib/rpc). Nenhum valor de dinheiro é calculado aqui.
import { darBaixa, extratoCliente, formasPagamentoCaixa, parcelasCliente, recibo, simularBaixa, type SimulacaoBaixa } from '@/lib/rpc'
import { lerParcela, type Parcela } from '../H14/regras'
import { formasDaBaixa, lerSimulacao, type FormaBaixa } from './regras'

export interface DadosBaixa {
  cliente: { id: string; nome: string }
  /** Data e hora do servidor (a baixa é sempre hoje). */
  agora: string
  /** As parcelas pedidas que ainda estão em aberto, da mais antiga para a mais nova. */
  parcelas: Parcela[]
  /** Quantas das pedidas já não estão em aberto (paga em outro terminal, por exemplo). */
  fora: number
  formas: FormaBaixa[]
}

export async function carregarBaixa(clienteId: string, lojaId: string, tituloIds: string[]): Promise<DadosBaixa> {
  const [extrato, abertas, formas] = await Promise.all([
    extratoCliente({ p_cliente_id: clienteId }),
    parcelasCliente({ p_cliente_id: clienteId, p_filtro: 'aberto' }),
    formasPagamentoCaixa({ p_loja_id: lojaId }),
  ])
  const parcelas = (abertas ?? []).map(lerParcela).filter((p) => tituloIds.includes(p.titulo_id))
  return {
    cliente: { id: clienteId, nome: extrato.cliente?.nome ?? 'Cliente' },
    agora: String(extrato.agora),
    parcelas,
    fora: tituloIds.length - parcelas.length,
    formas: formasDaBaixa(formas ?? []),
  }
}

export interface PedidoSimulacao {
  tituloIds: string[]
  /** Sem valor, o banco usa o total devido. */
  valorPago?: number
  desconto: number
  dispensar: boolean
}

/** Multa, juros, total devido, como fica cada parcela e quanto sobra em aberto, calculados pelo banco. */
export async function simular(p: PedidoSimulacao): Promise<SimulacaoBaixa> {
  const s = await simularBaixa({
    p_titulo_ids: p.tituloIds,
    ...(p.valorPago != null ? { p_valor_pago: p.valorPago } : {}),
    p_desconto: p.desconto,
    p_dispensar: p.dispensar,
  })
  return lerSimulacao(s)
}

export interface PedidoBaixa {
  tituloIds: string[]
  valorPago: number
  desconto: number
  dispensar: boolean
  pagamentos: { forma_id: string; valor: number }[]
  token: string | null
}

/** Dá a baixa (hoje). Devolve o id do recibo e o número dele. */
export async function confirmarBaixa(p: PedidoBaixa): Promise<{ reciboId: string; numero: number | null }> {
  const reciboId = await darBaixa({
    p_titulo_ids: p.tituloIds,
    p_valor_pago: p.valorPago,
    p_pagamentos: p.pagamentos,
    p_desconto: p.desconto,
    p_dispensar_multa_juros: p.dispensar,
    ...(p.token ? { p_token: p.token } : {}),
  })
  // A baixa já está gravada: se a leitura do número falhar, a tela segue sem o número.
  const numero = await recibo({ p_recibo_id: reciboId }).then((r) => r.numero, () => null)
  return { reciboId, numero }
}
