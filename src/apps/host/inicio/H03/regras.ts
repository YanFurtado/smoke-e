// Regras de exibição da H03. Nenhuma conta de dinheiro de caixa mora aqui: vendido, sistema, informado,
// diferença e totais vêm do banco (caixas_do_dia, resumo_caixa). Aqui só se escolhe o que mostrar.
// Fechamento cego (migração 1020): o banco manda por forma `esperado` e `diferenca` (informado − esperado) e, no resumo,
// `informado_total`, `esperado_total` e `diferenca_total`. A tela mostra esses números; caixa fechado antes da 1020 (retrato
// sem eles) mostra "—", nunca zero.
// Exceção declarada (não é regra de dinheiro, é uma conferência em centavos inteiros):
//   somaDoVendido  a soma da coluna Vendido (a especificação manda ela bater com Vendas por período, totais.total_caixa).
import type { ResumoCaixa } from '@/lib/rpc'
import type { CaixaDoDia } from './fonte'
import { diaLocal } from './formato'

type Divergencia = ResumoCaixa['divergencias'][number]

const emCentavos = (n: number) => Math.round(n * 100)

// ── Lista ────────────────────────────────────────────────────────────────────

export type SituacaoNaLista = 'aberto' | 'fechado' | 'fechado_automaticamente' | 'divergencia' | 'sem_fechamento'

export const ROTULO_SITUACAO: Record<SituacaoNaLista, string> = {
  aberto: 'Aberto',
  fechado: 'Fechado',
  fechado_automaticamente: 'Fechado sozinho',
  divergencia: 'Com divergência',
  sem_fechamento: 'Sem fechamento',
}

/**
 * Situação mostrada na lista. Dia anterior nunca aparece como "Aberto": o caixa que o job da meia-noite
 * ainda não fechou aparece como "Sem fechamento" (erro), em vez de fingir que segue vendendo.
 */
export function situacaoNaLista(c: CaixaDoDia, hoje: string): SituacaoNaLista {
  if (c.situacao === 'aberto') return diaLocal(c.abertoEm) < hoje ? 'sem_fechamento' : 'aberto'
  if (c.temDivergencia) return 'divergencia'
  return c.situacao
}

/** A soma da coluna Vendido, em reais, feita em centavos inteiros. */
export function somaDoVendido(caixas: readonly CaixaDoDia[]): number {
  return caixas.reduce((s, c) => s + emCentavos(c.vendido), 0) / 100
}

export type ConferenciaRelatorio = { estado: 'igual' } | { estado: 'difere'; relatorio: number; diferenca: number }

/** Compara a soma da coluna Vendido com o total do relatório Vendas por período no mesmo dia. */
export function conferirComRelatorio(soma: number, totalRelatorio: number): ConferenciaRelatorio {
  const dif = emCentavos(soma) - emCentavos(totalRelatorio)
  return dif === 0 ? { estado: 'igual' } : { estado: 'difere', relatorio: totalRelatorio, diferenca: dif / 100 }
}

// ── Conferência por forma ────────────────────────────────────────────────────

export interface LinhaConferencia {
  chave: string
  rotulo: string
  /** O que o sistema esperava; null quando o banco não mandou (fechamento cego de antes da 1020). */
  sistema: number | null
  /** O que o operador informou; null enquanto o caixa está aberto e ninguém informou. */
  informado: number | null
  /** informado − sistema, como o banco calculou; null quando o banco não mandou. */
  diferenca: number | null
  origem: 'divergencia' | 'cego' | 'conferido' | 'aberto'
  /** Linha que não compõe o Total recebido (PRAZO, Crédito do cliente). */
  foraDoTotal?: boolean
}

/** PRAZO sai como no desenho da H03; o comprovante diz "PRAZO (líquido)". */
function nomeDaForma(f: { forma: string; tipo: string }): string {
  return f.tipo === 'prazo' ? 'PRAZO' : f.forma
}

