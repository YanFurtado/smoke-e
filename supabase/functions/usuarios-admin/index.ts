// Função de borda usuarios-admin (Deno, Edge Runtime do Supabase). Lógica e contrato em ./logica.ts.
// Variáveis de ambiente (já existem no Edge Runtime do Supabase self-hosted): SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
// A service role fica só aqui, no servidor. Deploy e segredo: ver supabase/README.md.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { tratar, type Dependencias } from './logica.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const url = Deno.env.get('SUPABASE_URL')!
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!
  const servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const auth = req.headers.get('Authorization') ?? ''

  const comoUsuario = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
  const admin = createClient(url, servico, { auth: { persistSession: false, autoRefreshToken: false } })

  const d: Dependencias = {
    rpcComoUsuario: async (nome, args) => {
      const { data, error } = await comoUsuario.rpc(nome, args)
      return { data, error }
    },
    rpcServico: async (nome, args) => {
      const { data, error } = await admin.rpc(nome, args)
      return { data, error }
    },
    criarUsuarioAuth: async ({ email, password, nome }) => {
      const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: nome } })
      return error || !data.user ? { erro: error?.message ?? 'sem usuário' } : { id: data.user.id }
    },
    trocarSenhaAuth: async (authId, senha) => {
      const { error } = await admin.auth.admin.updateUserById(authId, { password: senha })
      return error ? { erro: error.message } : { ok: true }
    },
  }

  let corpo: unknown = null
  try {
    corpo = await req.json()
  } catch {
    corpo = null
  }
  const r = await tratar(req.method, auth.startsWith('Bearer '), corpo, d)
  return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { ...CORS, 'Content-Type': 'application/json' } })
})
