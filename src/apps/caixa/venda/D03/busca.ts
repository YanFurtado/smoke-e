// Regras do texto da busca (D03): o que o operador digitou vira busca, quantidade ou cancelamento.
// A busca em si (sem acento, 6264 = 006264, inativo fora) é do banco: buscar_produtos.
import { supabase } from '@/lib/supabase/cliente'
import type { Retorno } from '@/lib/rpc/_base'

/** Uma linha de buscar_produtos: preço, frente, fundo, reservado e disponível (frente − reservado). */
export type ProdutoBusca = Retorno<'buscar_produtos'>[number]

/** Mesmo texto do lancar_item (0300_vendas.sql), para o aviso não mudar entre a busca e o lançamento. */
export const MSG_QUANTIDADE = 'Só quantidade inteira maior que zero'

export type TextoBusca =
  | { tipo: 'vazio' }
  /** "2*seda" → quantidade 2, termo "seda". Sem asterisco, quantidade 1. */
  | { tipo: 'busca'; termo: string; quantidade: number }
  /** "0*", "0,5*", "1.5*seda": recusado com aviso. */
  | { tipo: 'quantidade_invalida'; mensagem: string }
  /** "-2": cancelar o item 2 do cupom (quem cancela é a tela de venda). */
  | { tipo: 'cancelar'; numero: number }

const QUANTIDADE = /^\s*(\d+(?:[.,]\d*)?|[.,]\d+)\s*\*\s*(.*)$/s
const CANCELAR = /^\s*-\s*(\d+)\s*$/

export function interpretarTexto(texto: string): TextoBusca {
  const cancelar = CANCELAR.exec(texto)
  if (cancelar) {
    const numero = Number(cancelar[1])
    return numero > 0 ? { tipo: 'cancelar', numero } : { tipo: 'vazio' }
  }
  const q = QUANTIDADE.exec(texto)
  if (q) {
    const bruto = q[1].replace(',', '.')
    const n = Number(bruto)
    if (!/^\d+$/.test(q[1]) || !Number.isSafeInteger(n) || n <= 0) return { tipo: 'quantidade_invalida', mensagem: MSG_QUANTIDADE }
    const termo = q[2].trim()
    return termo ? { tipo: 'busca', termo, quantidade: n } : { tipo: 'vazio' }
  }
  const termo = texto.trim()
  return termo ? { tipo: 'busca', termo, quantidade: 1 } : { tipo: 'vazio' }
}

/** Só dígitos: leitor de código de barras ou número de cadastro (busca imediata, sem esperar a digitação). */
export function pareceCodigo(termo: string): boolean {
  return /^\d+$/.test(termo)
}

/** Endereço da foto do produto (Storage, bucket "produtos"). Caminho que já é URL passa direto. */
export function urlDaFoto(caminho: string | null | undefined): string | null {
  if (!caminho) return null
  if (/^(https?:|data:|blob:|\/)/.test(caminho)) return caminho
  try {
    return supabase.storage.from('produtos').getPublicUrl(caminho).data.publicUrl || null
  } catch {
    return null
  }
}

/** Três letras para o quadradinho sem foto: da marca ou, sem marca, da descrição ("ZOM"). */
export function siglaDoProduto(p: Pick<ProdutoBusca, 'marca' | 'descricao'>): string {
  const base = (p.marca || p.descricao || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const letras = base.replace(/[^A-Za-z0-9]/g, '')
  return letras.slice(0, 3).toUpperCase() || '—'
}