/** Número do banco, ou null quando não veio (campo ausente, null ou texto que não é número): nunca 0 nem NaN. */
function numeroOuNull(v: unknown): number | null {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

const ativaDaForma = (divs: Divergencia[], formaId: string): Divergencia | undefined => [...divs].reverse().find((d) => d.forma_id === formaId)

/**
 * Linhas da conferência por forma (sistema × informado × diferença), todas lidas do resumo do banco.
 *  - divergência lançada: sistema, contado e diferença são os da própria divergência (dinheiro compara com a gaveta);
 *  - fechamento cego: o que o operador contou em cada forma, com o esperado e a diferença que o banco calculou (dinheiro compara
 *    com a gaveta, como a divergência);
 *  - caixa fechado sem divergência: o informado é o do sistema, diferença zero;
 *  - caixa aberto: sem informado ainda.
 * Desfeita a divergência, a forma volta a mostrar o valor do sistema.
 */
export function linhasConferencia(r: ResumoCaixa): LinhaConferencia[] {
  const fechado = !!r.fechado_em
  const usadas = new Set<string>()
  const linhas: LinhaConferencia[] = r.por_forma.map((f) => {
    const foraDoTotal = f.tipo === 'prazo' || f.tipo === 'credito_cliente'
    const d = ativaDaForma(r.divergencias, f.forma_id)
    if (d) {
      usadas.add(d.id)
      const rotulo = f.tipo === 'dinheiro' ? 'Dinheiro (gaveta)' : nomeDaForma(f)
      return { chave: f.forma_id, rotulo, sistema: d.valor_sistema, informado: d.valor_contado, diferenca: d.diferenca, origem: 'divergencia', foraDoTotal }
    }
    if (f.informado != null) {
      const esperado = numeroOuNull(f.esperado)
      const rotulo = f.tipo === 'dinheiro' && esperado != null ? 'Dinheiro (gaveta)' : nomeDaForma(f)
      return { chave: f.forma_id, rotulo, sistema: esperado, informado: f.informado, diferenca: numeroOuNull(f.diferenca), origem: 'cego', foraDoTotal }
    }
    if (fechado) return { chave: f.forma_id, rotulo: nomeDaForma(f), sistema: f.total, informado: f.total, diferenca: 0, origem: 'conferido', foraDoTotal }
    return { chave: f.forma_id, rotulo: nomeDaForma(f), sistema: f.total, informado: null, diferenca: null, origem: 'aberto', foraDoTotal }
  })
  // Divergência de forma que o resumo não lista (forma sem movimento): não pode sumir da conferência.
  for (const d of r.divergencias) {
    if (usadas.has(d.id) || linhas.some((l) => l.chave === d.forma_id)) continue
    linhas.push({ chave: d.forma_id, rotulo: d.forma, sistema: d.valor_sistema, informado: d.valor_contado, diferenca: d.diferenca, origem: 'divergencia' })
  }
  return linhas
}

export interface TotalConferido {
  esperado: number | null
  informado: number | null
  diferenca: number | null
}

/**
 * Total da conferência do fechamento cego, como o banco manda (esperado_total, informado_total, diferenca_total: só as formas
 * informadas que contam no total recebido). null quando o caixa não é cego (ninguém informou valores). Campo que o banco não
 * mandou (retrato de antes da 1020) fica null e a tela mostra "—".
 */
export function totalConferido(r: ResumoCaixa): TotalConferido | null {
  if (!r.por_forma.some((f) => f.informado != null)) return null
  return { esperado: numeroOuNull(r.esperado_total), informado: numeroOuNull(r.informado_total), diferenca: numeroOuNull(r.diferenca_total) }
}

/** Divergências em vigor, da mais antiga para a mais nova (o banco já tira as desfeitas). */
export function divergenciasAtivas(r: ResumoCaixa): Divergencia[] {
  return [...r.divergencias].sort((a, b) => a.criado_em.localeCompare(b.criado_em))
}

/** Desfazer só vale no dia em que a divergência foi lançada (data do servidor). O banco recusa o resto. */
export function podeDesfazer(d: Pick<Divergencia, 'criado_em'>, hoje: string): boolean {
  return diaLocal(d.criado_em) === hoje
}

// ── Sinais ───────────────────────────────────────────────────────────────────

/** "-10,00" com o sinal de menos que a tabela usa; "+5,00" para sobra; "0,00" para zero. */
export function textoDiferenca(n: number): string {
  const c = emCentavos(n)
  const abs = (Math.abs(c) / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  if (c === 0) return '0,00'
  return `${c < 0 ? '−' : '+'}${abs}`
}
