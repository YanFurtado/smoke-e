// H07 · produtos com o saldo da origem e do destino, e a transferência (RPC em transação, sem aprovação).
import { estoqueLista, estoqueTransferir, paraErroRpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import type { LocalEstoque } from '../_comum/locais'
import { RPC_ACEITA_UUID_LOCAL } from './stub-rpc'

export interface ProdutoTransf {
  id: string
  codigo_formatado: string
  descricao: string
  categoria: string | null
  codigo_barras: string | null
  ativo: boolean
  /** Disponível para transferir na origem. Na Frente já vem sem o reservado em venda aberta (o banco confere assim). */
  origem: number
  /** Reservado em venda aberta de qualquer terminal ou pedido do site (só existe na Frente; no Fundo é 0). */
  reservado: number
  destino: number
  minimoDestino: number
  /** Destino no mínimo ou abaixo (filtro "O destino precisa"). */
  destinoPrecisa: boolean
}

/** Reservado por produto na Frente (tabela `reservas`, leitura por loja). Erro de leitura sobe: saldo bruto enganaria. */
async function reservadosDaFrente(lojaId: string): Promise<Map<string, number>> {
  const { data, error } = await supabase.from('reservas').select('produto_id, quantidade').eq('loja_id', lojaId)
  if (error) throw paraErroRpc(error)
  const soma = new Map<string, number>()
  for (const r of data ?? []) soma.set(r.produto_id, (soma.get(r.produto_id) ?? 0) + Number(r.quantidade))
  return soma
}

/**
 * Junta a lista do local de origem com a do destino (estoque_lista dos dois locais). Saindo da Frente, o saldo da
 * origem é o disponível (frente − reservado), igual ao que a RPC confere; sem isso a tela deixaria passar uma
 * quantidade que o banco recusa.
 */
export async function listarParaTransferir(lojaId: string, origem: LocalEstoque, destino: LocalEstoque, busca: string): Promise<ProdutoTransf[]> {
  const b = busca.trim() || undefined
  const [o, d, reservas] = await Promise.all([
    estoqueLista({ p_loja_id: lojaId, p_local: origem, p_filtro: 'todos', p_busca: b }),
    estoqueLista({ p_loja_id: lojaId, p_local: destino, p_filtro: 'todos', p_busca: b }),
    origem === 'frente' ? reservadosDaFrente(lojaId) : Promise.resolve(new Map<string, number>()),
  ])
  const dest = new Map(d.map((x) => [x.id, x]))
  return o
    .filter((x) => x.ativo)
    .map((x) => {
      const y = dest.get(x.id)
      const qd = Number(y?.quantidade ?? 0)
      const md = Number(y?.minimo ?? 0)
      const reservado = reservas.get(x.id) ?? 0
      return {
        id: x.id,
        codigo_formatado: x.codigo_formatado,
        descricao: x.descricao,
        categoria: x.categoria,
        codigo_barras: x.codigo_barras,
        ativo: x.ativo,
        origem: Math.max(0, Number(x.quantidade) - reservado),
        reservado,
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

type ArgsTransferir = Parameters<typeof estoqueTransferir>[0]

/**
 * Argumentos da RPC. `p_uuid_local` (idempotência: o mesmo uuid repetido devolve a mesma transferência em vez de
 * mover o estoque de novo) só vai quando o banco aceitar (ver stub-rpc.ts).
 */
export function montarArgs(
  lojaId: string,
  origem: LocalEstoque,
  destino: LocalEstoque,
  itens: { produto_id: string; quantidade: number }[],
  observacao: string,
  token: string | null,
  uuidLocal: string,
  aceitaUuid: boolean = RPC_ACEITA_UUID_LOCAL,
): ArgsTransferir {
  return {
    p_loja_id: lojaId,
    p_origem: origem,
    p_destino: destino,
    p_itens: itens,
    p_observacao: observacao.trim() || undefined,
    p_token: token ?? undefined,
    ...(aceitaUuid ? { p_uuid_local: uuidLocal } : {}),
  } as ArgsTransferir
}

/** `uuidLocal`: um por lista, o mesmo em toda nova tentativa da mesma lista (resposta perdida e toque de novo). */
export async function transferir(
  lojaId: string,
  origem: LocalEstoque,
  destino: LocalEstoque,
  itens: { produto_id: string; quantidade: number }[],
  observacao: string,
  token: string | null,
  uuidLocal: string,
): Promise<string> {
  return await estoqueTransferir(montarArgs(lojaId, origem, destino, itens, observacao, token, uuidLocal))
}
