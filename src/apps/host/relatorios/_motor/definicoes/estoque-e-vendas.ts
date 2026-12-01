// Relatórios que vêm da RPC `relatorio(...)` (0950_retaguarda): produtos vendidos, sangrias e suprimentos,
// entrada e saída manual, histórico de custo, transferências e preços alterados.

import { lerRelatorio } from '../leituras'
import type { DadosRelatorio, DefinicaoRelatorio, FiltrosRelatorio, Linha } from '../tipos'
import { diferenca, doOperador, rotulo, texto, valor, variacao } from './_comum'

type Carregar = (f: FiltrosRelatorio, a: { lojaId: string }) => Promise<DadosRelatorio>
const linhasDe = (r: { linhas: Record<string, unknown>[] }) => r.linhas ?? []

// ── Produtos vendidos ──────────────────────────────────────────────────────────
export const produtosVendidos: DefinicaoRelatorio = {
  id: 'produtos-vendidos',
  titulo: 'Produtos vendidos',
  categoria: 'Vendas',
  filtros: { periodo: true, operador: true, produto: true },
  secoes: [
    {
      id: 'produtos',
      colunas: [
        { chave: 'codigo', rotulo: 'Código', tipo: 'codigo' },
        { chave: 'descricao', rotulo: 'Produto', tipo: 'texto', peso: 4 },
        { chave: 'quantidade', rotulo: 'Qtd', tipo: 'quantidade' },
        { chave: 'total', rotulo: 'Venda', tipo: 'dinheiro' },
        { chave: 'custo', rotulo: 'Custo', tipo: 'dinheiro' },
        { chave: 'lucro', rotulo: 'Lucro', tipo: 'dinheiro' },
        // Margem = lucro ÷ venda (especificação); no total, lucro total ÷ venda total
        { chave: 'margem', rotulo: 'Margem', tipo: 'percentual', razaoDe: { numerador: 'lucro', denominador: 'total' } },
      ],
      celular: { esquerda: ['descricao', 'margem'], direita: 'total' },
      vazio: 'Nenhum produto vendido no período',
    },
  ],
}
export const carregarProdutosVendidos: Carregar = async (f, a) => ({
  produtos: linhasDe(await lerRelatorio('produtos_vendidos', f, a.lojaId)).map(
    (l): Linha => ({
      codigo: texto(l.codigo),
      descricao: texto(l.descricao),
      quantidade: valor(l.quantidade),
      total: valor(l.total),
      custo: valor(l.custo),
      lucro: diferenca(l.total, l.custo),
    }),
  ),
})

// ── Sangrias e suprimentos ─────────────────────────────────────────────────────
export const sangriasSuprimentos: DefinicaoRelatorio = {
  id: 'sangrias-suprimentos',
  titulo: 'Sangrias e suprimentos',
  categoria: 'Caixa',
  filtros: { periodo: true, operador: true },
  secoes: [
    {
      id: 'movimentos',
      agrupar: { chave: 'grupo' },
      // somar sangria com suprimento não faz sentido: cada grupo fecha no seu subtotal
      total: false,
      colunas: [
        { chave: 'data', rotulo: 'Data', tipo: 'dataHora' },
        { chave: 'caixa', rotulo: 'Caixa', tipo: 'texto', peso: 2 },
        { chave: 'operador', rotulo: 'Operador', tipo: 'texto' },
        { chave: 'justificativa', rotulo: 'Justificativa', tipo: 'texto', peso: 3 },
        { chave: 'valor', rotulo: 'Valor', tipo: 'dinheiro' },
      ],
      resumo: [
        {
          rotulo: 'Sangrias / suprimentos',
          valores: [
            { calculo: { tipo: 'soma', chave: 'valor', onde: { chave: 'tipo', igual: 'sangria' } }, tipo: 'dinheiro' },
            { calculo: { tipo: 'soma', chave: 'valor', onde: { chave: 'tipo', igual: 'suprimento' } }, tipo: 'dinheiro' },
          ],
        },
      ],
      celular: { esquerda: ['data', 'operador'], direita: 'valor' },
      vazio: 'Nenhuma sangria ou suprimento no período',
    },
  ],
}
export const carregarSangriasSuprimentos: Carregar = async (f, a) => ({
  movimentos: linhasDe(await lerRelatorio('sangrias_suprimentos', f, a.lojaId)).map(
    (l): Linha => ({
      data: texto(l.data),
      tipo: texto(l.tipo),
      grupo: l.tipo === 'suprimento' ? 'Suprimentos' : 'Sangrias',
      caixa: [l.terminal ? `Terminal ${String(l.terminal).padStart(2, '0')}` : null, texto(l.caixa_de)].filter(Boolean).join(' · '),
      operador: texto(l.operador),
      justificativa: texto(l.justificativa),
      valor: valor(l.valor),
    }),
  ),
})

