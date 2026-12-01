// Regras de apresentação da H04. Nenhum valor é calculado aqui: quadros, contagens, etiquetas e ficha vêm do
// banco (clientes_quadros, clientes_contagens, clientes_lista, ficha_cliente). Aqui só se escolhe rótulo,
// tom e formato.
import type { Retorno } from '@/lib/rpc'
import type { Etiqueta } from '@/lib/rpc/tipos-retorno'
import { numero, type TomSituacao } from '@/ui'

export type LinhaCliente = Retorno<'clientes_lista'>[number]

export type FiltroCliente = 'todos' | 'vip' | 'recorrentes' | 'sumidos' | 'inativos' | 'aniversariantes'

export interface RegrasEtiquetas {
  etiqueta_vip_valor: number
  etiqueta_vip_dias: number
  etiqueta_recorrente_semanas: number
  etiqueta_sumido_dias: number
  etiqueta_inativo_dias: number
  etiqueta_aniversario_dias: number
}

/** Os valores de fábrica da especificação (Etiquetas automáticas), enquanto a leitura não chega. */
export const REGRAS_PADRAO: RegrasEtiquetas = {
  etiqueta_vip_valor: 1000,
  etiqueta_vip_dias: 30,
  etiqueta_recorrente_semanas: 4,
  etiqueta_sumido_dias: 30,
  etiqueta_inativo_dias: 60,
  etiqueta_aniversario_dias: 7,
}

const n = (v: unknown, padrao = 0) => (v == null || v === '' || Number.isNaN(Number(v)) ? padrao : Number(v))

/** config_geral pode mandar numeric como texto. */
export function lerRegras(bruto: Partial<Record<keyof RegrasEtiquetas, unknown>> | null | undefined): RegrasEtiquetas {
  const o = bruto ?? {}
  return {
    etiqueta_vip_valor: n(o.etiqueta_vip_valor, REGRAS_PADRAO.etiqueta_vip_valor),
    etiqueta_vip_dias: n(o.etiqueta_vip_dias, REGRAS_PADRAO.etiqueta_vip_dias),
    etiqueta_recorrente_semanas: n(o.etiqueta_recorrente_semanas, REGRAS_PADRAO.etiqueta_recorrente_semanas),
    etiqueta_sumido_dias: n(o.etiqueta_sumido_dias, REGRAS_PADRAO.etiqueta_sumido_dias),
    etiqueta_inativo_dias: n(o.etiqueta_inativo_dias, REGRAS_PADRAO.etiqueta_inativo_dias),
    etiqueta_aniversario_dias: n(o.etiqueta_aniversario_dias, REGRAS_PADRAO.etiqueta_aniversario_dias),
  }
}

export const FILTROS: FiltroCliente[] = ['todos', 'vip', 'recorrentes', 'sumidos', 'inativos', 'aniversariantes']

export function ehFiltro(v: string | null): v is FiltroCliente {
  return FILTROS.some((f) => f === v)
}

/** "Sumidos 30+ dias" e "Inativos 60+ dias" seguem as regras que o HOST editou. */
export function rotuloFiltro(f: FiltroCliente, regras: RegrasEtiquetas): string {
  switch (f) {
    case 'todos':
      return 'Todos'
    case 'vip':
      return 'VIP'
    case 'recorrentes':
      return 'Recorrentes'
    case 'sumidos':
      return `Sumidos ${regras.etiqueta_sumido_dias}+ dias`
    case 'inativos':
      return `Inativos ${regras.etiqueta_inativo_dias}+ dias`
    case 'aniversariantes':
      return 'Aniversariantes'
  }
}

export interface Contagens {
  todos: number
  vip: number
  recorrentes: number
  sumidos: number
  inativos: number
  aniversariantes: number
}

/** clientes_contagens devolve bigint; o PostgREST pode mandar como texto. */
export function lerContagens(bruto: Partial<Record<FiltroCliente, unknown>> | null | undefined): Contagens {
  const o = bruto ?? {}
  return { todos: n(o.todos), vip: n(o.vip), recorrentes: n(o.recorrentes), sumidos: n(o.sumidos), inativos: n(o.inativos), aniversariantes: n(o.aniversariantes) }
}

export interface Quadros {
  ativos: number
  novos_no_mes: number
  recorrentes: number
  vendas_identificadas_hoje: number
  /** Total de vendas de hoje na loja, para "29 de 47". Ainda não vem de clientes_quadros (pedido de contrato). */
  vendas_hoje: number | null
}

