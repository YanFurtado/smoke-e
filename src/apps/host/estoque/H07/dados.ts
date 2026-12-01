// H07 · produtos com o saldo da origem e do destino, e a transferência (RPC em transação, sem aprovação).
import { estoqueLista, estoqueTransferir } from '@/lib/rpc'
import type { LocalEstoque } from '../_comum/locais'

export interface ProdutoTransf {
  id: string
  codigo_formatado: string
  descricao: string
  categoria: string | null
  codigo_barras: string | null
  ativo: boolean
  origem: number
  destino: number
  minimoDestino: number
  /** Destino no mínimo ou abaixo (filtro "O destino precisa"). */
  destinoPrecisa: boolean
}

/** Junta a lista do local de origem com a do destino (estoque_lista dos dois locais). */
export async function listarParaTransferir(lojaId: string, origem: LocalEstoque, destino: LocalEstoque, busca: string): Promise<ProdutoTransf[]> {
  const b = busca.trim() || undefined
  const [o, d] = await Promise.all([
    estoqueLista({ p_loja_id: lojaId, p_local: origem, p_filtro: 'todos', p_busca: b }),
    estoqueLista({ p_loja_id: lojaId, p_local: destino, p_filtro: 'todos', p_busca: b }),
  ])
  const dest = new Map(d.map((x) => [x.id, x]))
  return o
    .filter((x) => x.ativo)
    .map((x) => {
      const y = dest.get(x.id)
      const qd = Number(y?.quantidade ?? 0)
      const md = Number(y?.minimo ?? 0)
      return {
        id: x.id,
        codigo_formatado: x.codigo_formatado,
        descricao: x.descricao,
        categoria: x.categoria,
        codigo_barras: x.codigo_barras,
        ativo: x.ativo,
        origem: Number(x.quantidade),
        destino: qd,
        minimoDestino: md,
        destinoPrecisa: md > 0 && qd <= md,
      }
    })
}

/** Quanto sugerir ao acrescentar: o que falta para o destino passar do mínimo (pelo menos 1), sem passar da origem. */
export function sugestao(p: ProdutoTransf): number {
  const falta = p.destinoPrecisa ? p.minimoDestino - p.destino + 1 : 1
  return Math.max(1, Math.min(p.origem, falta))
}

export async function transferir(
  lojaId: string,
  origem: LocalEstoque,
  destino: LocalEstoque,
  itens: { produto_id: string; quantidade: number }[],
  observacao: string,
  token: string | null,
): Promise<string> {
  return await estoqueTransferir({
    p_loja_id: lojaId,
    p_origem: origem,
    p_destino: destino,
    p_itens: itens,
    p_observacao: observacao.trim() || undefined,
    p_token: token ?? undefined,
  })
}
