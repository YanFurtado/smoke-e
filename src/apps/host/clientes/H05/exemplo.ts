// Dados de exemplo da H05 (os do desenho no FigCraft), só para os testes e a vitrine.
import type { FichaCliente } from '@/lib/rpc'
import { AGORA_EXEMPLO, FICHA_MARIANA as MARIANA_H04 } from '../H04/exemplo'
import type { MovimentoCredito, ParcelaCliente } from './dados'

export { AGORA_EXEMPLO }

export const ID_MARIANA = MARIANA_H04.id

export const FICHA_MARIANA: FichaCliente = {
  ...MARIANA_H04,
  email: 'mariana.alb@gmail.com',
  sempre_vip: true,
  bloqueado: false,
  credito_saldo: 42,
  prazo: { limite: 500, em_aberto: 214, disponivel: 286, bloqueado: false, vencido: false },
}

export const MOVIMENTOS_EXEMPLO: MovimentoCredito[] = [
  { id: 'm3', criado_em: '2026-11-24T10:12:00-03:00', valor: 12, saldo_depois: 42, origem: 'sobra_troca', documento: 'TRC-000031', motivo: null as unknown as string, usuario: 'Ana' },
  { id: 'm2', criado_em: '2026-11-17T15:00:00-03:00', valor: -20, saldo_depois: 30, origem: 'uso_pagamento', documento: 'DAV 004702', motivo: null as unknown as string, usuario: 'Arthur' },
  { id: 'm1', criado_em: '2026-11-08T11:00:00-03:00', valor: 50, saldo_depois: 50, origem: 'ajuste_host', documento: 'AJ-000014', motivo: 'Cortesia pela demora na troca', usuario: 'Lucas' },
]

const parcela = (n: number, venda: number, p: number, de: number, venc: string, valor: number, pago: number, situacao: string, atraso = 0): ParcelaCliente => ({
  titulo_id: `t${n}`,
  venda_id: `v${venda}`,
  venda_numero: venda,
  venda_tipo: 'dav',
  compra_em: '2026-10-28T12:00:00-03:00',
  parcela: p,
  total_parcelas: de,
  vencimento: venc,
  dias_atraso: atraso,
  valor,
  pago,
  multa: 0,
  juros: 0,
  total_hoje: valor - pago,
  situacao,
  venda_cancelada: false,
  loja_id: 'loja-pnz',
})

export const PARCELAS_EXEMPLO: ParcelaCliente[] = [
  parcela(1, 4433, 1, 2, '2026-12-03', 107, 0, 'aberto'),
  parcela(2, 4433, 2, 2, '2027-01-03', 107, 0, 'aberto'),
  parcela(3, 4102, 3, 3, '2026-10-28', 107, 107, 'quitado'),
]

/** Cliente sem dívida, para a exclusão. */
export const FICHA_SEM_DIVIDA: FichaCliente = {
  ...FICHA_MARIANA,
  prazo: { limite: 500, em_aberto: 0, disponivel: 500, bloqueado: false, vencido: false },
}