export function lerQuadros(bruto: unknown): Quadros {
  const o = (bruto ?? {}) as Record<string, unknown>
  return {
    ativos: n(o.ativos),
    novos_no_mes: n(o.novos_no_mes),
    recorrentes: n(o.recorrentes),
    vendas_identificadas_hoje: n(o.vendas_identificadas_hoje),
    vendas_hoje: o.vendas_hoje == null ? null : n(o.vendas_hoje),
  }
}

/** Normaliza uma linha da lista (numeric e bigint podem vir como texto). */
export function lerLinha(l: LinhaCliente): LinhaCliente {
  return { ...l, compras: n(l.compras), total_gasto: n(l.total_gasto), etiquetas: l.etiquetas ?? [] }
}

export interface SituacaoCliente {
  rotulo: string
  tom: TomSituacao
}

/**
 * A "Situação" da tabela é uma só por linha (a ficha mostra todas as etiquetas): bloqueado primeiro, depois
 * Inativo e Sumido (o servidor nunca manda os dois), VIP, Recorrente, Novo e Aniversário.
 */
export function situacaoDoCliente(l: Pick<LinhaCliente, 'bloqueado' | 'etiquetas'>): SituacaoCliente | null {
  if (l.bloqueado) return { rotulo: 'Bloqueado', tom: 'erro' }
  const e = new Set<string>(l.etiquetas)
  if (e.has('inativo')) return { rotulo: 'Inativo', tom: 'apagado' }
  if (e.has('sumido')) return { rotulo: 'Sumido', tom: 'aviso' }
  if (e.has('vip')) return { rotulo: 'VIP', tom: 'positivo' }
  if (e.has('recorrente')) return { rotulo: 'Recorrente', tom: 'info' }
  if (e.has('novo')) return { rotulo: 'Novo', tom: 'info' }
  if (e.has('aniversario')) return { rotulo: 'Aniversário', tom: 'aviso' }
  return null
}

export const TOM_ETIQUETA: Record<Etiqueta, TomSituacao> = {
  vip: 'positivo',
  recorrente: 'info',
  sumido: 'aviso',
  inativo: 'apagado',
  novo: 'info',
  aniversario: 'aviso',
}

export const ROTULO_ETIQUETA: Record<Etiqueta, string> = {
  vip: 'VIP',
  recorrente: 'Recorrente',
  sumido: 'Sumido',
  inativo: 'Inativo',
  novo: 'Novo',
  aniversario: 'Aniversário',
}

/** "Aniversário em 3 dias", "Aniversário hoje" (o dado vem da ficha). */
export function rotuloAniversario(aniversario: { dias: number } | null | undefined): string {
  if (!aniversario) return 'Aniversário'
  if (aniversario.dias === 0) return 'Aniversário hoje'
  return `Aniversário em ${aniversario.dias} ${aniversario.dias === 1 ? 'dia' : 'dias'}`
}

/** "1.284 cadastrados". */
export function textoCadastrados(total: number): string {
  return `${numero(total)} ${total === 1 ? 'cadastrado' : 'cadastrados'}`
}

/** "2026-11-24T…" (instante do servidor) → "01/11/2026", primeiro dia do mês na loja. */
export function primeiroDiaDoMes(agoraIso: string | null): string | null {
  if (!agoraIso) return null
  const d = new Date(agoraIso)
  if (Number.isNaN(d.getTime())) return null
  const p = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', month: '2-digit', year: 'numeric' }).formatToParts(d)
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? ''
  return `01/${v('month')}/${v('year')}`
}

/** '2024-03-12' → '03/2024'. */
export function mesAno(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})/.exec(iso ?? '')
  return m ? `${m[2]}/${m[1]}` : '—'
}

/** "DAV 004871" ou "NFC-e 000.331". */
export function rotuloCompra(tipo: string, numero: number): string {
  const p = String(numero).padStart(6, '0')
  return tipo === 'nfce' ? `NFC-e ${p.slice(0, 3)}.${p.slice(3)}` : `DAV ${p}`
}

/** Endereço do WhatsApp do cliente (DDD + número, com o 55 do Brasil). Sem telefone: null. */
export function enderecoWhatsApp(telefone: string | null | undefined): string | null {
  const d = (telefone ?? '').replace(/\D/g, '')
  return d.length === 10 || d.length === 11 ? `https://wa.me/55${d}` : null
}

export const MOTIVO_EXCLUSAO: Record<string, string> = {
  cadastro_duplicado: 'Cadastro duplicado',
  cliente_pediu: 'Cliente pediu a exclusão',
  cadastro_erro: 'Cadastro com erro',
  outro: 'Outro',
}

/** Caminho da edição (H05). */
export const caminhoEditar = (id: string) => `/host/clientes/${encodeURIComponent(id)}`
export const CAMINHO_NOVO = '/host/clientes/novo'
