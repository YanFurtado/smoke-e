// promover (para caminhoLoja em src/apps/loja/_moldura/caminhos.ts)
/* URLs do checkout. E09 é a primeira; E10 a E12 usam as seguintes. */
import type { Sigla } from '@/apps/loja/_moldura/contexto'

export const caminhoCheckout = {
  /** E09 Seus dados */
  dados: (s: Sigla) => `/loja/${s}/checkout`,
  /** E10 Entrega ou retirada */
  entrega: (s: Sigla) => `/loja/${s}/checkout/entrega`,
  /** E11 Pagamento */
  pagamento: (s: Sigla) => `/loja/${s}/checkout/pagamento`,
  /** E12 Pedido enviado */
  enviado: (s: Sigla, codigo: string) => `/loja/${s}/pedido/${encodeURIComponent(codigo)}`,
} as const
