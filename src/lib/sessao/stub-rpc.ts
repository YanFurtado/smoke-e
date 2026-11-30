// Chamadas ao banco usadas pela sessão. As RPCs já existem na migração 0100 (onda0/banco), mas os
// wrappers de src/lib/rpc/ ainda não saíram: trocar por eles na junção (mesmas assinaturas).
import { supabase } from '@/lib/supabase/cliente'

/** Retorno de public.minha_sessao() (jsonb). */
export interface MinhaSessaoBruta {
  usuario: { id: string; nome: string; login: string; email: string | null; principal: boolean }
  perfil: {
    id: string
    codigo: string
    nome: string
    eh_administrador: boolean
    autoriza_caixa: boolean
    limite_desconto: number | string
  } | null
  loja_id: string | null
  lojas: { id: string; codigo: string; nome: string; uf: string }[]
  terminal_fixo: { id: string; numero: number; nome: string; loja_id: string; serie_nfce: number } | null
  permissoes: string[]
  agora: string
}

export interface LojaLinha {
  id: string
  codigo: string
  nome: string
  cidade: string | null
  uf: string
}

export interface TerminalLinha {
  id: string
  loja_id: string
  numero: number
  nome: string
  serie_nfce: number
  ativo: boolean
}

export type AcaoAcesso = 'entrar' | 'sair' | 'tela'

/** Erro como o PostgREST devolve (hint = código estável de interno.erro). */
export interface ErroBanco {
  message: string
  hint?: string | null
  code?: string | null
  details?: string | null
}

function falhar(error: ErroBanco): never {
  throw Object.assign(new Error(error.message), { hint: error.hint, code: error.code, details: error.details })
}

/** public.minha_sessao(): usuário logado, perfil, lojas visíveis, terminal fixo e permissões efetivas. */
export async function minhaSessao(): Promise<MinhaSessaoBruta> {
  const { data, error } = await supabase.rpc('minha_sessao')
  if (error) falhar(error)
  return data as unknown as MinhaSessaoBruta
}

/** public.email_do_login(p_login) (anon): e-mail do Auth para o login digitado; null se não existe ou inativo. */
export async function emailDoLogin(login: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('email_do_login', { p_login: login })
  if (error) falhar(error)
  return (data as string | null) ?? null
}

/** public.registrar_acesso(p_tela, p_acao): log de acessos do HOST. */
export async function registrarAcessoRpc(tela: string | null, acao: AcaoAcesso): Promise<void> {
  const { error } = await supabase.rpc('registrar_acesso', { p_tela: tela as unknown as string, p_acao: acao })
  if (error) falhar(error)
}

/** public.agora() (anon): hora do servidor. Serve também para saber se o servidor responde. */
export async function agoraServidor(): Promise<string> {
  const { data, error } = await supabase.rpc('agora')
  if (error) falhar(error)
  return data as string
}

/** Leitura direta de lojas (RLS: só as visíveis). Traz a cidade, que minha_sessao() não manda. */
export async function lerLojas(): Promise<LojaLinha[]> {
  const { data, error } = await supabase.from('lojas').select('id, codigo, nome, cidade, uf').order('codigo')
  if (error) falhar(error)
  return (data ?? []) as LojaLinha[]
}

/** Leitura direta de terminais (RLS: das lojas visíveis). */
export async function lerTerminais(): Promise<TerminalLinha[]> {
  const { data, error } = await supabase.from('terminais').select('id, loja_id, numero, nome, serie_nfce, ativo').order('numero')
  if (error) falhar(error)
  return (data ?? []) as TerminalLinha[]
}
