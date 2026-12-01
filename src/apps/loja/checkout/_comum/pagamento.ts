/*
  Formas de pagamento do site (PAYMENTS de smokehouse-ecommerce/src/app.js), sem boleto (P7).
  O Pix com QR depende da API PIX (ainda não chegou): por enquanto a loja combina o Pix pelo WhatsApp.
*/
import { reais } from '@/ui/formato'
import type { FormaPagamento, PagamentoRascunho } from './rascunho'

export interface OpcaoPagamento {
  forma: FormaPagamento
  nome: string
  detalhe: string
  /** Nome curto para "Total · 3x de R$ 32,67" e para o resumo do pedido. */
  curto: string
}

export const FORMAS_PAGAMENTO: OpcaoPagamento[] = [
  { forma: 'pix', nome: 'Pix', curto: 'Pix', detalhe: 'Desconto no Pix · a loja combina o pagamento pelo WhatsApp' },
  { forma: 'credito', nome: 'Cartão de crédito', curto: 'Cartão de crédito', detalhe: 'Até 3x sem juros · Visa, Mastercard, Elo, Hipercard, Amex' },
  { forma: 'debito', nome: 'Cartão de débito', curto: 'Cartão de débito', detalhe: 'Na maquininha, na entrega ou na retirada' },
  { forma: 'carteira', nome: 'Carteira digital', curto: 'Carteira digital', detalhe: 'Apple Pay, Google Pay, Samsung Pay, PicPay ou Mercado Pago' },
  { forma: 'dinheiro', nome: 'Dinheiro', curto: 'Dinheiro', detalhe: 'Na entrega ou na retirada · informe o troco' },
]

/** "Cartão de crédito em 3x de R$ 32,67 sem juros", "Dinheiro · troco para R$ 100,00", "Pix". */
export function rotuloPagamento(p: PagamentoRascunho, total: number): string {
  const op = FORMAS_PAGAMENTO.find((f) => f.forma === p.forma)
  const nome = op?.nome ?? p.forma
  if (p.forma === 'credito' && p.parcelas > 1) return `${nome} em ${p.parcelas}x de ${reais(total / p.parcelas)} sem juros`
  if (p.forma === 'dinheiro' && p.troco_para) return `${nome} · troco para ${reais(p.troco_para)}`
  return nome
}

/** "100", "100,50", "R$ 100" → 100.5; vazio → null; inválido → NaN */
export function lerValor(texto: string): number | null {
  const t = texto.replace(/R\$\s*/i, '').trim()
  if (!t) return null
  const normal = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t
  return /^\d+(\.\d{1,2})?$/.test(normal) ? Number(normal) : Number.NaN
}
