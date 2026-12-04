/*
  Resposta perdida ao pagar ou lançar (O03). pagar_conta e salvar_conta_pagar não têm p_uuid_local: a tela relê as contas a
  pagar do banco (donos_financeiro › a_pagar) e compara com o que havia antes. Só depois afirma qualquer coisa.
  O banco entrega no máximo 50 contas em aberto: conta que sumiu de uma lista cheia não prova que foi paga.
*/
import type { DonosFinanceiro } from '@/lib/rpc'

export const LIMITE_A_PAGAR = 50

export type ContaAPagar = DonosFinanceiro['a_pagar'][number]

const cent = (n: number) => Math.round(Number(n) * 100)

export type ConferenciaPagamento =
  /** A conta saiu da lista: foi paga por inteiro. */
  | { situacao: 'paga' }
  /** A conta continua, com menos a pagar do que antes: o pagamento (parcial) foi gravado. */
  | { situacao: 'parcial'; falta: number }
  /** A conta continua igual: o pagamento não foi gravado e pode ser repetido. */
  | { situacao: 'nao_gravou' }
  | { situacao: 'indefinida' }

/** `antes` é a conta como estava na lista quando a janela abriu; `depois`, a leitura nova (null se a leitura também falhou). */
export function conferirPagamento(antes: ContaAPagar, depois: ContaAPagar[] | null): ConferenciaPagamento {
  if (!depois) return { situacao: 'indefinida' }
  const agora = depois.find((c) => c.id === antes.id)
  if (!agora) return depois.length >= LIMITE_A_PAGAR ? { situacao: 'indefinida' } : { situacao: 'paga' }
  if (cent(agora.valor) < cent(antes.valor)) return { situacao: 'parcial', falta: Number(agora.valor) }
  return { situacao: 'nao_gravou' }
}

export interface DadosDespesa {
  descricao: string
  categoria: string
  /** Sigla da loja (PNZ, LEM). */
  loja: string
  valor: number
  vencimento: string
}

export type ConferenciaLancamento = 'gravada' | 'nao_gravou' | 'indefinida'

const igual = (c: ContaAPagar, d: DadosDespesa) =>
  c.descricao === d.descricao && c.categoria === d.categoria && c.loja === d.loja && cent(c.valor) === cent(d.valor) && c.vencimento === d.vencimento

/**
 * Lançamento novo: gravou se hoje há mais contas iguais a esta do que havia antes de enviar.
 * `antes` e `depois` são leituras da mesma consulta (mesma loja).
 */
export function conferirLancamento(dados: DadosDespesa, antes: ContaAPagar[], depois: ContaAPagar[] | null): ConferenciaLancamento {
  if (!depois) return 'indefinida'
  const n = (l: ContaAPagar[]) => l.filter((c) => igual(c, dados)).length
  if (n(depois) > n(antes)) return 'gravada'
  return depois.length >= LIMITE_A_PAGAR ? 'indefinida' : 'nao_gravou'
}