// ── Entrada e saída manual de estoque ──────────────────────────────────────────
export const entradaSaidaEstoque: DefinicaoRelatorio = {
  id: 'entrada-saida-estoque',
  titulo: 'Entrada e saída manual de estoque',
  categoria: 'Produtos e estoque',
  filtros: { periodo: true, operador: true, produto: true },
  orientacao: 'paisagem',
  secoes: [
    {
      id: 'movimentos',
      total: false,
      colunas: [
        { chave: 'data', rotulo: 'Data e hora', tipo: 'dataHora' },
        { chave: 'produto', rotulo: 'Produto', tipo: 'texto', peso: 4 },
        { chave: 'tipoLocal', rotulo: 'Tipo e local', tipo: 'texto', peso: 2 },
        { chave: 'quantidade', rotulo: 'Qtd', tipo: 'quantidade', total: 'nenhum' },
        { chave: 'antesDepois', rotulo: 'Estoque antes → depois', tipo: 'codigo' },
        { chave: 'motivo', rotulo: 'Motivo e observação', tipo: 'texto', peso: 3 },
        { chave: 'usuario', rotulo: 'Usuário', tipo: 'texto' },
      ],
      resumo: [
        { rotulo: 'Total de lançamentos', valores: [{ calculo: { tipo: 'contagem' }, tipo: 'inteiro' }] },
        {
          rotulo: 'Entradas / saídas / saldo',
          valores: [
            { calculo: { tipo: 'soma', chave: 'quantidade', onde: { chave: 'quantidade', maiorQueZero: true } }, tipo: 'quantidade' },
            { calculo: (ls) => -ls.reduce((s, l) => s + Math.min(0, Number(l.quantidade) || 0), 0), tipo: 'quantidade' },
            { calculo: { tipo: 'soma', chave: 'quantidade' }, tipo: 'quantidade' },
          ],
        },
      ],
      celular: { esquerda: ['data', 'produto'], direita: 'quantidade' },
      vazio: 'Nenhum lançamento manual no período',
    },
  ],
}
export const carregarEntradaSaidaEstoque: Carregar = async (f, a) => ({
  movimentos: linhasDe(await lerRelatorio('entrada_saida_estoque', f, a.lojaId)).map(
    (l): Linha => ({
      data: texto(l.data),
      produto: texto(l.produto),
      tipoLocal: [rotulo(l.tipo), rotulo(l.local)].filter(Boolean).join(' · '),
      quantidade: valor(l.quantidade),
      antesDepois: l.antes === null || l.antes === undefined ? null : `${l.antes} → ${l.depois}`,
      motivo: [rotulo(l.motivo), texto(l.observacao)].filter(Boolean).join(' · '),
      usuario: texto(l.usuario),
    }),
  ),
})

// ── Histórico de custo ─────────────────────────────────────────────────────────
export const historicoCusto: DefinicaoRelatorio = {
  id: 'historico-custo',
  titulo: 'Histórico de custo',
  categoria: 'Produtos e estoque',
  filtros: { periodo: true, operador: true, produto: true },
  secoes: [
    {
      id: 'custos',
      total: false,
      colunas: [
        { chave: 'data', rotulo: 'Data', tipo: 'dataHora' },
        { chave: 'produto', rotulo: 'Produto', tipo: 'texto', peso: 4 },
        { chave: 'anterior', rotulo: 'Custo anterior', tipo: 'dinheiro', total: 'nenhum' },
        { chave: 'novo', rotulo: 'Custo novo', tipo: 'dinheiro', total: 'nenhum' },
        { chave: 'variacao', rotulo: 'Variação', tipo: 'percentual' },
        { chave: 'origem', rotulo: 'Origem', tipo: 'texto', peso: 2 },
        { chave: 'usuario', rotulo: 'Usuário', tipo: 'texto' },
      ],
      resumo: [
        { rotulo: 'Total de registros', valores: [{ calculo: { tipo: 'contagem' }, tipo: 'inteiro' }] },
        {
          rotulo: 'Altas / quedas',
          valores: [
            { calculo: { tipo: 'contagem', onde: { chave: 'variacao', maiorQueZero: true } }, tipo: 'inteiro' },
            { calculo: { tipo: 'contagem', onde: { chave: 'variacao', menorQueZero: true } }, tipo: 'inteiro' },
          ],
        },
      ],
      celular: { esquerda: ['produto', 'variacao'], direita: 'novo' },
      vazio: 'Nenhuma alteração de custo no período',
    },
  ],
}
export const carregarHistoricoCusto: Carregar = async (f, a) => ({
  custos: linhasDe(await lerRelatorio('historico_custo', f, a.lojaId)).map(
    (l): Linha => ({
      data: texto(l.data),
      produto: texto(l.produto),
      anterior: valor(l.custo_anterior),
      novo: valor(l.custo_novo),
      variacao: variacao(l.custo_anterior, l.custo_novo),
      origem: [rotulo(l.origem), texto(l.documento)].filter(Boolean).join(' · '),
      usuario: texto(l.usuario),
    }),
  ),
})

