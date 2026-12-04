/*
  Regras de tela do pedido do site (O05). As regras de verdade (ordem das situações, estoque, comissão) são do banco:
  interno.mudar_situacao_pedido recusa o que não vale ("O pedido já passou dessa etapa", "Pedido de entrega vai para
  Saiu para entrega"). Aqui só se escolhe qual botão mostrar e como escrever os dados.
*/
import type { PedidoSite } from '@/lib/rpc'
import { reais } from '@/ui'
import type { SituacaoPedido } from './situacao'

export interface Etapa {
  para: SituacaoPedido
  rotulo: string
  /** Concluir baixa a Frente e fecha a venda: pede confirmação. */
  confirma?: boolean
}

/** O próximo passo do fluxo (retirada: pronto; entrega: a caminho). Sem passo depois de concluído ou cancelado. */
export function proximaEtapa(p: Pick<PedidoSite, 'situacao' | 'tipo_entrega'>): Etapa | null {
  switch (p.situacao) {
    case 'novo':
      return { para: 'confirmado', rotulo: 'Confirmar pedido' }
    case 'confirmado':
      return { para: 'separado', rotulo: 'Marcar como separado' }
    case 'separado':
      return p.tipo_entrega === 'entrega' ? { para: 'a_caminho', rotulo: 'Saiu para entrega' } : { para: 'pronto', rotulo: 'Pronto para retirada' }
    case 'pronto':
    case 'a_caminho':
      return { para: 'concluido', rotulo: 'Concluir pedido', confirma: true }
    default:
      return null
  }
}

export function pedidoFechado(p: Pick<PedidoSite, 'situacao'>): boolean {
  return p.situacao === 'concluido' || p.situacao === 'cancelado'
}

/** "Cartão de crédito em 3x", "Pix", "Dinheiro, troco para R$ 100,00". */
export function formaDePagamento(p: Pick<PedidoSite, 'forma_pagamento' | 'parcelas' | 'troco_para'>): string {
  switch (p.forma_pagamento) {
    case 'pix':
      return 'Pix'
    case 'credito':
      return p.parcelas > 1 ? `Cartão de crédito em ${p.parcelas}x` : 'Cartão de crédito'
    case 'debito':
      return 'Cartão de débito'
    case 'carteira':
      return 'Carteira digital'
    case 'dinheiro':
      return p.troco_para ? `Dinheiro, troco para ${reais(Number(p.troco_para))}` : 'Dinheiro'
    default:
      return p.forma_pagamento
  }
}

/** Endereço em uma linha: "Rua X, 214 · apto 2 · Bairro". */
export function enderecoDoPedido(p: Pick<PedidoSite, 'rua' | 'numero_endereco' | 'complemento' | 'bairro'>): string {
  const rua = [p.rua, p.numero_endereco].filter(Boolean).join(', ')
  return [rua, p.complemento, p.bairro].filter(Boolean).join(' · ')
}

/** Link do WhatsApp do cliente (só dígitos, com 55 na frente). Null se o número não parece de celular ou fixo. */
export function linkWhatsAppCliente(p: Pick<PedidoSite, 'cliente_whatsapp' | 'cliente_nome' | 'loja' | 'codigo'>): string | null {
  const digitos = p.cliente_whatsapp.replace(/\D/g, '')
  if (digitos.length < 10 || digitos.length > 11) return null
  const nome = p.cliente_nome.trim().split(/\s+/)[0]
  const texto = `Olá, ${nome}! Aqui é da Smoke House ${p.loja}, sobre o pedido ${p.codigo}.`
  return `https://api.whatsapp.com/send?phone=55${digitos}&text=${encodeURIComponent(texto)}`
}
