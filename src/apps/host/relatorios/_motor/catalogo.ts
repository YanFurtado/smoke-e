// Catálogo dos relatórios: definição + função que lê os dados. A H23 lista daqui e a H24 abre daqui.
// A RL-02 acrescenta os relatórios da especificação.

import { vendasPorPeriodo } from './definicoes/vendas-por-periodo'
import { relatorioVendasPorPeriodo } from './stub-rpc'
import type { DadosRelatorio, DefinicaoRelatorio, FiltrosRelatorio } from './tipos'

export interface RelatorioDoCatalogo {
  definicao: DefinicaoRelatorio
  /** Só leitura. */
  carregar: (filtros: FiltrosRelatorio) => Promise<DadosRelatorio>
}

export const CATALOGO: readonly RelatorioDoCatalogo[] = [{ definicao: vendasPorPeriodo, carregar: relatorioVendasPorPeriodo }]

export const RELATORIO_PADRAO = vendasPorPeriodo.id

export function acharRelatorio(id: string | null | undefined): RelatorioDoCatalogo | undefined {
  return CATALOGO.find((r) => r.definicao.id === id)
}
