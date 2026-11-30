// Catálogo dos relatórios: definição + função que lê os dados. A H23 lista daqui e a H24 abre daqui.
// A RL-02 acrescenta os relatórios da especificação e troca o exemplo pela RPC `relatorio` (adaptador
// deRelatorioRpc em definicoes/vendas-por-periodo.ts).

import { vendasPorPeriodo } from './definicoes/vendas-por-periodo'
import { relatorioVendasPorPeriodo } from './stub-rpc'
import type { DadosRelatorio, DefinicaoRelatorio, FiltrosRelatorio } from './tipos'

/** De onde o relatório lê: a loja de trabalho da sessão (as RPCs pedem p_loja_id). */
export interface AmbienteRelatorio {
  lojaId: string
}

export interface RelatorioDoCatalogo {
  definicao: DefinicaoRelatorio
  /** Só leitura. */
  carregar: (filtros: FiltrosRelatorio, ambiente: AmbienteRelatorio) => Promise<DadosRelatorio>
}

export const CATALOGO: readonly RelatorioDoCatalogo[] = [{ definicao: vendasPorPeriodo, carregar: relatorioVendasPorPeriodo }]

export const RELATORIO_PADRAO = vendasPorPeriodo.id

export function acharRelatorio(id: string | null | undefined): RelatorioDoCatalogo | undefined {
  return CATALOGO.find((r) => r.definicao.id === id)
}
