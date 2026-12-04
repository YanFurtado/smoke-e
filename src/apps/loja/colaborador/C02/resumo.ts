/*
  Contas da C02 em cima do que o servidor devolveu (pedidos do colaborador, início e comissões). Nenhum valor é
  calculado do zero: soma e média são de totais de pedidos concluídos que vieram do banco, no mês e nos dias
  da loja (fuso de Recife, hora do servidor).
*/
import type { PedidoSite } from '@/lib/rpc'
import { diaNoFuso, mesmoMes } from '../_comum/formato'

export interface PontoDoGrafico {
  dia: string
  valor: number
}

const emReais = (centavos: number) => centavos / 100
const emCentavos = (reais: number) => Math.round(reais * 100)

/** Pedidos concluídos no mês (pelo dia em que foram concluídos). */
export function concluidosDoMes(pedidos: PedidoSite[], agora: Date): PedidoSite[] {
  return pedidos.filter((p) => p.situacao === 'concluido' && mesmoMes(p.concluido_em, agora))
}

/** Ticket médio do mês: total dos concluídos no mês ÷ quantidade. 0 sem vendas. */
export function ticketMedio(pedidos: PedidoSite[], agora: Date): { qtd: number; ticket: number } {
  const lista = concluidosDoMes(pedidos, agora)
  const soma = lista.reduce((s, p) => s + emCentavos(p.total), 0)
  return { qtd: lista.length, ticket: lista.length ? emReais(Math.round(soma / lista.length)) : 0 }
}

/** Vendas concluídas por dia, nos dias pedidos (do mais antigo para hoje). */
export function vendasPorDia(pedidos: PedidoSite[], dias: string[]): PontoDoGrafico[] {
  const porDia = new Map<string, number>(dias.map((d) => [d, 0]))
  for (const p of pedidos) {
    if (p.situacao !== 'concluido' || !p.concluido_em) continue
    const d = diaNoFuso(p.concluido_em)
    if (porDia.has(d)) porDia.set(d, (porDia.get(d) ?? 0) + emCentavos(p.total))
  }
  return dias.map((dia) => ({ dia, valor: emReais(porDia.get(dia) ?? 0) }))
}

/** Escala do eixo: o menor "degrau redondo" que cobre o maior valor (mínimo 50). */
export function escalaDoEixo(valores: number[]): { topo: number; degrau: number } {
  const maior = Math.max(50, ...valores)
  const degrau = maior > 400 ? 200 : maior > 200 ? 100 : 50
  return { degrau, topo: Math.ceil(maior / degrau) * degrau }
}

/** Pedidos em andamento, do mais novo para o mais antigo. */
export function emAndamentoRecentes(pedidos: PedidoSite[], max = 5): PedidoSite[] {
  return pedidos
    .filter((p) => p.situacao !== 'concluido' && p.situacao !== 'cancelado')
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em))
    .slice(0, max)
}
