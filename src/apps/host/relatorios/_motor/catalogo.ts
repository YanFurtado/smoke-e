// Catálogo dos relatórios (RL-02): definição + função que lê os dados. A H23 lista daqui, por categoria,
// e a H24 abre daqui. Sem `carregar` = "Em preparação" (a consulta do banco ainda devolve nao_implementado).

import {
  caixaGeral,
  carregarCaixaGeral,
  carregarContasPagar,
  carregarFechamento,
  carregarFluxoCaixa,
  contasPagar,
  fechamento,
  fluxoCaixa,
} from './definicoes/caixa-e-financeiro'
import {
  carregarEntradaSaidaEstoque,
  carregarHistoricoCusto,
  carregarPrecosAlterados,
  carregarProdutosVendidos,
  carregarSangriasSuprimentos,
  carregarTransferencias,
  entradaSaidaEstoque,
  historicoCusto,
  precosAlterados,
  produtosVendidos,
  sangriasSuprimentos,
  transferencias,
} from './definicoes/estoque-e-vendas'
import {
  carregarContasReceber,
  carregarEstoqueMinimo,
  carregarListagemClientes,
  carregarListagemProdutos,
  contasReceber,
  estoqueMinimo,
  listagemClientes,
  listagemProdutos,
} from './definicoes/cadastros'
import { carregarVendasPorPeriodo, vendasPorPeriodo } from './definicoes/vendas-por-periodo'
import type { DadosRelatorio, DefinicaoRelatorio, FiltrosRelatorio } from './tipos'

/** De onde o relatório lê: a loja de trabalho da sessão (as RPCs pedem p_loja_id). */
export interface AmbienteRelatorio {
  lojaId: string
}

export interface RelatorioDoCatalogo {
  definicao: DefinicaoRelatorio
  /** Só leitura. Ausente: relatório em preparação (não abre). */
  carregar?: (filtros: FiltrosRelatorio, ambiente: AmbienteRelatorio) => Promise<DadosRelatorio>
}

export const CATEGORIAS = ['Vendas', 'Caixa', 'Produtos e estoque', 'Clientes', 'Financeiro'] as const

function emPreparacao(id: string, titulo: string, categoria: (typeof CATEGORIAS)[number], permissao?: string): RelatorioDoCatalogo {
  return { definicao: { id, titulo, categoria, permissao, filtros: { periodo: true, operador: true }, secoes: [] } }
}

export const CATALOGO: readonly RelatorioDoCatalogo[] = [
  { definicao: vendasPorPeriodo, carregar: carregarVendasPorPeriodo },
  { definicao: produtosVendidos, carregar: carregarProdutosVendidos },
  { definicao: fechamento, carregar: carregarFechamento },
  { definicao: sangriasSuprimentos, carregar: carregarSangriasSuprimentos },
  { definicao: listagemProdutos, carregar: carregarListagemProdutos },
  { definicao: estoqueMinimo, carregar: carregarEstoqueMinimo },
  { definicao: precosAlterados, carregar: carregarPrecosAlterados },
  { definicao: historicoCusto, carregar: carregarHistoricoCusto },
  { definicao: entradaSaidaEstoque, carregar: carregarEntradaSaidaEstoque },
  { definicao: transferencias, carregar: carregarTransferencias },
  { definicao: listagemClientes, carregar: carregarListagemClientes },
  { definicao: contasReceber, carregar: carregarContasReceber },
  { definicao: contasPagar, carregar: carregarContasPagar },
  // relatorio('dre' | 'balancete') ainda devolve nao_implementado
  emPreparacao('dre', 'DRE', 'Financeiro', 'financeiro.caixa_geral'),
  emPreparacao('balancete', 'Balancete', 'Financeiro', 'financeiro.caixa_geral'),
  { definicao: caixaGeral, carregar: carregarCaixaGeral },
  { definicao: fluxoCaixa, carregar: carregarFluxoCaixa },
]

export const RELATORIO_PADRAO = vendasPorPeriodo.id

export function acharRelatorio(id: string | null | undefined): RelatorioDoCatalogo | undefined {
  return CATALOGO.find((r) => r.definicao.id === id)
}

export function prontoParaAbrir(r: RelatorioDoCatalogo): boolean {
  return typeof r.carregar === 'function'
}

/** O usuário pode ver este relatório? (`relatorios.ver` é da rota; aqui só a permissão própria.) */
export function liberado(r: RelatorioDoCatalogo, tem: (chave?: string | null) => boolean): boolean {
  return tem(r.definicao.permissao)
}