// ── Transferências de estoque ──────────────────────────────────────────────────
export const transferencias: DefinicaoRelatorio = {
  id: 'transferencias',
  titulo: 'Transferências de estoque',
  categoria: 'Produtos e estoque',
  filtros: { periodo: true, operador: true, produto: true },
  orientacao: 'paisagem',
  secoes: [
    {
      id: 'itens',
      total: false,
      colunas: [
        { chave: 'numero', rotulo: 'Nº', tipo: 'codigo' },
        { chave: 'data', rotulo: 'Data', tipo: 'dataHora' },
        { chave: 'rota', rotulo: 'Rota', tipo: 'texto', peso: 2 },
        { chave: 'produto', rotulo: 'Produto', tipo: 'texto', peso: 4 },
        { chave: 'quantidade', rotulo: 'Qtd', tipo: 'quantidade', total: 'nenhum' },
        { chave: 'custo', rotulo: 'Valor a custo', tipo: 'dinheiro', total: 'nenhum' },
        { chave: 'situacao', rotulo: 'Situação', tipo: 'texto' },
        { chave: 'motivo', rotulo: 'Motivo do desfazer', tipo: 'texto', peso: 2 },
      ],
      // o desfeito voltou ao estoque de origem: somado à parte, para o total transferido ficar certo
      resumo: [
        { rotulo: 'Transferido a custo', valores: [{ calculo: { tipo: 'soma', chave: 'custo', onde: { chave: 'situacao', igual: 'Transferido' } }, tipo: 'dinheiro' }] },
        { rotulo: 'Desfeito a custo', valores: [{ calculo: { tipo: 'soma', chave: 'custo', onde: { chave: 'situacao', igual: 'Desfeito' } }, tipo: 'dinheiro' }] },
      ],
      celular: { esquerda: ['numero', 'produto'], direita: 'quantidade' },
      vazio: 'Nenhuma transferência no período',
    },
  ],
}
export const carregarTransferencias: Carregar = async (f, a) => ({
  itens: linhasDe(await lerRelatorio('transferencias', f, a.lojaId)).map(
    (l): Linha => ({
      numero: texto(l.numero),
      data: texto(l.data),
      rota: texto(l.rota),
      produto: texto(l.produto),
      quantidade: valor(l.quantidade),
      custo: valor(l.valor_custo),
      situacao: rotulo(l.situacao),
      motivo: texto(l.motivo_desfazer),
    }),
  ),
})

// ── Produtos com alteração no preço ────────────────────────────────────────────
export const precosAlterados: DefinicaoRelatorio = {
  id: 'precos-alterados',
  titulo: 'Produtos com alteração no preço',
  categoria: 'Produtos e estoque',
  filtros: { periodo: true, operador: true, produto: true },
  secoes: [
    {
      id: 'precos',
      total: false,
      colunas: [
        { chave: 'data', rotulo: 'Data', tipo: 'dataHora' },
        { chave: 'produto', rotulo: 'Produto', tipo: 'texto', peso: 4 },
        { chave: 'de', rotulo: 'Preço anterior', tipo: 'dinheiro', total: 'nenhum' },
        { chave: 'para', rotulo: 'Preço novo', tipo: 'dinheiro', total: 'nenhum' },
        { chave: 'variacao', rotulo: 'Variação', tipo: 'percentual' },
        { chave: 'usuario', rotulo: 'Usuário', tipo: 'texto' },
      ],
      resumo: [
        { rotulo: 'Total de alterações', valores: [{ calculo: { tipo: 'contagem' }, tipo: 'inteiro' }] },
        {
          rotulo: 'Altas / quedas',
          valores: [
            { calculo: { tipo: 'contagem', onde: { chave: 'variacao', maiorQueZero: true } }, tipo: 'inteiro' },
            { calculo: { tipo: 'contagem', onde: { chave: 'variacao', menorQueZero: true } }, tipo: 'inteiro' },
          ],
        },
      ],
      celular: { esquerda: ['produto', 'variacao'], direita: 'para' },
      vazio: 'Nenhuma alteração de preço no período',
    },
  ],
}
export const carregarPrecosAlterados: Carregar = async (f, a) => ({
  // a consulta de preços não filtra por operador no banco: o filtro vale pelo nome do usuário
  precos: doOperador(
    linhasDe(await lerRelatorio('precos_alterados', f, a.lojaId)).map(
      (l): Linha => ({
        data: texto(l.data),
        produto: texto(l.produto),
        de: valor(l.de),
        para: valor(l.para),
        variacao: variacao(l.de, l.para),
        usuario: texto(l.usuario),
      }),
    ),
    f,
  ),
})
