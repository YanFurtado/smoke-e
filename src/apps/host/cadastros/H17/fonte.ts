// Onde a H17 lê e grava. Real: tabelas formas_pagamento e contas (RLS por loja) e a RPC salvar_forma_pagamento.
// Testes e vitrine trocam por memória com usarFonteH17().
import { paraErroRpc, salvarFormaPagamento } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import type { FonteAutorizacao } from '@/lib/sessao'

export type TipoForma = 'credito' | 'debito' | 'pix' | 'dinheiro' | 'vale' | 'outro' | 'prazo' | 'credito_cliente'

export interface FormaH17 {
  id: string
  tipo: TipoForma
  nome: string
  maquininha: string | null
  conta_id: string | null
  taxa_pct: number
  recebe_em_dias: number
  aceita_troco: boolean
  permite_parcelar: boolean
  max_parcelas: number
  ativa: boolean
  fixa: boolean
  ordem: number
  criado_em: string
}

export interface ContaH17 {
  id: string
  nome: string
  tipo: 'caixa' | 'pix' | 'banco'
  ativa: boolean
}

/** O que vai em p_dados (sem id, loja, fixa, criado_em). */
export type DadosForma = Pick<FormaH17, 'tipo' | 'nome' | 'maquininha' | 'conta_id' | 'taxa_pct' | 'recebe_em_dias' | 'aceita_troco' | 'permite_parcelar' | 'max_parcelas' | 'ativa'>

export interface FonteH17 {
  formas(lojaId: string): Promise<FormaH17[]>
  contas(lojaId: string): Promise<ContaH17[]>
  salvar(id: string | null, lojaId: string, dados: Partial<DadosForma>, token: string | null): Promise<string>
  /** Testes e vitrine: quem autoriza e o token (padrão: RPCs autorizadores/autorizar). */
  autorizacao?: FonteAutorizacao
}

type Consulta = PromiseLike<{ data: unknown; error: unknown }>
interface Db {
  from: (t: string) => { select: (c: string) => { eq: (c: string, v: string) => { order: (c: string) => Consulta } } }
}

async function ler<T>(c: Consulta): Promise<T[]> {
  const { data, error } = await c
  if (error) throw paraErroRpc(error)
  return (data ?? []) as T[]
}

export const fonteReal: FonteH17 = {
  async formas(lojaId) {
    const db = supabase as unknown as Db
    const linhas = await ler<FormaH17>(
      db.from('formas_pagamento').select('id,tipo,nome,maquininha,conta_id,taxa_pct,recebe_em_dias,aceita_troco,permite_parcelar,max_parcelas,ativa,fixa,ordem,criado_em').eq('loja_id', lojaId).order('ordem'),
    )
    return linhas.map((f) => ({ ...f, taxa_pct: Number(f.taxa_pct) }))
  },
  async contas(lojaId) {
    const db = supabase as unknown as Db
    return await ler<ContaH17>(db.from('contas').select('id,nome,tipo,ativa').eq('loja_id', lojaId).order('nome'))
  },
  async salvar(id, lojaId, dados, token) {
    return await salvarFormaPagamento({
      p_id: (id ?? null) as unknown as string,
      p_loja_id: lojaId,
      p_dados: dados as never,
      ...(token ? { p_token: token } : {}),
    })
  },
}

let atual: FonteH17 = fonteReal
export const fonteH17 = (): FonteH17 => atual
export function usarFonteH17(f?: FonteH17) {
  atual = f ?? fonteReal
}
