// Conferência das entradas das funções fiscais. Puro (sem Deno), testado no Vitest.
import type { CancelarEntrada, ConsultarEntrada, EmitirEntrada, InutilizarEntrada, SincronizarEntrada } from './contrato.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type Resultado<T> = { ok: true; valor: T } | { ok: false; erros: string[] }

function objeto(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function uuid(v: unknown, campo: string, erros: string[]): string {
  if (typeof v !== 'string' || !UUID.test(v)) erros.push(`${campo} deve ser um id (uuid)`)
  return String(v ?? '')
}

function justificativa(v: unknown, erros: string[]): string {
  const t = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : ''
  if (t.length < 15 || t.length > 255) erros.push('justificativa com 15 a 255 caracteres')
  return t
}

function token(v: unknown, erros: string[]): string | null {
  if (v === undefined || v === null || v === '') return null
  if (typeof v !== 'string' || !UUID.test(v)) erros.push('token_autorizacao inválido')
  return String(v)
}

export function chaveValida(chave: string): boolean {
  if (!/^\d{44}$/.test(chave) || chave.slice(20, 22) !== '65') return false
  // Dígito verificador da chave (módulo 11, pesos 2 a 9 da direita para a esquerda).
  let soma = 0
  let peso = 2
  for (let i = 42; i >= 0; i--) {
    soma += Number(chave[i]) * peso
    peso = peso === 9 ? 2 : peso + 1
  }
  const resto = soma % 11
  const dv = resto < 2 ? 0 : 11 - resto
  return dv === Number(chave[43])
}

export function validarEmitir(corpo: unknown): Resultado<EmitirEntrada> {
  const o = objeto(corpo)
  if (!o) return { ok: false, erros: ['corpo JSON obrigatório'] }
  const erros: string[] = []
  const nfce_id = uuid(o.nfce_id, 'nfce_id', erros)
  let contingencia: EmitirEntrada['contingencia'] = null
  if (o.contingencia !== undefined && o.contingencia !== null) {
    const c = objeto(o.contingencia)
    const motivo = typeof c?.motivo === 'string' ? c.motivo.trim() : ''
    if (motivo.length < 15 || motivo.length > 256) erros.push('contingencia.motivo com 15 a 256 caracteres')
    contingencia = { motivo }
  }
  return erros.length ? { ok: false, erros } : { ok: true, valor: { nfce_id, contingencia } }
}

export function validarConsultar(corpo: unknown): Resultado<ConsultarEntrada> {
  const o = objeto(corpo)
  if (!o) return { ok: false, erros: ['corpo JSON obrigatório'] }
  const erros: string[] = []
  const nfce_id = uuid(o.nfce_id, 'nfce_id', erros)
  return erros.length ? { ok: false, erros } : { ok: true, valor: { nfce_id } }
}

export function validarCancelar(corpo: unknown): Resultado<CancelarEntrada> {
  const o = objeto(corpo)
  if (!o) return { ok: false, erros: ['corpo JSON obrigatório'] }
  const erros: string[] = []
  const nfce_id = uuid(o.nfce_id, 'nfce_id', erros)
  const just = justificativa(o.justificativa, erros)
  const tk = token(o.token_autorizacao, erros)
  let chave_substituta: string | null = null
  if (o.chave_substituta !== undefined && o.chave_substituta !== null && o.chave_substituta !== '') {
    chave_substituta = String(o.chave_substituta).replace(/\D/g, '')
    if (!chaveValida(chave_substituta)) erros.push('chave_substituta: chave de NFC-e inválida (44 dígitos, modelo 65)')
  }
  return erros.length
    ? { ok: false, erros }
    : { ok: true, valor: { nfce_id, justificativa: just, token_autorizacao: tk, chave_substituta } }
}

export function validarInutilizar(corpo: unknown): Resultado<InutilizarEntrada> {
  const o = objeto(corpo)
  if (!o) return { ok: false, erros: ['corpo JSON obrigatório'] }
  const erros: string[] = []
  const loja_id = uuid(o.loja_id, 'loja_id', erros)
  const serie = Number(o.serie)
  const ini = Number(o.numero_inicial)
  const fim = Number(o.numero_final)
  if (!Number.isInteger(serie) || serie < 1 || serie > 889) erros.push('serie entre 1 e 889')
  if (!Number.isInteger(ini) || ini < 1) erros.push('numero_inicial inteiro a partir de 1')
  if (!Number.isInteger(fim) || fim < ini || fim > 999_999_999) erros.push('numero_final maior ou igual ao inicial')
  if (Number.isInteger(ini) && Number.isInteger(fim) && fim - ini >= 10_000) erros.push('faixa grande demais (até 10.000 números por pedido)')
  const just = justificativa(o.justificativa, erros)
  const tk = token(o.token_autorizacao, erros)
  return erros.length
    ? { ok: false, erros }
    : { ok: true, valor: { loja_id, serie, numero_inicial: ini, numero_final: fim, justificativa: just, token_autorizacao: tk } }
}

export function validarSincronizar(corpo: unknown): Resultado<SincronizarEntrada> {
  const o = objeto(corpo) ?? {}
  const erros: string[] = []
  const saida: SincronizarEntrada = {}
  if (o.loja_id !== undefined) saida.loja_id = uuid(o.loja_id, 'loja_id', erros)
  if (o.data !== undefined) {
    if (typeof o.data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.data)) erros.push('data no formato AAAA-MM-DD')
    else saida.data = o.data
  }
  return erros.length ? { ok: false, erros } : { ok: true, valor: saida }
}
