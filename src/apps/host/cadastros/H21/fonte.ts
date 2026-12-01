// Onde a H21 lê e grava. Real: tabela fornecedores (RLS) e as RPCs salvar_fornecedor e excluir_fornecedor.
// Testes e vitrine trocam por memória com usarFonteH21().
import { excluirFornecedor, paraErroRpc, salvarFornecedor } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import type { Fornecedor, FormFornecedor } from './regras'
import { paraBanco } from './regras'

export interface FonteH21 {
  listar(): Promise<Fornecedor[]>
  /** Quantos produtos usam este fornecedor (sai do cadastro deles ao excluir). */
  produtosLigados(id: string): Promise<number>
  /** id nulo = novo. Devolve o id. */
  salvar(id: string | null, dados: FormFornecedor): Promise<string>
  excluir(id: string): Promise<void>
}

type Consulta = PromiseLike<{ data?: unknown; error: unknown; count?: number | null }>
interface Db {
  from: (t: string) => {
    select: (c: string, o?: { count: 'exact'; head: true }) => {
      is: (c: string, v: null) => { order: (c: string) => Consulta }
      eq: (c: string, v: string) => Consulta
    }
  }
}

export const fonteReal: FonteH21 = {
  async listar() {
    const db = supabase as unknown as Db
    const { data, error } = await db.from('fornecedores').select('id,razao_social,cnpj,contato,telefone,email,cidade,uf').is('excluido_em', null).order('razao_social')
    if (error) throw paraErroRpc(error)
    return (data ?? []) as Fornecedor[]
  },
  async produtosLigados(id) {
    const db = supabase as unknown as Db
    const { count, error } = await db.from('produtos').select('id', { count: 'exact', head: true }).eq('fornecedor_id', id)
    if (error) throw paraErroRpc(error)
    return count ?? 0
  },
  async salvar(id, dados) {
    return await salvarFornecedor({ p_id: id as string, p_dados: paraBanco(dados) })
  },
  async excluir(id) {
    await excluirFornecedor({ p_id: id })
  },
}

let atual: FonteH21 = fonteReal
export const fonteH21 = (): FonteH21 => atual
export function usarFonteH21(f?: FonteH21) {
  atual = f ?? fonteReal
}
