// Regras de apresentação da H13. Nenhum valor é calculado aqui: tudo vem do banco
// (contas_receber_quadros, contas_receber_lista). Aqui só se escolhe rótulo, tom e formato de data.
import type { Retorno } from '@/lib/rpc'
import type { TomSituacao } from '@/ui'

export type LinhaReceber = Retorno<'contas_receber_lista'>[number]

export type FiltroReceber = 'todos' | 'em_atraso' | 'vence_semana' | 'bloqueados'
export const FILTROS: { id: FiltroReceber; rotulo: string }[] = [
  { id: 'todos', rotulo: 'Todos' },
  { id: 'em_atraso', rotulo: 'Em atraso' },
  { id: 'vence_semana', rotulo: 'Vence esta semana' },
  { id: 'bloqueados', rotulo: 'Bloqueados' },
]

export interface QuadrosReceber {
  em_aberto: number
  vencido: number
  vence_7_dias: number
  recebido_30_dias: number
}

/** contas_receber_quadros devolve jsonb; o PostgREST pode mandar numeric como texto. */
export function lerQuadros(bruto: unknown): QuadrosReceber {
  const o = (bruto ?? {}) as Record<string, unknown>
  const n = (v: unknown) => (v == null || v === '' || Number.isNaN(Number(v)) ? 0 : Number(v))
  return { em_aberto: n(o.em_aberto), vencido: n(o.vencido), vence_7_dias: n(o.vence_7_dias), recebido_30_dias: n(o.recebido_30_dias) }
}

/** Normaliza uma linha (numeric pode vir como texto). */
export function lerLinha(l: LinhaReceber): LinhaReceber {
  return {
    ...l,
    limite: Number(l.limite ?? 0),
    em_aberto: Number(l.em_aberto ?? 0),
    vencido: Number(l.vencido ?? 0),
    uso_limite_pct: l.uso_limite_pct == null ? (null as unknown as number) : Number(l.uso_limite_pct),
  }
}

export interface SituacaoTela {
  rotulo: string
  tom: TomSituacao
}

/**
 * Situação na tela. O banco devolve bloqueado, em_atraso ou em_dia; "Vence esta semana" é em_dia com parcela
 * no filtro vence_semana do próprio banco (vencimento entre hoje e hoje + 7, pela data do servidor).
 */
export function situacaoDoCliente(l: LinhaReceber, venceNaSemana: ReadonlySet<string>): SituacaoTela {
  if (l.situacao === 'bloqueado') return { rotulo: 'Bloqueado', tom: 'apagado' }
  if (l.situacao === 'em_atraso') return { rotulo: 'Em atraso', tom: 'erro' }
  if (Number(l.em_aberto) <= 0) return { rotulo: 'Nada em aberto', tom: 'apagado' }
  if (venceNaSemana.has(l.cliente_id)) return { rotulo: 'Vence esta semana', tom: 'aviso' }
  return { rotulo: 'Em dia', tom: 'positivo' }
}

/** Cor da barra de uso do limite: perto do limite fica em aviso; acima, em erro. */
export function tomDoUso(pct: number | null): 'normal' | 'aviso' | 'erro' {
  if (pct == null) return 'normal'
  if (pct > 100) return 'erro'
  if (pct >= 90) return 'aviso'
  return 'normal'
}

/** 'AAAA-MM-DD' → 'DD/MM/AAAA' (sem fuso: a data já vem do banco). */
export function dataCurta(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '')
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '—'
}

/** 'AAAA-MM-DD' → 'DD/MM'. */
export function diaMes(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '')
  return m ? `${m[3]}/${m[2]}` : '—'
}

/** Instante do servidor → 'DD/MM/AAAA' no fuso da loja (America/Recife). */
export function hojeNaLoja(agoraIso: string): string | null {
  const d = new Date(agoraIso)
  if (Number.isNaN(d.getTime())) return null
  const p = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(d)
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? ''
  return `${v('day')}/${v('month')}/${v('year')}`
}

/** "1 cliente", "23 clientes". */
export function plural(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`
}

/** Caminho da ficha do cliente a prazo (H14). */
export const caminhoFicha = (clienteId: string) => `/host/financeiro/receber/${encodeURIComponent(clienteId)}`
