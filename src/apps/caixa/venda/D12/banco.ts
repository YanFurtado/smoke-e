// D12 · o que o F10 e o F9 pedem ao banco.
//   alterar_preco_item        troca o preço unitário; desconto acima do limite do item exige token venda.desconto_acima_limite
//   definir_observacao_venda  F9: observação que sai impressa no cupom (até 300 caracteres; vazio apaga)
//   configuracoes (leitura)   "Desconto máximo sem senha" da loja, para avisar antes de confirmar (RLS libera a leitura)
//   buscar_produtos           limite de desconto do próprio produto (desconto_max_pct)
import { alterarPrecoItem, buscarProdutos, definirObservacaoVenda } from '@/lib/rpc'
import { limiteDoItem } from './calculo'

export const LIMITE_OBSERVACAO = 300

export async function alterarPreco(itemId: string, preco: number, token: string | null): Promise<{ desconto_pct: number; precisou_autorizar: boolean }> {
  const r = await alterarPrecoItem({ p_item_id: itemId, p_preco_unitario: preco, ...(token ? { p_token: token } : {}) })
  return { desconto_pct: Number(r.desconto_pct), precisou_autorizar: !!r.precisou_autorizar }
}

export function gravarObservacao(vendaId: string, texto: string): Promise<void> {
  return definirObservacaoVenda({ p_venda_id: vendaId, p_observacao: texto }) as Promise<void>
}

async function limiteDaLoja(lojaId: string): Promise<number | null> {
  const { supabase } = await import('@/lib/supabase/cliente')
  const { data, error } = await supabase.from('configuracoes').select('desconto_max_sem_senha').eq('loja_id', lojaId).maybeSingle()
  if (error) throw error
  const v = (data as { desconto_max_sem_senha?: number | string } | null)?.desconto_max_sem_senha
  return v == null ? null : Number(v)
}

/**
 * Limite de desconto que vale para o produto na loja (o do cadastro, se tiver; senão o da loja; senão 5%).
 * Falha de leitura não trava o F10: o banco continua decidindo na hora de gravar.
 */
export async function lerLimite(lojaId: string, produto: { id: string; codigo: number }): Promise<number> {
  const [loja, linhas] = await Promise.all([
    limiteDaLoja(lojaId).catch(() => null),
    buscarProdutos({ p_loja_id: lojaId, p_texto: String(produto.codigo), p_limite: 5 }).catch(() => []),
  ])
  const linha = linhas.find((p) => p.id === produto.id)
  return limiteDoItem(linha ? Number(linha.desconto_max_pct) : null, loja)
}
