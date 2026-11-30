/**
 * Banco nos testes de ponta a ponta.
 *
 * O Supabase da VPS é o único banco e nenhum teste pode deixar dado para trás. Por isso, por padrão,
 * o `test` de ./teste.ts barra toda escrita que sai do navegador para o Supabase (POST/PATCH/PUT/DELETE em
 * /rest/v1, /auth/v1, /storage/v1, /functions/v1). Leitura (GET) passa. Uma RPC só passa se estiver em
 * `rpcsDeLeitura` ou se o teste a simular com `simularRpc`.
 */
import type { BrowserContext, Page, Request, Route } from '@playwright/test'

const RE_SUPABASE = /\/(rest|auth|storage|functions)\/v1\//
const LEITURA = new Set(['GET', 'HEAD', 'OPTIONS'])

function nomeRpc(url: string): string | undefined {
  return /\/rest\/v1\/rpc\/([^/?#]+)/.exec(new URL(url).pathname)?.[1]
}

function cabecalhosCors(req: Request): Record<string, string> {
  const h = req.headers()
  return {
    'access-control-allow-origin': h['origin'] ?? '*',
    'access-control-allow-credentials': 'true',
    'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    'access-control-allow-headers': h['access-control-request-headers'] ?? '*',
  }
}

/** Barra escrita no Supabase neste contexto. Cada pedido barrado entra em `barradas` ("POST /rest/v1/rpc/x"). */
export async function protegerBanco(contexto: BrowserContext, barradas: string[], rpcsDeLeitura: readonly string[]) {
  await contexto.route(
    (url) => RE_SUPABASE.test(url.pathname),
    async (route) => {
      const req = route.request()
      const rpc = nomeRpc(req.url())
      if (LEITURA.has(req.method()) || (rpc && rpcsDeLeitura.includes(rpc))) return route.fallback()
      barradas.push(`${req.method()} ${new URL(req.url()).pathname}`)
      return route.abort('blockedbyclient')
    },
  )
}

export interface OpcoesSimulacao {
  status?: number
}

/**
 * Responde a RPC `nome` (POST /rest/v1/rpc/<nome>) sem ir ao banco.
 * `resposta` pode ser o valor (vira JSON) ou uma função que recebe o corpo enviado.
 * Devolve a lista dos corpos recebidos, para conferir com que argumentos a tela chamou.
 */
export async function simularRpc<T>(
  pagina: Page,
  nome: string,
  resposta: T | ((corpo: unknown) => T | Promise<T>),
  opcoes: OpcoesSimulacao = {},
): Promise<unknown[]> {
  const chamadas: unknown[] = []
  await pagina.route(
    (url) => url.pathname.endsWith(`/rest/v1/rpc/${nome}`),
    async (route: Route) => {
      const req = route.request()
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cabecalhosCors(req) })
      let corpo: unknown = null
      try {
        corpo = req.postDataJSON()
      } catch {
        corpo = req.postData()
      }
      chamadas.push(corpo)
      const valor = typeof resposta === 'function' ? await (resposta as (c: unknown) => T | Promise<T>)(corpo) : resposta
      return route.fulfill({ status: opcoes.status ?? 200, headers: cabecalhosCors(req), json: valor })
    },
  )
  return chamadas
}

/**
 * Relógio nos testes de ponta a ponta.
 * - navegador: `page.clock` começa no instante dado e anda sozinho; avance com
 *   `page.clock.fastForward('00:30')` ou `page.clock.runFor(ms)`. Com `parado: true` a hora fica fixa
 *   (bom para capturas: o relógio com segundos sai sempre igual).
 * - servidor: a RPC `agora` (public.agora() pelo PostgREST) responde a mesma hora do relógio do navegador.
 * Chame antes do `page.goto`. Sempre com fuso: '2026-12-01T23:59:00-03:00'.
 */
export async function fixarHora(
  pagina: Page,
  quando: string | Date,
  opcoes: { parado?: boolean; servidor?: boolean } = {},
) {
  const instante = new Date(quando)
  if (Number.isNaN(instante.getTime())) throw new Error(`fixarHora: data inválida ${String(quando)}`)
  if (opcoes.parado) await pagina.clock.setFixedTime(instante)
  else await pagina.clock.install({ time: instante })
  if (opcoes.servidor !== false) {
    await simularRpc(pagina, 'agora', () => pagina.evaluate(() => new Date().toISOString()))
  }
}
