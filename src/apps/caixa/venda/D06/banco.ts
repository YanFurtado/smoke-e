// D06 · o que o cancelamento de item pede ao banco.
//   cancelar_item  cancela o item (o cupom renumera os ativos). Só pede token se Configurações › "cancelar item
//                  pede senha" estiver ligada: o banco recusa com senha_supervisor (detail venda.cancelar_item).
import { cancelarItem } from '@/lib/rpc'

export async function cancelar(itemId: string, token: string | null): Promise<void> {
  await cancelarItem({ p_item_id: itemId, ...(token ? { p_token: token } : {}) })
}
