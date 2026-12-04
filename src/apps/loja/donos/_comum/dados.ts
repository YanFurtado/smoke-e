/*
  Leituras do painel dos donos com tipo. `donos_pedidos` e `donos_equipe` voltam como Json no contrato (src/lib/rpc);
  aqui ganham o formato que o banco monta em supabase/migrations/0900_loja.sql. Tudo passa por @/lib/rpc.
*/
import { donosEquipe, donosFinanceiro, donosPedidos } from '@/lib/rpc'
import type { PedidoSite } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'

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

/** Um compromisso como o donos_agenda devolve: data 'AAAA-MM-DD', hora 'HH:MM:SS' (ou null: dia todo) e loja PNZ, LEM ou ALL (as duas). */
export interface CompromissoAgenda {
  id: string
  loja: string
  titulo: string
  tipo: string
  data: string
  hora: string | null
  responsavel: string | null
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

export interface ComissaoDoPedido {
  valor: number
  pct: number
  situacao: 'a_receber' | 'paga' | 'cancelada'
}

/**
 * Comissão que o banco gravou ao concluir o pedido (leitura direta de `comissoes`, liberada só para loja.equipe pela RLS).
 * Null enquanto o pedido não foi concluído, sem colaborador ou sem permissão.
 */
export async function comissaoDoPedido(pedidoId: string): Promise<ComissaoDoPedido | null> {
  const { data, error } = await supabase.from('comissoes').select('valor, pct, situacao').eq('pedido_id', pedidoId).maybeSingle()
  if (error || !data) return null
  return { valor: Number(data.valor), pct: Number(data.pct), situacao: data.situacao as ComissaoDoPedido['situacao'] }
}

export interface ContaFinanceira {
  id: string
  nome: string
  tipo: string
}

/** Contas da loja de onde sai o dinheiro de uma conta paga (Caixa, Pix, Banco). Leitura direta de `contas` (RLS: lojas visíveis). */
export async function contasDaLoja(lojaId: string): Promise<ContaFinanceira[]> {
  const { data, error } = await supabase.from('contas').select('id, nome, tipo').eq('loja_id', lojaId).eq('ativa', true).order('nome')
  if (error) throw new Error('Não foi possível ler as contas da loja')
  return (data ?? []) as ContaFinanceira[]
}

/** Comissões a pagar das duas lojas (independe do período). */
export async function comissoesAPagar(): Promise<number> {
  const r = await donosFinanceiro({ p_loja: 'ALL', p_periodo: 'hoje' })
  return Number(r.comissoes_a_pagar) || 0
}
