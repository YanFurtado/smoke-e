// Onde a H22 lê e grava. Real: integracoes, contas e backups (RLS) e a RPC salvar_integracao.
// Testes e vitrine trocam por memória com usarFonteH22().
import { paraErroRpc, salvarIntegracao } from '@/lib/rpc'
import { agoraServidor } from '@/lib/sessao'
import { supabase } from '@/lib/supabase/cliente'
import type { Config, ContaH22, Integracao, SituacaoIntegracao, TipoIntegracao } from './regras'

export interface DadosH22 {
  integracoes: Integracao[]
  contas: ContaH22[]
  /** Última cópia concluída (ISO) ou null. */
  ultimaCopia: string | null
  /** Hora do servidor (ISO). */
  agora: string
}

export interface FonteH22 {
  carregar(lojaId: string): Promise<DadosH22>
  salvar(lojaId: string, tipo: TipoIntegracao, config: Config, token: string | null): Promise<void>
  autorizacao?: import('@/lib/sessao').FonteAutorizacao
}

type Consulta = PromiseLike<{ data: unknown; error: unknown }>
type Filtro = Consulta & { eq: (c: string, v: string) => Filtro; order: (c: string, o?: object) => Filtro; limit: (n: number) => Consulta }
interface Db {
  from: (t: string) => { select: (c: string) => Filtro }
}

async function ler<T>(c: Consulta): Promise<T[]> {
  const { data, error } = await c
  if (error) throw paraErroRpc(error)
  return (data ?? []) as T[]
}

export const fonteReal: FonteH22 = {
  async carregar(lojaId) {
    const db = supabase as unknown as Db
    const [linhas, contas, agora] = await Promise.all([
      ler<{ tipo: TipoIntegracao; situacao: SituacaoIntegracao; configuracao: Config | null }>(db.from('integracoes').select('tipo,situacao,configuracao').eq('loja_id', lojaId)),
      ler<ContaH22>(db.from('contas').select('id,nome,tipo,ativa').eq('loja_id', lojaId).order('nome')),
      agoraServidor(),
    ])
    // Última cópia: só quem tem backup.fazer lê (RLS); sem permissão, o cartão mostra "nenhuma ainda".
    let ultimaCopia: string | null = null
    try {
      const b = await ler<{ criado_em: string }>(db.from('backups').select('criado_em').eq('situacao', 'concluido').order('criado_em', { ascending: false }).limit(1) as Consulta)
      ultimaCopia = b[0]?.criado_em ?? null
    } catch {
      ultimaCopia = null
    }
    return {
      integracoes: linhas.map((l) => ({ tipo: l.tipo, situacao: l.situacao, configuracao: l.configuracao ?? {} })),
      contas,
      ultimaCopia,
      agora,
    }
  },
  async salvar(lojaId, tipo, config, token) {
    await salvarIntegracao({ p_loja_id: lojaId, p_tipo: tipo, p_configuracao: config, ...(token ? { p_token: token } : {}) })
  },
}

let atual: FonteH22 = fonteReal
export const fonteH22 = (): FonteH22 => atual
export function usarFonteH22(f?: FonteH22) {
  atual = f ?? fonteReal
}
