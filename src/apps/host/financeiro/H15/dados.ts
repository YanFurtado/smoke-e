// Leituras e gravação da H15, todas pelo contrato do banco (src/lib/rpc). Nenhum valor de dinheiro é calculado aqui.
import { darBaixa, extratoCliente, formasPagamentoCaixa, parcelasCliente, recibo, recibosCliente, simularBaixa, type SimulacaoBaixa } from '@/lib/rpc'
import { lerParcela, lojasDasParcelas, type Parcela, type ReciboLinha } from '../H14/regras'
import { formasDaBaixa, lerSimulacao, type FormaBaixa } from './regras'

export interface DadosBaixa {
  cliente: { id: string; nome: string }
  /** Data e hora do servidor (a baixa é sempre hoje). */
  agora: string
  /** As parcelas pedidas que ainda estão em aberto e são da loja da sessão, da mais antiga para a mais nova. */
  parcelas: Parcela[]
  /** Quantas das pedidas já não estão em aberto (paga em outro terminal, por exemplo). */
  fora: number
  /** Parcelas pedidas que são de outra loja (a baixa vale para a loja da sessão) e quais lojas. */
  deOutraLoja: number
  outrasLojas: string[]
  formas: FormaBaixa[]
  /** Recibos do cliente (para saber, depois de um erro sem resposta, se apareceu um recibo novo). */
  recibos: ReciboLinha[]
}

export async function carregarBaixa(clienteId: string, lojaId: string, tituloIds: string[]): Promise<DadosBaixa> {
  const [extrato, abertas, formas, recibos] = await Promise.all([
    extratoCliente({ p_cliente_id: clienteId }),
    parcelasCliente({ p_cliente_id: clienteId, p_filtro: 'aberto' }),
    formasPagamentoCaixa({ p_loja_id: lojaId }),
    recibosCliente({ p_cliente_id: clienteId }),
  ])
  const pedidas = (abertas ?? []).map(lerParcela).filter((p) => tituloIds.includes(p.titulo_id))
  const lojas = lojasDasParcelas(pedidas, lojaId)
  const parcelas = pedidas.filter((p) => !lojas.deOutraLoja.has(p.titulo_id))
  return {
    cliente: { id: clienteId, nome: extrato.cliente?.nome ?? 'Cliente' },
    agora: String(extrato.agora),
    parcelas,
    fora: tituloIds.length - pedidas.length,
    deOutraLoja: lojas.deOutraLoja.size,
    outrasLojas: lojas.outrasLojas,
    formas: formasDaBaixa(formas ?? []),
    recibos: recibos ?? [],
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
  /** Senha de quem autoriza "Dispensar multa e juros" (financeiro.dispensar_juros). */
  tokenDispensa?: string | null
  /** Senha de quem autoriza desconto acima do limite (financeiro.desconto_baixa). Duas ações, duas senhas. */
  tokenDesconto?: string | null
  /** Recibo desfeito que esta baixa substitui (p_substitui_recibo_id): o recibo novo sai com "SUBSTITUI O RECIBO Nº X". */
  substituiReciboId?: string | null
  /** Uma por baixa aberta; a mesma em toda nova tentativa: o banco devolve o recibo já emitido em vez de baixar de novo. */
  chave: string
}

/** Argumentos do dar_baixa: cada token no parâmetro da sua ação e a chave de idempotência em p_uuid_local. */
export function montarArgsBaixa(p: PedidoBaixa): Parameters<typeof darBaixa>[0] {
  return {
    p_titulo_ids: p.tituloIds,
    p_valor_pago: p.valorPago,
    p_pagamentos: p.pagamentos,
    p_desconto: p.desconto,
    p_dispensar_multa_juros: p.dispensar,
    p_uuid_local: p.chave,
    ...(p.substituiReciboId ? { p_substitui_recibo_id: p.substituiReciboId } : {}),
    ...(p.tokenDispensa ? { p_token_dispensa: p.tokenDispensa } : {}),
    ...(p.tokenDesconto ? { p_token_desconto: p.tokenDesconto } : {}),
  }
}

/** Dá a baixa (hoje). Devolve o id do recibo e o número dele. */
export async function confirmarBaixa(p: PedidoBaixa): Promise<{ reciboId: string; numero: number | null }> {
  const reciboId = await darBaixa(montarArgsBaixa(p))
  // A baixa já está gravada: se a leitura do número falhar, a tela segue sem o número.
  const numero = await recibo({ p_recibo_id: reciboId }).then((r) => r.numero, () => null)
  return { reciboId, numero }
}

/** Número do recibo desfeito que a baixa substitui, só para o aviso da tela (null se não deu para ler). */
export async function numeroDoRecibo(reciboId: string): Promise<number | null> {
  return await recibo({ p_recibo_id: reciboId }).then((r) => r.numero, () => null)
}
