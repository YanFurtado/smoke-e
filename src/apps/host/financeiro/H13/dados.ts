// Leituras da H13, todas pelo contrato do banco (src/lib/rpc). Nada de valor é calculado na tela.
import { agora, contasReceberLista, contasReceberQuadros } from '@/lib/rpc'
import { FILTROS, lerLinha, lerQuadros, type FiltroReceber, type LinhaReceber, type QuadrosReceber } from './regras'

export interface ListasReceber {
  /** Uma lista por filtro, todas vindas do banco com a mesma busca (a contagem de cada filtro é o tamanho). */
  porFiltro: Record<FiltroReceber, LinhaReceber[]>
}

/** Quadros do topo e a data de hoje do servidor. */
export async function carregarResumo(lojaId: string): Promise<{ quadros: QuadrosReceber; agora: string }> {
  const [q, a] = await Promise.all([contasReceberQuadros({ p_loja_id: lojaId }), agora()])
  return { quadros: lerQuadros(q), agora: String(a) }
}

/** As quatro listas (Todos, Em atraso, Vence esta semana, Bloqueados) com a busca, em paralelo. */
export async function carregarListas(lojaId: string, busca: string): Promise<ListasReceber> {
  const b = busca.trim()
  const listas = await Promise.all(
    FILTROS.map((f) => contasReceberLista({ p_loja_id: lojaId, p_filtro: f.id, ...(b ? { p_busca: b } : {}) })),
  )
  const porFiltro = Object.fromEntries(FILTROS.map((f, i) => [f.id, (listas[i] ?? []).map(lerLinha)])) as Record<FiltroReceber, LinhaReceber[]>
  return { porFiltro }
}
