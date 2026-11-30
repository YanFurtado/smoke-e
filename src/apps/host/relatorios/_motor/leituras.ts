// O que o motor de relatórios lê do banco. Tudo LEITURA: abrir relatório não grava nada
// (as RPCs de relatório são `stable`, e o Postgres não deixa função stable alterar dados).
// Imports tardios: o cliente do Supabase só carrega quando a tela abre (os testes do motor não precisam dele).

import type { Relatorio } from '@/lib/rpc/tipos-retorno'
import type { EmpresaEmissora, FiltrosRelatorio } from './tipos'

export interface Operador {
  id: string
  nome: string
}

/** Loja de trabalho da sessão (src/lib/sessao). */
export interface LojaDaSessao {
  id: string
  sigla: string
  nome: string
  uf: string
  cidade: string | null
}

/** Hora do servidor (`agora()`), pelo wrapper da sessão. Nunca o relógio do computador. */
export async function agoraDoServidor(): Promise<string> {
  const { agoraServidor } = await import('@/lib/sessao')
  const agora = await agoraServidor()
  if (typeof agora !== 'string' || !agora) throw new Error('Sem a hora do servidor')
  return agora
}

/** Nome fantasia e CNPJ da loja (leitura de `lojas`, liberada por RLS). Sem a leitura: nome curto e "CNPJ a informar". */
export async function empresaDaLoja(loja: LojaDaSessao): Promise<EmpresaEmissora> {
  const base: EmpresaEmissora = { nomeFantasia: loja.nome, loja: loja.sigla, cidade: loja.cidade ?? '', uf: loja.uf, cnpj: null }
  try {
    const { supabase } = await import('@/lib/supabase/cliente')
    const { data, error } = await supabase.from('lojas').select('nome_fantasia, cnpj').eq('id', loja.id).limit(1)
    const linha = !error && Array.isArray(data) ? (data[0] as { nome_fantasia?: string; cnpj?: string | null } | undefined) : undefined
    return linha ? { ...base, nomeFantasia: linha.nome_fantasia || base.nomeFantasia, cnpj: linha.cnpj ?? null } : base
  } catch {
    return base
  }
}

/** Usuários cadastrados para o filtro Operador (leitura de `usuarios`, liberada por RLS a todo usuário logado). */
export async function listarOperadores(): Promise<Operador[]> {
  const { supabase } = await import('@/lib/supabase/cliente')
  const { data, error } = await supabase.from('usuarios').select('id, nome').order('nome')
  if (error) throw new Error('Não foi possível ler os usuários')
  return ((data ?? []) as Operador[]).map((o) => ({ id: o.id, nome: o.nome }))
}

/** RPC `relatorio(p_codigo, p_loja_id, p_de, p_ate, p_operador_id, p_produto_id)`. */
export async function lerRelatorio(codigo: string, f: FiltrosRelatorio, lojaId: string): Promise<Relatorio> {
  const { relatorio } = await import('@/lib/rpc')
  return relatorio({
    p_codigo: codigo,
    p_loja_id: lojaId,
    p_de: f.inicio,
    p_ate: f.fim,
    ...(f.operadorId ? { p_operador_id: f.operadorId } : {}),
    ...(f.produtoId ? { p_produto_id: f.produtoId } : {}),
  })
}

/** Código estável de um ErroRpc (sem importar o cliente). */
export function codigoDoErro(e: unknown): string | null {
  return e && typeof e === 'object' && 'codigo' in e && typeof (e as { codigo: unknown }).codigo === 'string' ? (e as { codigo: string }).codigo : null
}
