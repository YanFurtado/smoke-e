// Ligação real (Deno + supabase-js) das funções fiscais. Só os index.ts importam este arquivo; os
// handlers recebem a interface Deps e são testados com dublês.
//
// Segredos das functions (nunca no repositório): SUPABASE_URL, SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY, NFE_SERVICE_URL (http://nfe-service:8100), NFE_SERVICE_TOKEN,
// NFE_SERVICE_TIMEOUT_MS (≥ 2 × NFE_TIMEOUT_SEFAZ + 2 s + folga; padrão 60000 com os 20 s do serviço), CALC_RTC_URL (http://calculadora-rtc:8080/api), FISCAL_CRON_SEGREDO,
// FISCAL_ORIGENS (origens do navegador, separadas por vírgula; vazio = '*').
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import type { Deps, RetornoRpc } from './deps.ts'
import { cabecalhosCors, chamarServico, json } from './http.ts'

function env(nome: string, obrigatoria = true): string {
  const v = Deno.env.get(nome) ?? ''
  if (obrigatoria && !v) throw new Error(`variável ${nome} ausente nas functions`)
  return v
}

function origem(req: Request): string {
  const permitidas = env('FISCAL_ORIGENS', false).split(',').map((s) => s.trim()).filter(Boolean)
  if (!permitidas.length) return '*'
  const o = req.headers.get('origin') ?? ''
  return permitidas.includes(o) ? o : permitidas[0]
}

export function criarDeps(req: Request): Deps {
  const url = env('SUPABASE_URL')
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const comoUsuario = createClient(url, env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const admin = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const cfgServico = {
    url: env('NFE_SERVICE_URL'),
    token: env('NFE_SERVICE_TOKEN'),
    timeoutMs: Number(env('NFE_SERVICE_TIMEOUT_MS', false) || 60000),
  }
  return {
    async usuario() {
      if (!jwt) return null
      const { data, error } = await admin.auth.getUser(jwt)
      return error || !data?.user ? null : { id: data.user.id }
    },
    async rpcUsuario<T>(nome: string, args: Record<string, unknown>) {
      const { data, error } = await comoUsuario.rpc(nome, args)
      return (error ? { data: null, error: { code: error.code, message: error.message, hint: error.hint } } : { data, error: null }) as RetornoRpc<T>
    },
    async rpcServico<T>(nome: string, args: Record<string, unknown>) {
      const { data, error } = await admin.rpc(nome, args)
      if (error) console.error(`fiscal: rpc ${nome} falhou (${error.code ?? 'sem código'})`)
      return (error ? { data: null, error: { code: error.code, message: error.message, hint: error.hint } } : { data, error: null }) as RetornoRpc<T>
    },
    async lerComoUsuario<T>(tabela: string, colunas: string, filtro: Record<string, string>) {
      let q = comoUsuario.from(tabela).select(colunas)
      for (const [k, v] of Object.entries(filtro)) q = q.eq(k, v)
      const { data, error } = await q.maybeSingle()
      // Erro de leitura não vira "não achou": quem chamou decide com a informação certa (ex.: a chave anterior da nota).
      if (error) throw new Error(`falha ao ler ${tabela}`)
      return (data ?? null) as T | null
    },
    async baixar(bucket: string, caminho: string) {
      const { data, error } = await admin.storage.from(bucket).download(caminho)
      return error || !data ? null : new Uint8Array(await data.arrayBuffer())
    },
    async gravar(bucket: string, caminho: string, bytes: Uint8Array, tipo: string) {
      const { error } = await admin.storage.from(bucket).upload(caminho, bytes, { contentType: tipo, upsert: true })
      if (error) console.error(`fiscal: falha ao gravar ${bucket}/${caminho}`)
      return !error
    },
    async listar(bucket: string, pasta: string) {
      const { data, error } = await admin.storage.from(bucket).list(pasta, { limit: 1000 })
      if (error) throw new Error(`falha ao listar ${bucket}/${pasta}`)
      return (data ?? []).map((f) => `${pasta}/${f.name}`)
    },
    async eventoDeCancelamento(nfceId: string) {
      const { data, error } = await admin
        .from('eventos_fiscais')
        .select('id, situacao')
        .eq('nfce_id', nfceId)
        .in('tipo', ['cancelamento', 'cancelamento_substituicao'])
        .order('criado_em', { ascending: false })
        .limit(1)
      if (error) throw new Error('falha ao ler eventos_fiscais')
      return ((data ?? [])[0] ?? null) as { id: string; situacao: string } | null
    },
    async urlAssinada(bucket: string, caminho: string, segundos: number) {
      const { data, error } = await admin.storage.from(bucket).createSignedUrl(caminho, segundos)
      return error || !data ? null : data.signedUrl
    },
    servico: (rota, corpo) => chamarServico(cfgServico, rota, corpo),
    agora: () => new Date(),
  }
}

/** Deno.serve com CORS, só POST e sem vazar exceção (o corpo pode ter segredo cifrado). */
export function servir(tratar: (req: Request, corpo: unknown) => Promise<{ status: number; corpo: unknown }>): void {
  Deno.serve(async (req: Request) => {
    const cors = cabecalhosCors(origem(req))
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
    if (req.method !== 'POST') return json(405, { erro: 'use POST' }, cors)
    let corpo: unknown = {}
    try {
      const texto = await req.text()
      corpo = texto ? JSON.parse(texto) : {}
    } catch {
      return json(400, { erro: 'JSON inválido' }, cors)
    }
    try {
      const r = await tratar(req, corpo)
      return json(r.status, r.corpo, cors)
    } catch (e) {
      const id = crypto.randomUUID().slice(0, 8)
      console.error(`fiscal: falha ${id}: ${e instanceof Error ? e.name : 'erro'}`)
      return json(500, { erro: 'falha interna', id }, cors)
    }
  })
}

/** GET na calculadora da Receita da rede interna (versão fixa). */
export async function buscarCalculadora(caminho: string): Promise<{ status: number; corpo: unknown }> {
  const base = env('CALC_RTC_URL').replace(/\/$/, '')
  try {
    const r = await fetch(`${base}${caminho}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(60000) })
    return { status: r.status, corpo: await r.json().catch(() => null) }
  } catch {
    return { status: 0, corpo: null }
  }
}
