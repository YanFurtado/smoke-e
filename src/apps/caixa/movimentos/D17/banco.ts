// D17 · o que Cancelar venda finalizada pede ao banco (um lugar só, para os testes trocarem).
//   venda_detalhe                cliente, hora, operador e total no cabeçalho
//   previa_cancelamento          o que acontece: produtos que voltam à frente, histórico, dinheiro, crédito, estornos, prazo e bloqueios
//   cancelar_venda_finalizada    motivo + observação + token do supervisor (venda.cancelar_finalizada); tudo numa transação
import { cancelarVendaFinalizada, previaCancelamento, vendaDetalhe, type PreviaCancelamento as PreviaDoBanco, type VendaDetalhe } from '@/lib/rpc'

export type { VendaDetalhe }

/**
 * previa_cancelamento pode passar a trazer o crédito de troca que a venda usou (`credito_troca`, em reais), a pedido do
 * D17. Enquanto o `tipos-retorno.ts` do pdv-banco não tem o campo, ele é opcional aqui: sem ele, a linha não aparece.
 */
export type PreviaCancelamento = PreviaDoBanco & { credito_troca?: number }

export const PERMISSAO = 'venda.cancelar_finalizada'

export function lerVenda(vendaId: string): Promise<VendaDetalhe> {
  return vendaDetalhe({ p_venda_id: vendaId })
}

export function lerPrevia(vendaId: string): Promise<PreviaCancelamento> {
  return previaCancelamento({ p_venda_id: vendaId })
}

/** Devolve o id do registro de cancelamento. */
export function cancelar(d: { vendaId: string; motivo: string; observacao?: string; token?: string | null }): Promise<string> {
  return cancelarVendaFinalizada({
    p_venda_id: d.vendaId,
    p_motivo: d.motivo,
    ...(d.observacao ? { p_observacao: d.observacao } : {}),
    ...(d.token ? { p_token: d.token } : {}),
  })
}
