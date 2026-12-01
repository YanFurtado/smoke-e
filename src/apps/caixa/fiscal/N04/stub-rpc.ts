// Stub da N04 para o que depende da migração 0810 (pdv/pedidos-banco/fiscal-0800.sql), ainda não aplicada.
// Pedido ao pdv-banco (via orquestrador): tabela public.nfce_itens_tributos (CBS e IBS por item, com a versão
// da regra) com leitura por loja (RLS). A N04 mostra "CBS 0,9% 0,09 · IBS 0,1% 0,01" em cada item; sem a
// tabela, a linha do item sai só com quantidade × preço.
import { supabase } from '@/lib/supabase/cliente'

export interface TributoItem {
  vCbs: number | null
  vIbs: number | null
  pCbs: number | null
  pIbsUf: number | null
}

export async function tributosDosItens(nfceId: string): Promise<Map<number, TributoItem>> {
  const cliente = supabase as unknown as {
    from: (t: string) => { select: (c: string) => { eq: (c: string, v: string) => PromiseLike<{ data: Record<string, unknown>[] | null; error: unknown }> } }
  }
  const { data, error } = await cliente.from('nfce_itens_tributos').select('n_item, v_cbs, v_ibs, p_cbs, p_ibs_uf').eq('nfce_id', nfceId)
  const mapa = new Map<number, TributoItem>()
  if (error || !data) return mapa
  const num = (v: unknown) => (v == null ? null : Number(v))
  for (const l of data) mapa.set(Number(l.n_item), { vCbs: num(l.v_cbs), vIbs: num(l.v_ibs), pCbs: num(l.p_cbs), pIbsUf: num(l.p_ibs_uf) })
  return mapa
}
