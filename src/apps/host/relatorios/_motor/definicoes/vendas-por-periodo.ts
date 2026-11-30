// Vendas por período: primeira definição no motor (exemplo da H24). A RL-02 liga na consulta real.

import type { DefinicaoRelatorio } from '../tipos'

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
