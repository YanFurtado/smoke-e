/*
  Situação do estoque da Frente de loja para o colaborador (C02 e C05). Os números vêm do servidor
  (colaborador_estoque: frente, reservado, disponível, mínimo); aqui só se decide o rótulo.

    esgotado     disponível 0 e o produto tem movimento ou mínimo (frente, reserva ou mínimo > 0): vale o alerta
    sem_estoque  disponível 0, sem mínimo e nunca com saldo: está no cadastro mas a loja não trabalha com ele
    baixo        disponível abaixo do mínimo da Frente (mínimo > 0)
    ok           o resto
*/
import type { LinhaEstoque } from './dados'

export type SituacaoEstoque = 'esgotado' | 'sem_estoque' | 'baixo' | 'ok'

export function situacaoDoEstoque(p: Pick<LinhaEstoque, 'frente' | 'reservado' | 'disponivel' | 'minimo'>): SituacaoEstoque {
  if (p.disponivel <= 0) return p.minimo > 0 || p.frente > 0 || p.reservado > 0 ? 'esgotado' : 'sem_estoque'
  if (p.minimo > 0 && p.disponivel < p.minimo) return 'baixo'
  return 'ok'
}

/** Entra no aviso de "estoque baixo" (C02) e no número da aba Estoque. */
export const pedeAtencao = (s: SituacaoEstoque) => s === 'esgotado' || s === 'baixo'

/** Do mais urgente para o menos: esgotados primeiro, depois os baixos pelo que falta. */
export function ordemDeUrgencia(a: LinhaEstoque, b: LinhaEstoque): number {
  const sa = situacaoDoEstoque(a)
  const sb = situacaoDoEstoque(b)
  if (sa !== sb) return sa === 'esgotado' ? -1 : sb === 'esgotado' ? 1 : 0
  return a.disponivel - b.disponivel || a.descricao.localeCompare(b.descricao, 'pt-BR')
}
