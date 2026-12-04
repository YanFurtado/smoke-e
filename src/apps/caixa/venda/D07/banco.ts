// D07 · o que a tela de pagamento pede ao banco (um lugar só, para os testes trocarem).
//   formas_pagamento_caixa  formas ativas da loja; Crédito do cliente só com cliente com saldo; PRAZO se ligado
//   finalizar_venda         tudo numa transação (troco, saldo, desconto com token, estoque, número, títulos)
//   venda_detalhe           cupom DAV impresso depois de finalizar; e a conferência quando a resposta do finalizar se perde
//   configuracoes (leitura) "sobra da troca vira crédito"
import {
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
  /** Liberar PRAZO de cliente com parcela vencida (D08). */
  tokenPrazo?: string | null
  /** Parcelas e 1º vencimento ('AAAA-MM-DD') do pagamento PRAZO (D08). O banco confere limite, bloqueio, datas e divide o valor. */
  prazo?: { parcelas: number; primeiroVencimento: string } | null
}

export function finalizar(p: PedidoFinalizar): Promise<FinalizarVenda> {
  return finalizarVenda({
    p_venda_id: p.vendaId,
    p_pagamentos: p.pagamentos,
    p_desconto: p.desconto,
    p_acrescimo: p.acrescimo,
    ...(p.prazo ? { p_prazo: { parcelas: p.prazo.parcelas, primeiro_vencimento: p.prazo.primeiroVencimento } } : {}),
    ...(p.tokenDesconto ? { p_token_desconto: p.tokenDesconto } : {}),
    ...(p.tokenPrazo ? { p_token_prazo: p.tokenPrazo } : {}),
  })
}

export function lerVenda(vendaId: string): Promise<VendaDetalhe> {
  return vendaDetalhe({ p_venda_id: vendaId })
}

/**
 * Configurações › "sobra da troca vira crédito" (leitura direta, a RLS libera como na D12 e na D22). Sem leitura,
 * vale o padrão (ligado): quem decide é finalizar_venda.
 */
export async function lerSobraViraCredito(lojaId: string): Promise<boolean> {
  try {
    const { supabase } = await import('@/lib/supabase/cliente')
    const { data, error } = await supabase.from('configuracoes').select('sobra_troca_vira_credito').eq('loja_id', lojaId).maybeSingle()
    if (error) return true
    const v = (data as { sobra_troca_vira_credito?: boolean } | null)?.sobra_troca_vira_credito
    return v !== false
  } catch {
    return true
  }
}
