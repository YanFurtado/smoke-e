/*
  Leituras do painel dos donos com tipo. `donos_pedidos` e `donos_equipe` voltam como Json no contrato (src/lib/rpc);
  aqui ganham o formato que o banco monta em supabase/migrations/0900_loja.sql. Tudo passa por @/lib/rpc.
*/
import { donosEquipe, donosFinanceiro, donosPedidos } from '@/lib/rpc'
import type { PedidoSite } from '@/lib/rpc'

export type { PedidoSite }

export interface ColaboradorEquipe {
  id: string
  nome: string
  slug: string
  /** Código da loja: PNZ ou LEM. */
  loja: string
  ativo: boolean
  cor: string | null
  meta_mensal: number
  /** A do colaborador ou, se não tiver, a da loja. */
  comissao_pct: number
  usuario_id: string | null
  /** Pedidos concluídos no período. */
  vendido: number
  pedidos: number
  comissao_a_pagar: number
  tarefas: { id: string; texto: string; feita: boolean }[]
}

export const SITUACAO_ATIVA = 'ativos'

export async function listarPedidos(args: { loja: string; situacao?: string; busca?: string }): Promise<PedidoSite[]> {
  const r = await donosPedidos({ p_loja: args.loja, p_situacao: args.situacao, p_busca: args.busca || undefined })
  return (Array.isArray(r) ? r : []) as unknown as PedidoSite[]
}

export async function listarEquipe(periodo: string): Promise<ColaboradorEquipe[]> {
  const r = await donosEquipe({ p_periodo: periodo })
  return (Array.isArray(r) ? r : []) as unknown as ColaboradorEquipe[]
}

/** Comissões a pagar das duas lojas (independe do período). */
export async function comissoesAPagar(): Promise<number> {
  const r = await donosFinanceiro({ p_loja: 'ALL', p_periodo: 'hoje' })
  return Number(r.comissoes_a_pagar) || 0
}
