// Onde a interface está rodando: app instalado (Tauri) ou navegador.
//
// Não importamos @tauri-apps/api: o app liga `withGlobalTauri` e a ponte fica
// em window.__TAURI__ (ou __TAURI_INTERNALS__, que o Tauri 2 injeta sempre).
// Assim o front do navegador não carrega nada do app.

interface PonteTauri {
  invoke<T>(comando: string, args?: Record<string, unknown>): Promise<T>
}

declare global {
  interface Window {
    __TAURI__?: { core?: PonteTauri }
    __TAURI_INTERNALS__?: PonteTauri
  }
}

function ponte(): PonteTauri | null {
  if (typeof window === 'undefined') return null
  const global = window.__TAURI__?.core
  if (global && typeof global.invoke === 'function') return global
  const interna = window.__TAURI_INTERNALS__
  if (interna && typeof interna.invoke === 'function') return interna
  return null
}

/** true no app instalado (Windows). No app, o F11 abre o menu; no navegador, use o botão ☰. */
export function ehAppInstalado(): boolean {
  return ponte() !== null
}

export class ErroDispositivo extends Error {
  constructor(
    readonly codigo:
      | 'sem_app'
      | 'sem_impressora'
      | 'sem_suporte'
      | 'impressora_nao_responde'
      | 'cancelado'
      | 'falha',
    mensagem: string,
    readonly causa?: unknown,
  ) {
    super(mensagem)
    this.name = 'ErroDispositivo'
  }
}

/** Chama um comando do app instalado (ver desktop/src-tauri/src). */
export async function invocarApp<T>(comando: string, args?: Record<string, unknown>): Promise<T> {
  const p = ponte()
  if (!p) throw new ErroDispositivo('sem_app', 'Disponível só no app instalado')
  try {
    return await p.invoke<T>(comando, args)
  } catch (e) {
    const msg = typeof e === 'string' ? e : (e as Error)?.message ?? String(e)
    throw new ErroDispositivo('falha', msg, e)
  }
}
