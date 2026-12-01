// O que os handlers precisam do mundo de fora. Em produção: ./supabase.ts (Deno + supabase-js);
// nos testes: dublês em memória. Assim a regra de cada função roda no Vitest sem Deno.
import type { RespostaServico } from './http.ts'

export interface ErroRpc {
  code?: string
  message: string
  /** Código estável do erro de regra do banco (interno.erro → P0001 grava o código no hint: senha_supervisor, token_usado…). */
  hint?: string
}

export type RetornoRpc<T> = { data: T; error: null } | { data: null; error: ErroRpc }

export interface Deps {
  /** Usuário do JWT do pedido (null = não autenticado). */
  usuario(): Promise<{ id: string } | null>
  /** RPC executada COMO O USUÁRIO (RLS e permissões do banco valem). */
  rpcUsuario<T>(nome: string, args: Record<string, unknown>): Promise<RetornoRpc<T>>
  /** RPC com service_role (só as de nível 'servico'). */
  rpcServico<T>(nome: string, args: Record<string, unknown>): Promise<RetornoRpc<T>>
  /** Lê uma tabela/visão COMO O USUÁRIO (RLS). */
  lerComoUsuario<T>(tabela: string, colunas: string, filtro: Record<string, string>): Promise<T | null>
  baixar(bucket: string, caminho: string): Promise<Uint8Array | null>
  gravar(bucket: string, caminho: string, bytes: Uint8Array, tipo: string): Promise<boolean>
  /** Caminhos dos arquivos de uma pasta do bucket (service_role). Lança se o Storage falhar. */
  listar(bucket: string, pasta: string): Promise<string[]>
  /** Último evento de cancelamento da nota (service_role): onde registrar o retorno quando a consulta acha a nota cancelada. */
  eventoDeCancelamento(nfceId: string): Promise<{ id: string; situacao: string } | null>
  /** URL assinada curta de um arquivo do bucket privado (service_role). */
  urlAssinada(bucket: string, caminho: string, segundos: number): Promise<string | null>
  servico(rota: string, corpo: Record<string, unknown>): Promise<RespostaServico>
  /** Só para nomear pastas; prazos e datas fiscais vêm do banco (agora()). */
  agora(): Date
}

export const BUCKET_FISCAL = 'fiscal'
export const BUCKET_CERTIFICADOS = 'fiscal-certificados'

/** Código estável para a tela decidir o próximo passo (ex.: senha_administrador abre a senha do administrador). Só erro de regra do banco (P0001). */
export function codigoDoErroRpc(e: ErroRpc): { codigo?: string } {
  return e.code === 'P0001' && e.hint ? { codigo: e.hint } : {}
}

/** Erro do banco vira 4xx com a mensagem de interno.erro (já pensada para a tela). */
export function statusDoErroRpc(e: ErroRpc): number {
  if (e.code === '42501' || /permiss|autoriza/i.test(e.message)) return 403
  if (e.code === 'P0002' || /n[aã]o encontrad|inexistente/i.test(e.message)) return 404
  return 422
}
