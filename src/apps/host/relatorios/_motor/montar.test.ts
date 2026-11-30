import { describe, expect, test } from 'vitest'
import { CONTEXTO, DEF_ESTOQUE, FILTROS, congelar, dadosEstoque } from './apoio.testes'
import { deRelatorioRpc, vendasPorPeriodo } from './definicoes/vendas-por-periodo'
import { VENDAS_EXEMPLO } from './definicoes/vendas-por-periodo.exemplo'
import { centavos } from './formatos'
import { montarModelo } from './montar'
import { dadosDoExemplo } from './definicoes/vendas-por-periodo.exemplo'
import type { FiltrosRelatorio as FiltrosExemplo } from './tipos'

const relatorioVendasPorPeriodo = async (f: FiltrosExemplo) => dadosDoExemplo(f)
import type { DefinicaoRelatorio, LinhaModelo } from './tipos'

type LinhaTabela = Extract<LinhaModelo, { celulas: unknown }>
const totalDe = (linhas: LinhaModelo[]) => linhas.find((l) => l.tipo === 'total') as LinhaTabela

describe('RL-01 · modelo do relatório (totais e agrupamentos)', () => {
  test('RL-01 · total soma em centavos: 0,10 + 0,20 + 0,05 = 0,35 (sem erro de ponto flutuante)', () => {
    const def: DefinicaoRelatorio = {
      id: 't',
      titulo: 'T',
      categoria: 'T',
      filtros: { periodo: true, operador: true },
      secoes: [{ id: 's', colunas: [{ chave: 'n', rotulo: 'Nome', tipo: 'texto' }, { chave: 'v', rotulo: 'Valor', tipo: 'dinheiro' }] }],
    }
    const m = montarModelo(def, { s: [{ n: 'a', v: 0.1 }, { n: 'b', v: '0.20' }, { n: 'c', v: 0.05 }] }, FILTROS, CONTEXTO)
    const total = totalDe(m.secoes[0].linhas)
    expect(total.celulas[0].texto).toBe('Total')
    expect(total.celulas[1]).toEqual({ texto: '0,35', valor: 0.35, tipo: 'dinheiro' })
  })

  test('RL-01 · Vendas por período: faturado por forma bate com a soma das vendas e a % fecha em 100,0%', async () => {
    const dados = await relatorioVendasPorPeriodo(FILTROS)
    const m = montarModelo(vendasPorPeriodo, dados, FILTROS, CONTEXTO)
    const [formas, vendas] = m.secoes
    const somaVendas = VENDAS_EXEMPLO.reduce((a, v) => a + Math.round(v.total * 100), 0)
    const tf = totalDe(formas.linhas)
    const tv = totalDe(vendas.linhas)
    expect(centavos(tf.celulas[2].valor)).toBe(somaVendas)
    expect(centavos(tv.celulas[5].valor)).toBe(somaVendas)
    expect(tf.celulas[1].valor).toBe(VENDAS_EXEMPLO.length) // pagamentos
    expect(tf.celulas[3].texto).toBe('100,0%')
    const nVendas = vendas.linhas.find((l) => l.tipo === 'resumo')
    expect(nVendas).toMatchObject({ rotulo: 'Número de vendas', valores: [{ valor: VENDAS_EXEMPLO.length }] })
  })

  test('RL-01 · filtro Operador: só as vendas da Ana, e os totais seguem as linhas', async () => {
    const ana = { ...FILTROS, operadorId: '00000000-0000-4000-8000-000000000001', operadorNome: 'Ana' }
    const dados = await relatorioVendasPorPeriodo(ana)
    const m = montarModelo(vendasPorPeriodo, dados, ana, CONTEXTO)
    const linhas = m.secoes[1].linhas.filter((l) => l.tipo === 'dados') as LinhaTabela[]
    expect(linhas.length).toBe(VENDAS_EXEMPLO.filter((v) => v.operador === 'Ana').length)
    expect(linhas.every((l) => l.celulas[3].texto === 'Ana')).toBe(true)
    const soma = linhas.reduce((a, l) => a + (centavos(l.celulas[5].valor) ?? 0), 0)
    expect(centavos(totalDe(m.secoes[1].linhas).celulas[5].valor)).toBe(soma)
    expect(centavos(totalDe(m.secoes[0].linhas).celulas[2].valor)).toBe(soma)
  })

  test('RL-01 · agrupamento com subtotal por usuário, total e resumo (entradas / saídas / saldo)', () => {
    const dados = dadosEstoque(12)
    const m = montarModelo(DEF_ESTOQUE, dados, FILTROS, CONTEXTO)
    const ls = m.secoes[0].linhas
    expect(ls.filter((l) => l.tipo === 'grupo').map((l) => (l as { texto: string }).texto)).toEqual([
      'Usuário: Maria das Graças Albuquerque Cavalcanti de Sá Leitão Figueiredo',
      'Usuário: Ana',
    ])
    expect(ls.filter((l) => l.tipo === 'subtotal')).toHaveLength(2)
    const qtd = dados.movimentos.map((l) => Number(l.quantidade))
    const entradas = qtd.filter((q) => q > 0).reduce((a, b) => a + b, 0)
    const saidas = -qtd.filter((q) => q < 0).reduce((a, b) => a + b, 0)
    const resumo = ls.filter((l) => l.tipo === 'resumo') as Array<Extract<LinhaModelo, { tipo: 'resumo' }>>
    expect(resumo[0].valores[0].texto).toBe('12')
    expect(resumo[1].valores.map((v) => v.valor)).toEqual([entradas, saidas, entradas - saidas])
    const custo = dados.movimentos.reduce((a, l) => a + (centavos(l.custo) ?? 0), 0)
    expect(centavos(totalDe(ls).celulas[4].valor)).toBe(custo)
  })

  test('RL-01 · seção sem linhas mostra o aviso e não inventa total', () => {
    const m = montarModelo(vendasPorPeriodo, { formas: [], vendas: [] }, FILTROS, CONTEXTO)
    expect(m.secoes[1].linhas[0]).toEqual({ tipo: 'vazio', texto: 'Nenhuma venda no período' })
    expect(m.secoes[1].linhas.some((l) => l.tipo === 'total')).toBe(false)
  })

  test('RL-01 · abrir o relatório não muda nenhum valor (dados congelados, mesmo resultado duas vezes)', async () => {
    const antes = JSON.stringify(VENDAS_EXEMPLO)
    const dados = congelar(await relatorioVendasPorPeriodo(FILTROS))
    const copia = JSON.stringify(dados)
    const m1 = montarModelo(vendasPorPeriodo, dados, FILTROS, CONTEXTO)
    const m2 = montarModelo(vendasPorPeriodo, dados, FILTROS, CONTEXTO)
    expect(JSON.stringify(dados)).toBe(copia)
    expect(JSON.stringify(m1.secoes)).toBe(JSON.stringify(m2.secoes))
    expect(JSON.stringify(await relatorioVendasPorPeriodo(FILTROS))).toBe(copia)
    expect(JSON.stringify(VENDAS_EXEMPLO)).toBe(antes)
  })

  test('RL-01 · resposta da RPC relatorio(vendas_periodo) entra na mesma definição e o total bate com totais.total', () => {
    const rpc = {
      linhas: [
        { data: '2026-11-01T11:12:00Z', tipo: 'dav', numero: 4902, cliente: null, operador: 'Arthur', desconto: 0, total: 37 },
        { data: '2026-11-01T11:31:00Z', tipo: 'nfce', numero: 1104, cliente: 'Mariana Albuquerque', operador: 'Arthur', desconto: 0, total: '289.00' },
      ],
      totais: { vendas: 2, total: 326 },
      por_forma: [{ forma: 'Crédito', valor: 289 }, { forma: 'PIX', valor: 37 }],
    }
    const m = montarModelo(vendasPorPeriodo, deRelatorioRpc(rpc), FILTROS, CONTEXTO)
    const vendas = m.secoes[1].linhas.filter((l) => l.tipo === 'dados') as LinhaTabela[]
    expect(vendas.map((l) => [l.celulas[1].texto, l.celulas[2].texto])).toEqual([
      ['DAV 004902', 'Consumidor'],
      ['NFC-e 1.104', 'Mariana Albuquerque'],
    ])
    expect(centavos(totalDe(m.secoes[1].linhas).celulas[5].valor)).toBe(rpc.totais.total * 100)
    expect(centavos(totalDe(m.secoes[0].linhas).celulas[2].valor)).toBe(rpc.totais.total * 100)
  })
})
