// H06 · leitura da lista do estoque aberto e aviso de mudança de saldo em tempo real (BD-07).
import { estoqueContagens, estoqueLista, type Retorno } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'

export type LocalEstoque = 'frente' | 'fundo'
export type FiltroEstoque = 'todos' | 'repor' | 'inativos'
export type LinhaEstoque = Retorno<'estoque_lista'>[number]

export interface Contagens {
  todos: number
  repor: number
  inativos: number
}

export async function listar(lojaId: string, local: LocalEstoque, filtro: FiltroEstoque, busca: string): Promise<LinhaEstoque[]> {
  return await estoqueLista({ p_loja_id: lojaId, p_local: local, p_filtro: filtro, p_busca: busca.trim() || undefined })
}

export async function contar(lojaId: string, local: LocalEstoque): Promise<Contagens> {
  const c = await estoqueContagens({ p_loja_id: lojaId, p_local: local })
  return { todos: Number(c.todos), repor: Number(c.repor), inativos: Number(c.inativos) }
}

/** Chama `aoMudar` quando um saldo da loja muda (venda, entrada, transferência em outro terminal). Devolve o desligar. */
export function assinarSaldos(lojaId: string, aoMudar: () => void): () => void {
  try {
    const canal = supabase
      .channel(`h06-estoque:${lojaId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estoque_saldos', filter: `loja_id=eq.${lojaId}` }, () => aoMudar())
      .subscribe()
    return () => void supabase.removeChannel(canal)
  } catch {
    return () => {}
  }
}
