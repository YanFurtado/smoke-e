// Tradução dos erros do Auth e do banco para mensagens da tela.
import { ErroSessao } from './tipos'

const SEM_CONEXAO = 'Sem conexão com o servidor'
export const MSG_CREDENCIAIS = 'Usuário ou senha incorretos'

function pareceRede(e: unknown): boolean {
  if (!e || typeof e !== 'object') return false
  const nome = String((e as { name?: unknown }).name ?? '')
  const msg = String((e as { message?: unknown }).message ?? '').toLowerCase()
  const status = (e as { status?: unknown }).status
  return (
    nome === 'AuthRetryableFetchError' ||
    (nome === 'TypeError' && msg.includes('fetch')) ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    status === 0
  )
}

/** Erro do signInWithPassword (AuthError do supabase-js). */
export function erroDoAuth(e: unknown): ErroSessao {
  if (e instanceof ErroSessao) return e
  if (pareceRede(e)) return new ErroSessao('sem_conexao', SEM_CONEXAO)
  const status = (e as { status?: number } | null)?.status
  const codigo = (e as { code?: string } | null)?.code
  if (status === 429 || codigo === 'over_request_rate_limit') {
    return new ErroSessao('muitas_tentativas', 'Muitas tentativas. Aguarde um minuto e tente de novo')
  }
  // invalid_credentials, email_not_confirmed, user_banned e afins: não diz qual dos dois errou.
  return new ErroSessao('credenciais', MSG_CREDENCIAIS)
}

/** Erro de RPC (PostgREST): hint traz o código de interno.erro. */
export function erroDoBanco(e: unknown): ErroSessao {
  if (e instanceof ErroSessao) return e
  if (pareceRede(e)) return new ErroSessao('sem_conexao', SEM_CONEXAO)
  const hint = (e as { hint?: string | null } | null)?.hint ?? ''
  const msg = (e as { message?: string } | null)?.message ?? ''
  switch (hint) {
    case 'sem_cadastro':
      return new ErroSessao('sem_cadastro', msg || 'Usuário sem cadastro no sistema')
    case 'usuario_inativo':
      return new ErroSessao('usuario_inativo', msg || 'Usuário inativo')
    case 'nao_autenticado':
      return new ErroSessao('nao_autenticado', msg || 'Entre no sistema para continuar')
    default:
      return new ErroSessao('desconhecido', msg ? `Não foi possível carregar o usuário: ${msg}` : 'Não foi possível carregar o usuário')
  }
}
