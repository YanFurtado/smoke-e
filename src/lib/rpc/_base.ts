// Base dos wrappers de RPC (dono: pdv-banco). Os arquivos por área são gerados por scripts/db/gerar-rpc.mjs.
import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase/cliente'
import type { Database } from '@/lib/supabase/tipos'

type Funcoes = Database['public']['Functions']
export type NomeRpc = keyof Funcoes
export type Args<N extends NomeRpc> = Funcoes[N] extends { Args: infer A } ? ([A] extends [never] ? undefined : A) : never
export type Retorno<N extends NomeRpc> = Funcoes[N] extends { Returns: infer R } ? R : never

/** Recusa de regra ou falha da chamada. `message` é o texto para a tela; `codigo` é estável para o código testar. */
export class ErroRpc extends Error {
  readonly codigo: string
  readonly detalhe?: string
  constructor(codigo: string, mensagem: string, detalhe?: string) {
    super(mensagem)
    this.name = 'ErroRpc'
    this.codigo = codigo
    this.detalhe = detalhe || undefined
  }
}

// Erros que não são recusa de regra (P0001) viram mensagens da casa.
const GENERICOS: Record<string, [string, string]> = {
  '23505': ['repetido', 'Já existe um registro com esses dados'],
  '23514': ['valor_invalido', 'Valor fora do permitido'],
  '23503': ['referencia_invalida', 'Registro ligado não encontrado'],
  '22P02': ['valor_invalido', 'Valor em formato inválido'],
  '42501': ['sem_permissao', 'Você não tem permissão para esta função'],
  PGRST301: ['sessao_expirada', 'Sessão expirada. Entre de novo'],
  PGRST302: ['sessao_expirada', 'Sessão expirada. Entre de novo'],
  PGRST202: ['rpc_inexistente', 'Função não encontrada no servidor'],
}

export function paraErroRpc(e: PostgrestError | Error | unknown): ErroRpc {
  if (e instanceof ErroRpc) return e
  const pe = e as Partial<PostgrestError> & { message?: string }
  if (pe && pe.code === 'P0001') return new ErroRpc(pe.hint || 'recusado', pe.message || 'Operação recusada', pe.details || undefined)
  if (pe && pe.code && GENERICOS[pe.code]) {
    const [codigo, msg] = GENERICOS[pe.code]
    return new ErroRpc(codigo, msg, pe.message)
  }
  if (pe?.message && /jwt|token/i.test(pe.message)) return new ErroRpc('sessao_expirada', 'Sessão expirada. Entre de novo', pe.message)
  if (pe?.message && /fetch|network|Failed to fetch|timeout/i.test(pe.message)) return new ErroRpc('sem_conexao', 'Sem conexão com o servidor', pe.message)
  return new ErroRpc('erro_servidor', 'Erro no servidor. Tente de novo', pe?.message)
}

/** Chama a RPC e lança ErroRpc em qualquer recusa. */
export async function chamar<N extends NomeRpc>(nome: N, args: Args<N> | undefined): Promise<Retorno<N>> {
  let resposta: { data: unknown; error: PostgrestError | null }
  try {
    const rpc = supabase.rpc as unknown as (n: string, a?: object) => PromiseLike<{ data: unknown; error: PostgrestError | null }>
    resposta = await rpc.call(supabase, nome as string, (args ?? undefined) as object | undefined)
  } catch (e) {
    throw paraErroRpc(e)
  }
  if (resposta.error) throw paraErroRpc(resposta.error)
  return resposta.data as Retorno<N>
}

/** Para RPCs que devolvem uma linha só (returns table de uma linha). */
export function primeira<T>(linhas: T): T extends (infer L)[] ? L : T {
  const lista = linhas as unknown as unknown[]
  if (!Array.isArray(lista) || lista.length === 0) throw new ErroRpc('sem_resultado', 'O servidor não devolveu resultado')
  return lista[0] as T extends (infer L)[] ? L : T
}
