/*
  Regras dos Ajustes (O08): ler as regras da loja (loja_config) e os bairros atendidos (bairros_entrega), ler os campos
  digitados e conferir uma gravação depois de uma resposta perdida. A leitura é direta das tabelas (RLS: lojas visíveis);
  quem grava é salvar_ajustes_loja e salvar_bairro_entrega. Nenhuma regra ou valor padrão nasce aqui: o que a tela mostra
  é o que o banco devolveu, e leitura incompleta vira erro, nunca zero.
  Dinheiro (taxa de entrega) é comparado em centavos inteiros.
*/
import { paraErroRpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'

/** Funcionamento: [abre, fecha] em horas (8 = 08:00, 8.5 = 08:30, 24 = meia-noite). `semana` é de segunda a sábado. */
export interface Horarios {
  semana: [number, number]
  domingo: [number, number]
  [outra: string]: unknown
}

export interface ConfigLoja {
  comissao_pct: number
  margem_estimada_pct: number
  desconto_pix_pct: number
  promo_3por2: boolean
  horarios: Horarios
  eta: string | null
  /** Valores que vieram do protótipo e ainda não foram confirmados. */
  provisorio: boolean
}

export interface Bairro {
  id: string
  nome: string
  taxa: number
  ativo: boolean
  provisorio: boolean
}

const ERRO_CONFIG = 'O banco devolveu os ajustes da loja incompletos. Tente de novo'
const ERRO_BAIRROS = 'O banco devolveu os bairros incompletos. Tente de novo'
const numero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
/** O PostgREST devolve numeric como número; aceita texto numérico, e só isso. */
const lerNumero = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  return numero(n) ? n : null
}
const par = (v: unknown): [number, number] | null => {
  if (!Array.isArray(v) || v.length !== 2) return null
  const [a, b] = [lerNumero(v[0]), lerNumero(v[1])]
  return a === null || b === null ? null : [a, b]
}

/** Uma linha de loja_config. Lista que não tem exatamente uma linha, ou campo que não é o que deveria, é erro de leitura. */
export function validarConfig(r: unknown): ConfigLoja {
  if (!Array.isArray(r) || r.length !== 1) throw new Error(ERRO_CONFIG)
  const c = r[0] as Record<string, unknown> | null
  const h = c?.horarios as Record<string, unknown> | null | undefined
  const semana = par(h?.semana)
  const domingo = par(h?.domingo)
  const [comissao, margem, pix] = [lerNumero(c?.comissao_pct), lerNumero(c?.margem_estimada_pct), lerNumero(c?.desconto_pix_pct)]
  if (!c || comissao === null || margem === null || pix === null || typeof c.promo_3por2 !== 'boolean' || typeof c.provisorio !== 'boolean') throw new Error(ERRO_CONFIG)
  if (!h || typeof h !== 'object' || !semana || !domingo) throw new Error(ERRO_CONFIG)
  if (c.eta !== null && c.eta !== undefined && typeof c.eta !== 'string') throw new Error(ERRO_CONFIG)
  return {
    comissao_pct: comissao,
    margem_estimada_pct: margem,
    desconto_pix_pct: pix,
    promo_3por2: c.promo_3por2,
    horarios: { ...h, semana, domingo },
    eta: (c.eta as string | null | undefined) ?? null,
    provisorio: c.provisorio,
  }
}

/** Linhas de bairros_entrega. Taxa que não é número, ou negativa, é erro de leitura. */
export function validarBairros(r: unknown): Bairro[] {
  if (!Array.isArray(r)) throw new Error(ERRO_BAIRROS)
  return r.map((b: Record<string, unknown> | null) => {
    const taxa = lerNumero(b?.taxa)
    if (!b || typeof b.id !== 'string' || typeof b.nome !== 'string' || taxa === null || taxa < 0 || typeof b.ativo !== 'boolean' || typeof b.provisorio !== 'boolean') throw new Error(ERRO_BAIRROS)
    return { id: b.id, nome: b.nome, taxa, ativo: b.ativo, provisorio: b.provisorio }
  })
}

/** As regras da loja (`lojaId` é o uuid da loja, o mesmo da sessão). */
export async function lerConfig(lojaId: string): Promise<ConfigLoja> {
  const { data, error } = await supabase
    .from('loja_config')
    .select('comissao_pct, margem_estimada_pct, desconto_pix_pct, promo_3por2, horarios, eta, provisorio')
    .eq('loja_id', lojaId)
  if (error) throw paraErroRpc(error)
  return validarConfig(data)
}

/** Todos os bairros da loja, inclusive os pausados (a vitrine só mostra os ativos), em ordem de nome. */
export async function lerBairros(lojaId: string): Promise<Bairro[]> {
  const { data, error } = await supabase.from('bairros_entrega').select('id, nome, taxa, ativo, provisorio').eq('loja_id', lojaId).order('nome')
  if (error) throw paraErroRpc(error)
  return validarBairros(data)
}

/** Leitura para conferir uma gravação: null se não deu para ler (quem chamou não afirma nada). */
export async function tentar<T>(ler: () => Promise<T>): Promise<T | null> {
  try {
    return await ler()
  } catch {
    return null
  }
}

// ---------- campos digitados ----------

