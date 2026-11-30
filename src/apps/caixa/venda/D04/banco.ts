// D04 · tudo o que a Venda em andamento pede ao banco, num lugar só (os testes trocam este arquivo).
//   vendas_abertas   barra de vendas do terminal no aplicativo (Venda 1, 2…), com itens, total e cliente
//   venda_detalhe    cupom da venda escolhida (itens com cancelados, cliente, totais)
//   abrir_venda      F7 / primeira leitura: devolve a venda vazia que já existe ou abre outra (máx. 4)
//   buscar_produtos  código de barras ou cadastro (6264 = 006264): exato = lança direto
//   lancar_item      grava o item na venda aberta e reserva a frente (recusa sem estoque)
//   cancelar_item    "-n" (D06 completa com a senha quando a configuração pede)
//   cancelar_venda_aberta  F6
//   tempo real       canal da loja: vendas e reservas (README do rpc, BD-07)
import {
  abrirVenda,
  buscarProdutos,
  cancelarItem,
  cancelarVendaAberta,
  lancarItem,
  vendaDetalhe,
  vendasAbertas,
  type LancarItem,
  type Retorno,
  type VendaDetalhe,
} from '@/lib/rpc'
import type { ModoCaixa } from '@/apps/caixa/_moldura'

export type VendaAberta = Retorno<'vendas_abertas'>[number]
export type ProdutoBuscado = Retorno<'buscar_produtos'>[number]
export type { LancarItem, VendaDetalhe }

export function lerVendasAbertas(terminalId: string, modo: ModoCaixa): Promise<VendaAberta[]> {
  return vendasAbertas({ p_terminal_id: terminalId, p_tipo: modo })
}

export function lerVenda(vendaId: string): Promise<VendaDetalhe> {
  return vendaDetalhe({ p_venda_id: vendaId })
}

export function abrir(terminalId: string, modo: ModoCaixa): Promise<string> {
  return abrirVenda({ p_terminal_id: terminalId, p_tipo: modo })
}

export function buscar(lojaId: string, texto: string, limite = 20): Promise<ProdutoBuscado[]> {
  return buscarProdutos({ p_loja_id: lojaId, p_texto: texto, p_limite: limite })
}

export function lancar(vendaId: string, produtoId: string, quantidade: number): Promise<LancarItem> {
  return lancarItem({ p_venda_id: vendaId, p_produto_id: produtoId, p_quantidade: quantidade })
}

export function cancelarItemDaVenda(itemId: string): Promise<void> {
  return cancelarItem({ p_item_id: itemId }) as Promise<void>
}

export function cancelarCupom(vendaId: string): Promise<void> {
  return cancelarVendaAberta({ p_venda_id: vendaId }) as Promise<void>
}

/** Endereço da foto do produto (bucket privado "produtos"), ou null. */
export async function urlDaFoto(fotoPath: string): Promise<string | null> {
  const { supabase } = await import('@/lib/supabase/cliente')
  const { data } = await supabase.storage.from('produtos').createSignedUrl(fotoPath, 3600)
  return data?.signedUrl ?? null
}

export interface MudancaNaLoja {
  tabela: 'vendas' | 'reservas'
  /** Terminal da venda que mudou (vendas), quando o banco manda a linha. */
  terminalId?: string | null
}

/**
 * Canal da loja (loja:<id>, com Presence do terminal): avisa quando uma venda ou reserva da loja muda.
 * Cada item lançado, cancelado ou cliente trocado atualiza a linha em vendas (totais recalculados),
 * então só essa tabela basta para o cupom; reservas avisam o estoque reservado por outro terminal.
 */
export function assinarLoja(
  lojaId: string,
  terminal: { id: string; nome: string },
  usuario: string,
  aoMudar: (m: MudancaNaLoja) => void,
): () => void {
  let desligar: (() => void) | null = null
  let cancelado = false
  void import('@/lib/supabase/cliente')
    .then(({ supabase }) => {
      if (cancelado) return
      const canal = supabase.channel(`loja:${lojaId}`, { config: { presence: { key: terminal.id } } })
      canal.on('postgres_changes', { event: '*', schema: 'public', table: 'vendas', filter: `loja_id=eq.${lojaId}` }, (m) => {
        const linha = (m.new && Object.keys(m.new).length ? m.new : m.old) as { terminal_id?: string | null } | undefined
        aoMudar({ tabela: 'vendas', terminalId: linha?.terminal_id })
      })
      canal.on('postgres_changes', { event: '*', schema: 'public', table: 'reservas', filter: `loja_id=eq.${lojaId}` }, () =>
        aoMudar({ tabela: 'reservas' }),
      )
      canal.subscribe((s) => {
        if (s === 'SUBSCRIBED') void canal.track({ terminal: terminal.id, nome: terminal.nome, usuario })
      })
      desligar = () => void supabase.removeChannel(canal)
    })
    .catch(() => {})
  return () => {
    cancelado = true
    desligar?.()
  }
}
