// Vendas por período (RPC relatorio 'vendas_periodo'): as vendas e quanto faturou em cada forma de pagamento.
//
// AINDA VAZIAS: as colunas "Forma" (de cada venda) e "Pagamentos" (quantos por forma). A consulta do banco
// ainda não traz esses dois dados; o pedido foi feito ao pdv-banco. Chegando `forma` em cada linha e
// `pagamentos` em por_forma, o adaptador abaixo já os usa, sem mudar nada aqui.

import type { Relatorio } from '@/lib/rpc/tipos-retorno'
import { formatarInteiro } from '../formatos'
import { lerRelatorio } from '../leituras'
import type { DadosRelatorio, DefinicaoRelatorio, FiltrosRelatorio } from '../tipos'

export const vendasPorPeriodo: DefinicaoRelatorio = {
  id: 'vendas-por-periodo',
  titulo: 'Vendas por período',
  categoria: 'Vendas',
  filtros: { periodo: true, operador: true },
  secoes: [
    {
      id: 'formas',
      titulo: 'Faturado por forma de pagamento',
      colunas: [
        { chave: 'forma', rotulo: 'Forma', tipo: 'texto', peso: 3 },
        { chave: 'pagamentos', rotulo: 'Pagamentos', tipo: 'inteiro' },
        { chave: 'valor', rotulo: 'Valor', tipo: 'dinheiro', peso: 1.4 },
        { chave: 'participacao', rotulo: '%', tipo: 'percentual', participacaoDe: 'valor', peso: 1.6 },
      ],
      celular: { esquerda: ['forma', 'participacao'], direita: 'valor' },
      vazio: 'Nenhum pagamento no período',
    },
    {
      id: 'vendas',
      titulo: 'Vendas',
      colunas: [
        { chave: 'data', rotulo: 'Data', tipo: 'dataHora', semAno: true },
        { chave: 'documento', rotulo: 'Documento', tipo: 'codigo' },
        { chave: 'cliente', rotulo: 'Cliente', tipo: 'texto', peso: 3 },
        { chave: 'operador', rotulo: 'Operador', tipo: 'texto' },
        { chave: 'forma', rotulo: 'Forma', tipo: 'texto', peso: 1.4 },
        { chave: 'total', rotulo: 'Total', tipo: 'dinheiro' },
      ],
      resumo: [{ rotulo: 'Número de vendas', valores: [{ calculo: { tipo: 'contagem' }, tipo: 'inteiro' }] }],
      celular: { esquerda: ['data', 'documento'], direita: 'total', separador: ' ' },
      vazio: 'Nenhuma venda no período',
    },
  ],
}

/**
 * Resposta da RPC `relatorio('vendas_periodo', ...)` (0950_retaguarda) nas linhas desta definição.
 * Falta na RPC (pedido ao pdv-banco): a forma de pagamento de cada venda e o número de pagamentos por forma;
 * até lá essas colunas ficam vazias.
 */
export function deRelatorioRpc(r: Pick<Relatorio, 'linhas' | 'por_forma'>): DadosRelatorio {
  const texto = (v: unknown) => (v === null || v === undefined ? null : String(v))
  return {
    formas: (r.por_forma ?? []).map((f) => {
      const linha = f as { forma: string; valor: number; pagamentos?: number }
      return { forma: linha.forma, pagamentos: linha.pagamentos ?? null, valor: linha.valor }
    }),
    vendas: r.linhas.map((l) => {
      const nfce = l.tipo === 'nfce'
      const numero = typeof l.numero === 'number' ? l.numero : Number(l.numero)
      const documento = Number.isFinite(numero) ? (nfce ? `NFC-e ${formatarInteiro(numero)}` : `DAV ${String(numero).padStart(6, '0')}`) : texto(l.numero)
      return {
        data: texto(l.data),
        documento,
        cliente: texto(l.cliente) ?? 'Consumidor',
        operador: texto(l.operador),
        forma: texto(l.forma),
        total: texto(l.total),
      }
    }),
  }
}

export async function carregarVendasPorPeriodo(f: FiltrosRelatorio, a: { lojaId: string }): Promise<DadosRelatorio> {
  return deRelatorioRpc(await lerRelatorio('vendas_periodo', f, a.lojaId))
}
