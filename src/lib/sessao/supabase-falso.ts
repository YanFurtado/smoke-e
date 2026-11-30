// Só para testes: um cliente Supabase falso com o que a sessão usa (rpc, from().select().order(), auth).
//
//   const f = vi.hoisted(() => ({ atual: null as null | SupabaseFalso }))
//   vi.mock('@/lib/supabase/cliente', async () => {
//     const { criarSupabaseFalso } = await import('@/lib/sessao/supabase-falso')
//     f.atual = criarSupabaseFalso()
//     return { supabase: f.atual.supabase }
//   })
import { vi } from 'vitest'

type Resposta = { data: unknown; error: null | { message: string; hint?: string | null; code?: string | null } }
type Ouvinte = (evento: string, sessao: { user: { id: string } } | null) => void

export interface ContaFalsa {
  email: string
  senha: string
  authId: string
}

export function criarSupabaseFalso() {
  const rpcs = new Map<string, (args: Record<string, unknown> | undefined) => Resposta | Promise<Resposta>>()
  const tabelas = new Map<string, unknown[]>()
  const contas: ContaFalsa[] = []
  const ouvintes: Ouvinte[] = []
  let falhaRede = false

  const emitir: Ouvinte = (evento, sessao) => {
    for (const o of ouvintes) o(evento, sessao)
  }

  const supabase = {
    rpc: vi.fn(async (nome: string, args?: Record<string, unknown>): Promise<Resposta> => {
      if (falhaRede) throw new TypeError('Failed to fetch')
      const f = rpcs.get(nome)
      return f ? f(args) : { data: null, error: null }
    }),
    from: vi.fn((tabela: string) => ({
      select: () => ({
        order: async (): Promise<Resposta> => ({ data: tabelas.get(tabela) ?? [], error: null }),
      }),
    })),
    auth: {
      onAuthStateChange: vi.fn((cb: Ouvinte) => {
        ouvintes.push(cb)
        return { data: { subscription: { unsubscribe: vi.fn() } } }
      }),
      signInWithPassword: vi.fn(async ({ email, password }: { email: string; password: string }) => {
        if (falhaRede) {
          return { data: { user: null, session: null }, error: Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError', status: 0 }) }
        }
        const c = contas.find((x) => x.email === email && x.senha === password)
        if (!c) {
          return {
            data: { user: null, session: null },
            error: Object.assign(new Error('Invalid login credentials'), { name: 'AuthApiError', status: 400, code: 'invalid_credentials' }),
          }
        }
        const user = { id: c.authId }
        setTimeout(() => emitir('SIGNED_IN', { user }), 0)
        return { data: { user, session: { user } }, error: null }
      }),
      signOut: vi.fn(async () => {
        setTimeout(() => emitir('SIGNED_OUT', null), 0)
        return { error: null }
      }),
    },
  }

  return {
    supabase,
    rpcs,
    tabelas,
    contas,
    emitir,
    definirFalhaRede: (v: boolean) => {
      falhaRede = v
    },
    /** Limpa respostas, contas e chamadas (mantém os ouvintes do Auth). */
    limpar: () => {
      rpcs.clear()
      tabelas.clear()
      contas.length = 0
      falhaRede = false
      supabase.rpc.mockClear()
      supabase.from.mockClear()
      supabase.auth.signInWithPassword.mockClear()
      supabase.auth.signOut.mockClear()
    },
  }
}

export type SupabaseFalso = ReturnType<typeof criarSupabaseFalso>

/** Resposta de minha_sessao() no formato do banco. */
export function minhaSessaoFalsa(o: {
  id?: string
  nome?: string
  login?: string
  principal?: boolean
  perfil?: string
  lojaId?: string | null
  permissoes?: string[]
  lojas?: { id: string; codigo: string; nome: string; uf: string }[]
  terminalFixo?: { id: string; numero: number; nome: string; loja_id: string; serie_nfce: number } | null
} = {}) {
  return {
    usuario: { id: o.id ?? 'u-1', nome: o.nome ?? 'Lucas', login: o.login ?? 'lucas', email: 'lucas@exemplo.test', principal: o.principal ?? false },
    perfil: { id: 'p-1', codigo: o.perfil ?? 'gerente', nome: 'Gerente', eh_administrador: false, autoriza_caixa: true, limite_desconto: '20.00' },
    loja_id: o.lojaId === undefined ? 'loja-pnz' : o.lojaId,
    lojas: o.lojas ?? [{ id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', uf: 'PE' }],
    terminal_fixo: o.terminalFixo ?? null,
    permissoes: o.permissoes ?? ['host.acessar', 'host.inicio'],
    agora: '2026-11-30T10:00:00-03:00',
  }
}
