/*
  Regras da Agenda (O07): ler os compromissos (donos_agenda), montar a grade do mês e conferir uma gravação depois de uma
  resposta perdida (salvar_evento_agenda e excluir_evento_agenda não têm p_uuid_local). Toda data vem do servidor:
  nada aqui lê o relógio do aparelho.
*/
import { donosAgenda } from '@/lib/rpc'
import type { CompromissoAgenda } from '../_comum/dados'
import { horaCurta, somarDias } from '../_comum/formato'

export type Compromisso = CompromissoAgenda

const ERRO = 'O banco devolveu a agenda incompleta. Tente de novo'
const DIA = /^\d{4}-\d{2}-\d{2}$/
const HORA = /^\d{2}:\d{2}(:\d{2})?$/

/** Confere o que o banco devolveu: o que não é lista, ou item sem data ou título, é erro de leitura, nunca agenda vazia. */
export function validarAgenda(r: unknown): Compromisso[] {
  if (!Array.isArray(r)) throw new Error(ERRO)
  for (const e of r as Partial<Compromisso>[]) {
    const ok =
      e &&
      typeof e.id === 'string' &&
      typeof e.titulo === 'string' &&
      typeof e.tipo === 'string' &&
      typeof e.loja === 'string' &&
      typeof e.data === 'string' &&
      DIA.test(e.data) &&
      (e.hora === null || e.hora === undefined || (typeof e.hora === 'string' && HORA.test(e.hora))) &&
      (e.responsavel === null || e.responsavel === undefined || typeof e.responsavel === 'string')
    if (!ok) throw new Error(ERRO)
  }
  return (r as Compromisso[]).map((e) => ({ ...e, hora: e.hora ?? null, responsavel: e.responsavel ?? null }))
}

/** Compromissos de `de` a `ate` (inclusive) da loja (PNZ, LEM ou ALL; uma loja traz também os das duas), conferidos. */
export async function lerAgenda(de: string, ate: string, loja: string): Promise<Compromisso[]> {
  return validarAgenda(await donosAgenda({ p_de: de, p_ate: ate, p_loja: loja }))
}

/** Um dia só, para conferir uma gravação. null se não deu para ler (quem chamou não afirma nada). */
export async function lerDia(dia: string, loja: string): Promise<Compromisso[] | null> {
  try {
    return await lerAgenda(dia, dia, loja)
  } catch {
    return null
  }
}

/** Sem hora primeiro (como o banco), depois pela hora e pelo título. */
export function ordenarDoDia(lista: Compromisso[]): Compromisso[] {
  return [...lista].sort((a, b) => (a.hora ?? '').localeCompare(b.hora ?? '') || a.titulo.localeCompare(b.titulo, 'pt-BR'))
}

/** Compromissos por dia ('AAAA-MM-DD'), cada dia já ordenado. */
export function agruparPorDia(lista: Compromisso[]): Map<string, Compromisso[]> {
  const mapa = new Map<string, Compromisso[]>()
  for (const e of lista) mapa.set(e.data, [...(mapa.get(e.data) ?? []), e])
  for (const [dia, itens] of mapa) mapa.set(dia, ordenarDoDia(itens))
  return mapa
}

export interface GradeDoMes {
  /** 'AAAA-MM'. */
  mes: string
  /** Primeiro e último dia da grade (a semana começa no domingo): é o que se pede ao banco. */
  de: string
  ate: string
  celulas: { dia: string; doMes: boolean }[]
}

/** As semanas inteiras que cobrem o mês (5 ou 6 linhas; 4 em fevereiro que começa no domingo). */
export function gradeDoMes(mes: string): GradeDoMes {
  const primeiro = `${mes}-01`
  const [ano, numero] = mes.split('-').map(Number)
  const semana = new Date(`${primeiro}T12:00:00Z`).getUTCDay()
  const diasNoMes = new Date(Date.UTC(ano, numero, 0)).getUTCDate()
  const linhas = Math.ceil((semana + diasNoMes) / 7)
  const inicio = somarDias(primeiro, -semana)
  const celulas = Array.from({ length: linhas * 7 }, (_, i) => {
    const dia = somarDias(inicio, i)
    return { dia, doMes: dia.startsWith(`${mes}-`) }
  })
  return { mes, de: celulas[0].dia, ate: celulas[celulas.length - 1].dia, celulas }
}

/** '2026-11' + 1 → '2026-12' · '2026-01' − 1 → '2025-12'. */
export function somarMeses(mes: string, n: number): string {
  const [ano, numero] = mes.split('-').map(Number)
  const total = ano * 12 + (numero - 1) + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

/** 'AAAA-MM-DD' que existe no calendário (2026-02-31 não existe). */
export function diaValido(dia: string): boolean {
  if (!DIA.test(dia)) return false
  const d = new Date(`${dia}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === dia
}

/** Horário digitado ('08:30') ou vazio (dia todo). */
export function horaValida(hora: string): boolean {
  if (!hora) return true
  const m = /^(\d{2}):(\d{2})$/.exec(hora)
  return !!m && Number(m[1]) < 24 && Number(m[2]) < 60
}

/** 'ALL' → "Duas lojas" · 'PNZ' → "Loja PNZ". */
export function rotuloDaLoja(loja: string): string {
  return loja === 'ALL' ? 'Duas lojas' : `Loja ${loja}`
}

/** O que o banco recebe em salvar_evento_agenda (p_dados), já aparado. `hora` e `responsavel` vazios valem "dia todo" e "sem responsável". */
export interface DadosCompromisso {
  titulo: string
  tipo: string
  data: string
  hora: string
  /** PNZ, LEM ou ALL. */
  loja: string
  responsavel: string
}

const igual = (c: Compromisso, d: DadosCompromisso) =>
  c.titulo === d.titulo && c.tipo === d.tipo && c.data === d.data && (horaCurta(c.hora) ?? '') === d.hora && c.loja === d.loja && (c.responsavel ?? '') === d.responsavel

export type ConferenciaNovo = 'gravado' | 'nao_gravou' | 'indefinida'

/**
 * Compromisso novo, resposta perdida: gravou se hoje há mais compromissos iguais a este do que havia antes de enviar.
 * `antes` e `depois` são o mesmo dia lido do mesmo jeito; `depois` é null se a releitura também falhou.
 */
export function conferirNovo(dados: DadosCompromisso, antes: Compromisso[], depois: Compromisso[] | null): ConferenciaNovo {
  if (!depois) return 'indefinida'
  const n = (l: Compromisso[]) => l.filter((c) => igual(c, dados)).length
  return n(depois) > n(antes) ? 'gravado' : 'nao_gravou'
}

export type ConferenciaExclusao = 'excluido' | 'nao_excluiu' | 'indefinida'

/** Exclusão, resposta perdida: o compromisso sumiu do dia (foi excluído) ou continua lá. */
export function conferirExclusao(id: string, depois: Compromisso[] | null): ConferenciaExclusao {
  if (!depois) return 'indefinida'
  return depois.some((c) => c.id === id) ? 'nao_excluiu' : 'excluido'
}
