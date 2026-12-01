/*
  Pedido do site: monta o p_pedido do loja_criar_pedido (0900/0930) a partir do rascunho e do carrinho, e
  guarda o pedido enviado para a E12 (sessionStorage, por código). O servidor recalcula preço, promoção,
  Pix e taxa; o que fica aqui é o que a E12 mostra e o texto que vai para o WhatsApp da loja.
*/
import type { Json } from '@/lib/supabase/tipos'
import type { ItemCarrinho, Sigla } from '@/apps/loja/_moldura/contexto'
import type { EntregaRascunho, PagamentoRascunho, RascunhoPedido } from './rascunho'
import type { Totais } from './totais'

export function montarPedido(r: RascunhoPedido, itens: ItemCarrinho[], observacao: string): Json {
  const { taxa: _taxa, ...entrega } = r.entrega ?? { tipo: 'retirada', taxa: 0 }
  void _taxa
  const pagamento = r.pagamento!
  return {
    itens: itens.map((i) => ({ produto_id: i.produtoId, quantidade: i.quantidade })),
    cliente: { nome: r.cliente!.nome, whatsapp: r.cliente!.whatsapp, nascimento: r.cliente!.nascimentoISO },
    entrega: Object.fromEntries(Object.entries(entrega).filter(([, v]) => v !== undefined && v !== '')),
    pagamento: {
      forma: pagamento.forma,
      parcelas: pagamento.forma === 'credito' ? pagamento.parcelas : 1,
      ...(pagamento.forma === 'dinheiro' && pagamento.troco_para ? { troco_para: pagamento.troco_para } : {}),
    },
    observacao: observacao.trim().slice(0, 500),
    ...(r.colaborador ? { colaborador_id: r.colaborador.id } : {}),
    uuid_local: r.uuidLocal,
  } as Json
}

export interface PedidoEnviado {
  versao: 1
  sigla: Sigla
  codigo: string
  /** Total que o servidor calculou (vale este). */
  total: number
  mensagemWhatsApp: string
  /** Só dígitos, com 55: '5587988257595'. */
  whatsappLoja: string
  itens: Array<Pick<ItemCarrinho, 'nome' | 'preco' | 'quantidade'>>
  totais: Pick<Totais, 'subtotal' | 'promocao' | 'descontoPix' | 'taxaEntrega'>
  entrega: EntregaRascunho
  pagamento: PagamentoRascunho
  cliente: { nome: string; whatsapp: string; nascimento: string }
  /** Prazo da entrega da loja ("20 a 60 min") na hora do pedido. */
  prazoEntrega: string
  enviadoEm: string
}

export const chavePedido = (codigo: string) => `smokehouse.loja.pedido.${codigo}`

export function gravarPedidoEnviado(p: PedidoEnviado) {
  try {
    sessionStorage.setItem(chavePedido(p.codigo), JSON.stringify(p))
  } catch {
    /* sem storage: a E12 mostra só o número e o WhatsApp */
  }
}

export function lerPedidoEnviado(codigo: string): PedidoEnviado | null {
  try {
    const p = JSON.parse(sessionStorage.getItem(chavePedido(codigo)) ?? 'null') as PedidoEnviado | null
    return p && p.versao === 1 && p.codigo === codigo ? p : null
  } catch {
    return null
  }
}
