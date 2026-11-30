// Apoio aos testes do motor (não entra no app): definições e dados de teste, conferência dos limites da folha.

import { MEDIDAS } from './paginar'
import type { Medidor } from './metricas'
import type { ContextoEmissao, DadosRelatorio, DefinicaoRelatorio, FiltrosRelatorio, Linha, Pagina } from './tipos'

export const CONTEXTO: ContextoEmissao = {
  empresa: { nomeFantasia: 'Smoke House Tabacaria', loja: 'PNZ', cidade: 'Petrolina', uf: 'PE', cnpj: null },
  usuario: 'Lucas',
  emitidoEm: '2026-11-24T14:40:00-03:00',
}

export const FILTROS: FiltrosRelatorio = { inicio: '2026-11-01', fim: '2026-11-24', operadorId: null }

/** Movimentos de estoque com nomes enormes, palavra sem espaço, grupos, subtotais e resumo. */
export const DEF_ESTOQUE: DefinicaoRelatorio = {
  id: 'entrada-saida-manual',
  titulo: 'Entrada e saída manual de estoque com um título bem comprido para testar a quebra no cabeçalho',
  categoria: 'Produtos e estoque',
  filtros: { periodo: true, operador: true },
  secoes: [
    {
      id: 'movimentos',
      titulo: 'Movimentos',
      agrupar: { chave: 'usuario', rotulo: 'Usuário' },
      colunas: [
        { chave: 'data', rotulo: 'Data e hora', tipo: 'dataHora' },
        { chave: 'produto', rotulo: 'Produto', tipo: 'texto', peso: 3 },
        { chave: 'local', rotulo: 'Tipo e local', tipo: 'texto' },
        { chave: 'quantidade', rotulo: 'Quantidade', tipo: 'quantidade' },
        { chave: 'custo', rotulo: 'Valor a custo', tipo: 'dinheiro' },
        { chave: 'motivo', rotulo: 'Motivo', tipo: 'texto', peso: 2 },
      ],
      resumo: [
        { rotulo: 'Total de lançamentos', valores: [{ calculo: { tipo: 'contagem' }, tipo: 'inteiro' }] },
        {
          rotulo: 'Entradas / saídas / saldo',
          valores: [
            { calculo: { tipo: 'soma', chave: 'quantidade', onde: { chave: 'quantidade', maiorQueZero: true } }, tipo: 'quantidade' },
            { calculo: (ls: readonly Linha[]) => -ls.reduce((a, l) => a + Math.min(0, Number(l.quantidade)), 0), tipo: 'quantidade' },
            { calculo: { tipo: 'soma', chave: 'quantidade' }, tipo: 'quantidade' },
          ],
        },
      ],
    },
  ],
}

const PRODUTOS = [
  'Seda Zomo Rosa',
  'Essência Ziggy Menta 50 g',
  'Narguilé Triton Hookah Completo Edição Especial Colecionador com Base de Cristal Lapidado à Mão e Mangueira de Silicone Lavável Preta Fosca',
  'Piteira_de_vidro_borossilicato_sem_espaco_nenhum_no_nome_cadastrado_pelo_fornecedor_0123456789',
  'Isqueiro Clipper',
  'Charuto Dona Flor Puritos',
]

export function dadosEstoque(n: number): DadosRelatorio {
  const linhas: Linha[] = []
  for (let i = 0; i < n; i++) {
    linhas.push({
      data: `2026-11-${String(1 + (i % 24)).padStart(2, '0')}T${String(8 + (i % 10)).padStart(2, '0')}:15:00-03:00`,
      produto: PRODUTOS[i % PRODUTOS.length],
      local: i % 3 === 0 ? 'Saída · Frente de loja' : 'Entrada · Fundo de loja',
      quantidade: i % 3 === 0 ? -((i % 4) + 1) : (i % 5) + 1,
      custo: ((i * 137) % 9000) / 100 + 0.1,
      motivo: i % 7 === 0 ? 'Avaria na entrega do fornecedor, embalagem violada e produto molhado, devolvido ao estoque como perda' : 'Ajuste de inventário',
      usuario: i % 2 ? 'Ana' : 'Maria das Graças Albuquerque Cavalcanti de Sá Leitão Figueiredo',
    })
  }
  return { movimentos: linhas }
}

/** Congela os dados em profundidade (o motor não pode alterar nada). */
export function congelar<T>(o: T): T {
  if (o && typeof o === 'object') {
    Object.values(o as Record<string, unknown>).forEach(congelar)
    Object.freeze(o)
  }
  return o
}

/** Tudo o que passa da área útil da folha (margens) ou da própria caixa de texto. */
export function foraDaFolha(paginas: Pagina[], medir: Medidor): string[] {
  const erros: string[] = []
  const eps = 0.01
  for (const p of paginas) {
    const minX = MEDIDAS.margemLateral - eps
    const maxX = p.largura - MEDIDAS.margemLateral + eps
    const minY = MEDIDAS.margemTopo - eps
    const maxY = p.altura - MEDIDAS.margemBase + eps
    for (const e of p.elementos) {
      const altura = e.tipo === 'texto' ? e.linhas.length * e.alturaLinha : e.espessura
      const onde = `página ${p.numero}: ${e.tipo === 'texto' ? JSON.stringify(e.linhas[0]).slice(0, 40) : 'régua'}`
      if (e.x < minX || e.x + e.largura > maxX) erros.push(`${onde} sai na horizontal (${e.x.toFixed(1)}..${(e.x + e.largura).toFixed(1)})`)
      if (e.y < minY || e.y + altura > maxY) erros.push(`${onde} sai na vertical (${e.y.toFixed(1)}..${(e.y + altura).toFixed(1)})`)
      if (e.tipo === 'texto') {
        for (const l of e.linhas) {
          const w = medir(l, e.fonte)
          if (w > e.largura + eps) erros.push(`${onde} linha "${l.slice(0, 30)}" tem ${w.toFixed(1)} pt numa caixa de ${e.largura.toFixed(1)}`)
        }
      }
    }
  }
  return erros
}
