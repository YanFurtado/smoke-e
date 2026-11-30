// Situação da conexão com o servidor. Trazido de erp-system/src/lib/offline/conexao.ts.
//
// navigator.onLine mente: responde "true" para qualquer placa de rede ligada.
// Wi-Fi sem internet, roteador sem link e Supabase fora do ar são "online"
// para o navegador, e são exatamente os casos em que o caixa trava. O estado
// real é: o navegador acha que há rede E a última conversa com o servidor deu
// certo. Quem descobre a queda de verdade é a própria venda que falhou, por
// isso `marcarFalhaDeRede` é exportado.
//
// A sonda padrão chama a RPC pública `agora()` (hora do servidor). Além de
// dizer se o servidor responde, ela guarda a diferença entre o relógio do
// servidor e o do aparelho: `estimarHoraServidor()` serve para mostrar a hora
// quando não há conexão. Regra de prazo continua sendo do banco.

import { useEffect, useState } from 'react'

type Ouvinte = (online: boolean) => void

/** Devolve true se o servidor respondeu. Pode devolver a hora do servidor (ISO) para acertar o relógio. */
export type Sonda = () => Promise<{ online: boolean; horaServidor?: string }>

export const TEXTO_CONEXAO = {
  online: 'Servidor conectado',
  offline: 'Sem conexão com o servidor',
} as const

let onlineAtual = typeof navigator === 'undefined' ? true : navigator.onLine
let diferencaRelogioMs: number | null = null
const ouvintes = new Set<Ouvinte>()

function definir(v: boolean) {
  if (v === onlineAtual) return
  onlineAtual = v
  ouvintes.forEach((f) => f(v))
}

export const estaOnline = () => onlineAtual

/** Chamado por quem tentou falar com o servidor e levou erro de rede. */
export function marcarFalhaDeRede() {
  definir(false)
}

export function marcarSucessoDeRede() {
  definir(true)
}

/** Ouve as mudanças. Devolve a função que para de ouvir. */
export function ouvirConexao(f: Ouvinte): () => void {
  ouvintes.add(f)
  return () => ouvintes.delete(f)
}

/** Erro de rede e erro de regra de negócio pedem tratamentos opostos. */
export function ehErroDeRede(err: unknown): boolean {
  if (!err) return false
  if (err instanceof TypeError) return true // fetch derrubado
  const e = err as { message?: unknown; status?: unknown; code?: unknown; name?: unknown }
  if (e.name === 'AbortError' || e.name === 'TimeoutError') return true
  if (typeof e.status === 'number' && (e.status === 0 || e.status === 502 || e.status === 503 || e.status === 504)) return true
  const msg = String(e.message ?? err).toLowerCase()
  return [
    'failed to fetch',
    'fetch failed',
    'networkerror',
    'network request failed',
    'load failed',
    'timeout',
    'timed out',
    'aborted',
    'econnrefused',
    'econnreset',
    'enotfound',
    'err_internet_disconnected',
  ].some((t) => msg.includes(t))
}

/** Sonda padrão: RPC pública `agora()` do pdv-banco. Importa o cliente só quando roda. */
const sondaPadrao: Sonda = async () => {
  const { supabase } = await import('@/lib/supabase/cliente')
  const { data, error, status } = await supabase.rpc('agora')
  if (error) return { online: !ehErroDeRede({ ...error, status }) }
  return { online: true, horaServidor: typeof data === 'string' ? data : undefined }
}

let sonda: Sonda = sondaPadrao

/** Troca a sonda (teste ou outro servidor). `null` volta à padrão. */
export function configurarSonda(nova: Sonda | null) {
  sonda = nova ?? sondaPadrao
}

/** Bate no servidor de verdade: é a única resposta confiável. */
export async function sondar(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    definir(false)
    return false
  }
  try {
    const antes = Date.now()
    const r = await sonda()
    if (r.horaServidor) {
      const servidor = Date.parse(r.horaServidor)
      if (!Number.isNaN(servidor)) diferencaRelogioMs = servidor - (antes + Date.now()) / 2
    }
    definir(r.online)
    return r.online
  } catch (e) {
    definir(!ehErroDeRede(e))
    return onlineAtual
  }
}

/**
 * Hora do servidor estimada pelo relógio do aparelho e pela última sonda.
 * `null` se nunca houve sonda com hora. Só para exibição e para registrar
 * quando a venda offline aconteceu: o servidor grava a própria hora ao receber.
 */
export function estimarHoraServidor(): Date | null {
  return diferencaRelogioMs === null ? null : new Date(Date.now() + diferencaRelogioMs)
}

/** Situação da conexão para o rodapé: "Servidor conectado" ou "Sem conexão com o servidor". */
export function useConexao(opcoes: { intervaloOfflineMs?: number } = {}) {
  const [online, setOnline] = useState(onlineAtual)
  const intervalo = opcoes.intervaloOfflineMs ?? 15_000

  useEffect(() => {
    const parar = ouvirConexao(setOnline)
    const aoVoltar = () => void sondar()
    const aoCair = () => definir(false)
    window.addEventListener('online', aoVoltar)
    window.addEventListener('offline', aoCair)
    // Offline, sonda de tempo em tempo: a rede pode voltar sem o navegador perceber.
    const timer = window.setInterval(() => {
      if (!onlineAtual) void sondar()
    }, intervalo)
    setOnline(onlineAtual)
    void sondar()
    return () => {
      parar()
      window.removeEventListener('online', aoVoltar)
      window.removeEventListener('offline', aoCair)
      window.clearInterval(timer)
    }
  }, [intervalo])

  return { online, texto: online ? TEXTO_CONEXAO.online : TEXTO_CONEXAO.offline }
}

/** Só para testes. */
export function _zerarConexao(online = true) {
  onlineAtual = online
  diferencaRelogioMs = null
  ouvintes.clear()
  sonda = sondaPadrao
}