/** "5" · "5,5" · "5%" → número de `min` a `max` com até duas casas; vazio, ilegível ou fora do limite → null. */
export function lerPercentualEntre(texto: string, min: number, max: number): number | null {
  const t = texto.trim().replace('%', '').trim().replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  const n = Number(t)
  return n >= min && n <= max ? n : null
}

/** "5" · "7,5" · "R$ 7,00" · "1.234,56" → reais com duas casas; zero vale (entrega grátis); vazio ou ilegível → null. */
export function lerTaxa(texto: string): number | null {
  const limpo = texto.replace(/[^\d.,]/g, '')
  if (!limpo) return null
  const temVirgula = limpo.includes(',')
  const normal = temVirgula ? limpo.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(limpo) ? limpo.replace(/\./g, '') : limpo
  if (!/^\d+(\.\d+)?$/.test(normal)) return null
  const n = Number(normal)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null
}

/** 7 → "7,00" (para encher o campo). */
export const taxaParaCampo = (valor: number) => valor.toFixed(2).replace('.', ',')

/** 5 → "5" · 5.5 → "5,5" (percentual como o banco guarda, sem casas sobrando). */
export const percentualParaCampo = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')

/** 8 → "08:00" · 8.5 → "08:30" · 24 → "24:00". */
export function formatarHora(h: number): string {
  const min = Math.round(h * 60)
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
}

/** De meia em meia hora, de 00:00 a 24:00 (a loja pode fechar à meia-noite); mais o valor atual se ele for de outro passo. */
export function opcoesDeHora(atual: number): number[] {
  const grade = Array.from({ length: 49 }, (_, i) => i / 2)
  return grade.includes(atual) ? grade : [...grade, atual].sort((a, b) => a - b)
}

// ---------- o que o banco recebe ----------

/** salvar_ajustes_loja (p_dados): chave que não vai não muda nada no banco. */
export interface DadosAjustes {
  comissao_pct?: number
  margem_estimada_pct?: number
  desconto_pix_pct?: number
  promo_3por2?: boolean
  horarios?: Horarios
  /** null apaga o prazo. */
  eta?: string | null
}

const cent = (n: number) => Math.round(n * 100)

export type ConferenciaAjustes = 'gravado' | 'diferente' | 'indefinida'

/** Ajustes, resposta perdida: gravou se o banco hoje tem tudo o que foi enviado. Gravar de novo o mesmo valor é inofensivo. */
export function conferirAjustes(enviado: DadosAjustes, depois: ConfigLoja | null): ConferenciaAjustes {
  if (!depois) return 'indefinida'
  const iguais =
    (enviado.comissao_pct === undefined || cent(enviado.comissao_pct) === cent(depois.comissao_pct)) &&
    (enviado.margem_estimada_pct === undefined || cent(enviado.margem_estimada_pct) === cent(depois.margem_estimada_pct)) &&
    (enviado.desconto_pix_pct === undefined || cent(enviado.desconto_pix_pct) === cent(depois.desconto_pix_pct)) &&
    (enviado.promo_3por2 === undefined || enviado.promo_3por2 === depois.promo_3por2) &&
    (enviado.eta === undefined || (enviado.eta ?? '') === (depois.eta ?? '')) &&
    (enviado.horarios === undefined ||
      (enviado.horarios.semana[0] === depois.horarios.semana[0] &&
        enviado.horarios.semana[1] === depois.horarios.semana[1] &&
        enviado.horarios.domingo[0] === depois.horarios.domingo[0] &&
        enviado.horarios.domingo[1] === depois.horarios.domingo[1]))
  return iguais ? 'gravado' : 'diferente'
}

/** salvar_bairro_entrega: `id` null cadastra um bairro novo. */
export interface DadosBairro {
  id: string | null
  nome: string
  taxa: number
  ativo: boolean
}

const mesmoBairro = (b: Bairro, d: DadosBairro) => b.nome === d.nome && cent(b.taxa) === cent(d.taxa) && b.ativo === d.ativo

export type ConferenciaBairro = 'gravado' | 'nao_gravou' | 'indefinida'

/**
 * Bairro, resposta perdida. Novo: gravou se agora existe um com esse nome, taxa e situação que não existia (o banco não
 * aceita dois com o mesmo nome). Edição: gravou se a linha está como foi enviada; igual ao que era, não gravou; outra coisa
 * (alguém mexeu no meio) não prova nada.
 */
export function conferirBairro(dados: DadosBairro, antes: Bairro[], depois: Bairro[] | null): ConferenciaBairro {
  if (!depois) return 'indefinida'
  if (dados.id === null) {
    const jaHavia = antes.some((b) => b.nome === dados.nome)
    return !jaHavia && depois.some((b) => mesmoBairro(b, dados)) ? 'gravado' : 'nao_gravou'
  }
  const agora = depois.find((b) => b.id === dados.id)
  const era = antes.find((b) => b.id === dados.id)
  if (!agora) return 'indefinida'
  if (mesmoBairro(agora, dados)) return 'gravado'
  return era && mesmoBairro(agora, { id: era.id, nome: era.nome, taxa: era.taxa, ativo: era.ativo }) ? 'nao_gravou' : 'indefinida'
}
