// Onde a H02 lê. Real: RPCs do contrato (inicio_hoje, caixas_do_dia, meus_chamados, estoque_lista) e o canal
// de tempo real da loja; testes e vitrine trocam por memória com usarFonteH02().
import { caixasDoDia, estoqueLista, inicioHoje, meusChamados } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import type { InicioHojeH02 } from './stub-rpc'

export interface CaixaAberto {
  terminal: number
  operador: string
}

export interface ChamadoH02 {
  id: string
  categoria: string
  titulo: string
  aberto_por: string
  criado_em: string
  situacao: string
}

export interface ProdutoH02 {
  id: string
  codigo_formatado: string
  codigo_barras: string | null
  descricao: string
  preco_venda: number
  quantidade: number
  minimo: number
}

export interface FonteH02 {
  hoje(lojaId: string): Promise<InicioHojeH02>
  /** Caixas abertos agora (precisa de host.caixas; sem ela a tela só mostra o número). */
  caixasAbertos(lojaId: string): Promise<CaixaAberto[]>
  chamados(): Promise<ChamadoH02[]>
  /** Frente de loja com estoque no mínimo ou abaixo (precisa de estoque.ver). */
  repor(lojaId: string): Promise<ProdutoH02[]>
  /** Etiquetas: busca na frente de loja. */
  buscarProdutos(lojaId: string, busca: string): Promise<ProdutoH02[]>
  /** Avisa quando muda venda ou caixa da loja (tempo real). Devolve o cancelamento. */
  assinar(lojaId: string, aoMudar: () => void): () => void
}

const produto = (p: { id: string; codigo_formatado: string; codigo_barras: string | null; descricao: string; preco_venda: number; quantidade: number; minimo: number }): ProdutoH02 => ({
  id: p.id,
  codigo_formatado: p.codigo_formatado,
  codigo_barras: p.codigo_barras,
  descricao: p.descricao,
  preco_venda: Number(p.preco_venda),
  quantidade: Number(p.quantidade),
  minimo: Number(p.minimo),
})

export const fonteReal: FonteH02 = {
  async hoje(lojaId) {
    return (await inicioHoje({ p_loja_id: lojaId })) as unknown as InicioHojeH02
  },
  async caixasAbertos(lojaId) {
    const linhas = await caixasDoDia({ p_loja_id: lojaId })
    return linhas.filter((c) => c.situacao === 'aberto').map((c) => ({ terminal: c.terminal, operador: c.operador }))
  },
  async chamados() {
    const linhas = await meusChamados({ p_aba: 'abertos' })
    return linhas.map((c) => ({ id: c.id, categoria: c.categoria, titulo: c.titulo, aberto_por: c.aberto_por, criado_em: c.criado_em, situacao: c.situacao }))
  },
  async repor(lojaId) {
    const linhas = await estoqueLista({ p_loja_id: lojaId, p_local: 'frente', p_filtro: 'repor' })
    return linhas.map(produto)
  },
  async buscarProdutos(lojaId, busca) {
    const linhas = await estoqueLista({ p_loja_id: lojaId, p_local: 'frente', p_filtro: 'todos', p_busca: busca })
    return linhas.filter((p) => p.ativo).slice(0, 50).map(produto)
  },
  assinar(lojaId, aoMudar) {
    const canal = supabase.channel(`h02:${lojaId}:${Math.random().toString(36).slice(2, 8)}`)
    for (const tabela of ['vendas', 'caixas', 'estoque_saldos']) {
      canal.on('postgres_changes' as never, { event: '*', schema: 'public', table: tabela, filter: `loja_id=eq.${lojaId}` } as never, aoMudar as never)
    }
    canal.subscribe()
    return () => {
      void supabase.removeChannel(canal)
    }
  },
}

let atual: FonteH02 = fonteReal
export const fonteH02 = (): FonteH02 => atual
export function usarFonteH02(f?: FonteH02) {
  atual = f ?? fonteReal
}
