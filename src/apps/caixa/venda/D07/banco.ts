// D07 · o que a tela de pagamento pede ao banco (um lugar só, para os testes trocarem).
//   formas_pagamento_caixa  formas ativas da loja; Crédito do cliente só com cliente com saldo; PRAZO se ligado
//   finalizar_venda         tudo numa transação (troco, saldo, desconto com token, estoque, número, títulos)
//   autorizadores/autorizar senha do supervisor (D09) para o desconto acima do limite
//   venda_detalhe           cupom DAV impresso depois de finalizar
import {
  autorizadores,
  autorizar,
  finalizarVenda,
  formasPagamentoCaixa,
  vendaDetalhe,
  type FinalizarVenda,
  type VendaDetalhe,
} from '@/lib/rpc'
import type { FormaCaixa } from './calculo'

export type { FinalizarVenda, VendaDetalhe }

export async function lerFormas(lojaId: string, clienteId: string | null): Promise<FormaCaixa[]> {
  const r = await formasPagamentoCaixa({ p_loja_id: lojaId, ...(clienteId ? { p_cliente_id: clienteId } : {}) })
  return (r ?? []).map((f) => ({ id: f.id, nome: f.nome, tipo: f.tipo, aceita_troco: f.aceita_troco, saldo_cliente: Number(f.saldo_cliente ?? 0) }))
}

export interface PedidoFinalizar {
  vendaId: string
  pagamentos: { forma_id: string; valor: number }[]
  desconto: number
  acrescimo: number
  tokenDesconto?: string | null
}

export function finalizar(p: PedidoFinalizar): Promise<FinalizarVenda> {
  return finalizarVenda({
    p_venda_id: p.vendaId,
    p_pagamentos: p.pagamentos,
    p_desconto: p.desconto,
    p_acrescimo: p.acrescimo,
    ...(p.tokenDesconto ? { p_token_desconto: p.tokenDesconto } : {}),
  })
}

export async function quemAutoriza(acao: string, lojaId: string | null) {
  const r = await autorizadores({ p_acao: acao, ...(lojaId ? { p_loja_id: lojaId } : {}) })
  return (r ?? []).map((a) => ({ usuario: a.id, nome: a.nome, perfil: a.perfil }))
}

export function pedirToken(acao: string, autorizadorId: string, senha: string, motivo: string): Promise<string> {
  return autorizar({ p_acao: acao, p_autorizador_id: autorizadorId, p_senha: senha, p_motivo: motivo })
}

export function lerVenda(vendaId: string): Promise<VendaDetalhe> {
  return vendaDetalhe({ p_venda_id: vendaId })
}
