import { beforeEach, describe, expect, test, vi } from 'vitest'
import { CONTEXTO, FILTROS, foraDaFolha } from '../apoio.testes'
import { CATALOGO, liberado, prontoParaAbrir } from '../catalogo'
import { centavos } from '../formatos'
import { medidorPdf } from '../metricas'
import { montarModelo } from '../montar'
import { paginar } from '../paginar'
import type { LinhaModelo } from '../tipos'

const rpc = vi.hoisted(() => ({
  relatorio: vi.fn(),
  caixasDoDia: vi.fn(),
  resumoCaixa: vi.fn(),
  contasPagarLista: vi.fn(),
  caixaGeral: vi.fn(),
  estoqueLista: vi.fn(),
  clientesLista: vi.fn(),
  contasReceberLista: vi.fn(),
}))
vi.mock('@/lib/rpc', () => rpc)
const banco = vi.hoisted(() => ({ creditos: [] as Array<{ id: string; credito_saldo: number }> }))
vi.mock('@/lib/supabase/cliente', () => ({
  supabase: { from: () => ({ select: () => ({ gt: async () => ({ data: banco.creditos, error: null }) }) }) },
}))
vi.mock('../leituras', async (original) => {
  const real = await original<typeof import('../leituras')>()
  return { ...real, lerRelatorio: (codigo: string, f: unknown, loja: string) => rpc.relatorio(codigo, f, loja) }
})

type LinhaTabela = Extract<LinhaModelo, { celulas: unknown }>
const total = (ls: LinhaModelo[]) => ls.find((l) => l.tipo === 'total') as LinhaTabela
const LOJA = { lojaId: 'loja-pnz' }
const NOME_LONGO = 'Narguilé Triton Hookah Completo Edição Especial Colecionador com Base de Cristal Lapidado à Mão'

const RESPOSTAS: Record<string, Record<string, unknown>[]> = {
  vendas_periodo: [{ data: '2026-11-02T13:00:00Z', tipo: 'dav', numero: 5001, cliente: null, operador: 'Ana', desconto: 0, total: 10.1 }],
  produtos_vendidos: [
    { codigo: '006264', descricao: NOME_LONGO, quantidade: 3, total: 90, custo: 60, margem_pct: 33.33 },
    { codigo: '000010', descricao: 'Seda Zomo Rosa', quantidade: 10, total: 30, custo: 15, margem_pct: 50 },
  ],
  sangrias_suprimentos: [
    { data: '2026-11-02T13:00:00Z', tipo: 'sangria', valor: 200, justificativa: 'Excesso na gaveta', caixa_de: 'Ana', terminal: 1, operador: 'Ana' },
    { data: '2026-11-02T14:00:00Z', tipo: 'suprimento', valor: 50.5, justificativa: null, caixa_de: 'Ana', terminal: 1, operador: 'Ana' },
  ],
  entrada_saida_estoque: [
    { data: '2026-11-02T13:00:00Z', produto: NOME_LONGO, tipo: 'entrada', local: 'fundo', quantidade: 12, antes: 3, depois: 15, motivo: 'compra_sem_nota', observacao: 'Nota chega depois', usuario: 'Ana' },
    { data: '2026-11-03T13:00:00Z', produto: 'Seda Zomo Rosa', tipo: 'saida', local: 'frente', quantidade: -2, antes: 8, depois: 6, motivo: 'perda_avaria', observacao: null, usuario: 'Ana' },
  ],
  historico_custo: [
    { data: '2026-11-02T13:00:00Z', produto: 'Seda Zomo Rosa', custo_anterior: 1.5, custo_novo: 1.8, variacao_pct: 20, origem: 'xml', documento: 'NF 123', usuario: 'Ana' },
    { data: '2026-11-03T13:00:00Z', produto: 'Isqueiro Clipper', custo_anterior: 4, custo_novo: 3, variacao_pct: -25, origem: 'manual', documento: null, usuario: 'Ana' },
  ],
  transferencias: [
    { numero: 12, data: '2026-11-02T13:00:00Z', rota: 'Fundo de loja → Frente de loja', produto: NOME_LONGO, quantidade: 2, valor_custo: 300, situacao: 'transferido', motivo_desfazer: null },
    { numero: 13, data: '2026-11-03T13:00:00Z', rota: 'Fundo de loja → Frente de loja', produto: 'Seda Zomo Rosa', quantidade: 5, valor_custo: 7.5, situacao: 'desfeito', motivo_desfazer: 'Contagem errada' },
  ],
  precos_alterados: [
    { data: '2026-11-02T13:00:00Z', produto: 'Seda Zomo Rosa', de: 3, para: 3.5, usuario: 'Ana' },
    { data: '2026-11-03T13:00:00Z', produto: 'Isqueiro Clipper', de: 10, para: 9, usuario: 'Arthur' },
  ],
}

const RESUMO = (id: string, dav: number, extra: Partial<Record<string, unknown>> = {}) => ({
  caixa_id: id,
  por_forma: [
    { forma: 'Dinheiro', vendas: dav / 2, recebido_clientes: 10, total: dav / 2 + 10 },
    { forma: 'PIX', vendas: dav / 2, recebido_clientes: 0, total: dav / 2 },
  ],
  vendido_dav: dav,
  vendido_nfce: 0,
  prazo_liquido: 0,
  recebido_clientes: 10,
  devolucoes: 0,
  sangrias: 100,
  suprimentos: 50,
  dinheiro_gaveta: 300,
  divergencias: [],
  vendas_abertas: 0,
  davs_sem_nota: 2,
  ...extra,
})

const PRODUTO = (id: string, descricao: string, quantidade: number, minimo: number, extra: Record<string, unknown> = {}) => ({
  id, codigo_formatado: id.padStart(6, '0'), descricao, categoria: 'Sedas', custo: 1.5, preco_venda: 3, quantidade, minimo, ativo: true,
  situacao: quantidade <= minimo && minimo > 0 ? 'repor' : 'normal', ...extra,
})

beforeEach(() => {
  banco.creditos = [{ id: 'cli-2', credito_saldo: 25.5 }]
  rpc.estoqueLista.mockImplementation(async ({ p_local, p_filtro }: { p_local: string; p_filtro: string }) => {
    const frente = [PRODUTO('10', 'Seda Zomo Rosa', 2, 6), PRODUTO('11', NOME_LONGO, 1, 4), PRODUTO('12', 'Isqueiro Clipper', 9, 3), PRODUTO('13', 'Piteira', 0, 2)]
    const fundo = [PRODUTO('10', 'Seda Zomo Rosa', 40, 0), PRODUTO('11', NOME_LONGO, 1, 0), PRODUTO('12', 'Isqueiro Clipper', 5, 0), PRODUTO('13', 'Piteira', 0, 0)]
    const lista = p_local === 'frente' ? frente : fundo
    return p_filtro === 'repor' ? lista.filter((p) => p.situacao === 'repor') : lista
  })
  rpc.clientesLista.mockResolvedValue([
    { id: 'cli-1', nome: 'Mariana Albuquerque', telefone: '87999990000', cidade: 'Petrolina', uf: 'PE', compras: 12, total_gasto: 980.4, ultima_compra: '2026-11-20T15:00:00Z', bloqueado: false, etiquetas: [] },
    { id: 'cli-2', nome: 'Tabacaria do Porto Ltda', telefone: null, cidade: null, uf: null, compras: 3, total_gasto: 1500, ultima_compra: null, bloqueado: true, etiquetas: [] },
  ])
  rpc.contasReceberLista.mockResolvedValue([
    { cliente_id: 'cli-2', nome: 'Tabacaria do Porto Ltda', telefone: null, limite: 2000, em_aberto: 480.1, vencido: 100, proximo_vencimento: '2026-12-01', uso_limite_pct: 24.01, situacao: 'em_atraso' },
    { cliente_id: 'cli-3', nome: 'João Victor Sampaio', telefone: null, limite: 500, em_aberto: 79.9, vencido: 0, proximo_vencimento: '2026-12-10', uso_limite_pct: 15.98, situacao: 'em_dia' },
  ])
  rpc.relatorio.mockImplementation(async (codigo: string) => ({ linhas: RESPOSTAS[codigo] ?? [], por_forma: [{ forma: 'PIX', valor: 10.1 }] }))
  rpc.caixasDoDia.mockImplementation(async ({ p_data }: { p_data: string }) =>
    p_data === '2026-11-02'
      ? [
          { id: 'c1', terminal: 1, operador: 'Ana', operador_id: 'op-ana', aberto_em: '2026-11-02T11:00:00Z', fechado_em: '2026-11-02T21:00:00Z', vendido: 400.1, situacao: 'fechado', tem_divergencia: false },
          { id: 'c2', terminal: 2, operador: 'Arthur', operador_id: 'op-arthur', aberto_em: '2026-11-02T12:00:00Z', fechado_em: null, vendido: 99.9, situacao: 'aberto', tem_divergencia: true },
        ]
      : [],
  )
  rpc.resumoCaixa.mockImplementation(async ({ p_caixa_id }: { p_caixa_id: string }) =>
    p_caixa_id === 'c1'
      ? RESUMO('c1', 400.1)
      : RESUMO('c2', 99.9, {
          divergencias: [{ forma: 'Dinheiro', valor_sistema: 100, valor_contado: 90, diferenca: -10, motivo: 'Troco errado', observacao: null, usuario: 'Arthur', criado_em: '2026-11-02T20:00:00Z' }],
        }),
  )
  rpc.contasPagarLista.mockResolvedValue([
    { id: '1', fornecedor: 'Distribuidora Vale', descricao: 'Sedas', categoria: 'compra', documento: 'NF 9', valor: 500, pago_valor: 200, falta: 300, vencimento: '2026-11-10', situacao: 'aberta', vencida: true },
    { id: '2', fornecedor: null, descricao: 'Aluguel', categoria: 'aluguel', documento: null, valor: 1500, pago_valor: 1500, falta: 0, vencimento: '2026-11-05', situacao: 'paga', vencida: false },
  ])
  rpc.caixaGeral.mockResolvedValue([
    { id: 'l1', data: '2026-11-02', conta: 'Caixa da loja', tipo: 'entrada', categoria: 'fechamento_caixa', descricao: 'Fechamento T01 · Dinheiro', valor: 210.05, caixa_id: 'c1', usuario: 'Ana' },
    { id: 'l2', data: '2026-11-02', conta: 'Caixa da loja', tipo: 'saida', categoria: 'conta_paga', descricao: 'Aluguel', valor: 100.1, caixa_id: null, usuario: 'Arthur' },
    { id: 'l3', data: '2026-11-03', conta: 'PIX', tipo: 'entrada', categoria: 'fechamento_caixa', descricao: 'Fechamento T01 · PIX', valor: 0.2, caixa_id: 'c1', usuario: 'Ana' },
  ])
})

const ach = (id: string) => CATALOGO.find((r) => r.definicao.id === id)!
async function modelo(id: string, filtros = FILTROS) {
  const r = ach(id)
  return montarModelo(r.definicao, await r.carregar!(filtros, LOJA), filtros, CONTEXTO)
}

describe('RL-02 · relatórios da especificação', () => {
  test('RL-02 · catálogo: os 17 da H23; os sem consulta ficam "Em preparação"', () => {
    expect(CATALOGO.map((r) => r.definicao.titulo)).toEqual([
      'Vendas por período', 'Produtos vendidos', 'Fechamento', 'Sangrias e suprimentos', 'Listagem de produtos',
      'Estoque mínimo e reposição', 'Produtos com alteração no preço', 'Histórico de custo', 'Entrada e saída manual de estoque',
      'Transferências de estoque', 'Listagem de clientes', 'Contas a receber', 'Contas a pagar', 'DRE', 'Balancete', 'Caixa geral', 'Fluxo de caixa',
    ])
    expect(CATALOGO.filter((r) => !prontoParaAbrir(r)).map((r) => r.definicao.id)).toEqual(['dre', 'balancete'])
  })

  test('RL-02 · permissão por relatório: sem financeiro.caixa_geral, caixa geral e fluxo somem', () => {
    const tem = (c?: string | null) => !c || c === 'relatorios.ver'
    const vistos = CATALOGO.filter((r) => liberado(r, tem)).map((r) => r.definicao.id)
    expect(vistos).toContain('vendas-por-periodo')
    expect(vistos).not.toContain('caixa-geral')
    expect(vistos).not.toContain('fechamento')
  })

  test('RL-02 · cada relatório pronto lê a consulta certa com período, operador e loja', async () => {
    const f = { ...FILTROS, operadorId: 'op-ana', operadorNome: 'Ana', produtoId: 'prod-1' }
    await modelo('historico-custo', f)
    expect(rpc.relatorio).toHaveBeenLastCalledWith('historico_custo', f, 'loja-pnz')
    await modelo('vendas-por-periodo', f)
    expect(rpc.relatorio).toHaveBeenLastCalledWith('vendas_periodo', f, 'loja-pnz')
    await modelo('contas-pagar')
    expect(rpc.contasPagarLista).toHaveBeenCalledWith({ p_loja_id: 'loja-pnz', p_situacao: 'todas', p_de: '2026-11-01', p_ate: '2026-11-24' })
  })

  test('RL-02 · Vendas por período: Forma e Pagamentos vazios até a consulta trazer (sem "0" no total)', async () => {
    const m = await modelo('vendas-por-periodo')
    const tf = total(m.secoes[0].linhas)
    expect(tf.celulas[1].texto).toBe('')
    expect(tf.celulas[2].texto).toBe('10,10')
  })

  test('RL-02 · Produtos vendidos: margem = lucro ÷ venda, e no total lucro total ÷ venda total', async () => {
    const m = await modelo('produtos-vendidos')
    const dados = m.secoes[0].linhas.filter((l) => l.tipo === 'dados') as LinhaTabela[]
    expect(dados.map((l) => l.celulas[6].texto)).toEqual(['33,3%', '50,0%'])
    const t = total(m.secoes[0].linhas)
    expect(t.celulas.slice(3).map((c) => c.texto)).toEqual(['120,00', '75,00', '45,00', '37,5%'])
  })

  test('RL-02 · Sangrias e suprimentos: um grupo cada, sem somar um com o outro', async () => {
    const m = await modelo('sangrias-suprimentos')
    const ls = m.secoes[0].linhas
    expect(ls.filter((l) => l.tipo === 'grupo').map((l) => (l as { texto: string }).texto)).toEqual(['Sangrias', 'Suprimentos'])
    expect(ls.some((l) => l.tipo === 'total')).toBe(false)
    expect(ls.find((l) => l.tipo === 'resumo')).toMatchObject({ rotulo: 'Sangrias / suprimentos', valores: [{ texto: '200,00' }, { texto: '50,50' }] })
  })

  test('RL-02 · Entrada e saída manual: tipo e local, antes → depois, motivo e a linha entradas / saídas / saldo', async () => {
    const m = await modelo('entrada-saida-estoque')
    const [a] = m.secoes[0].linhas as LinhaTabela[]
    expect(a.celulas.map((c) => c.texto).slice(2, 6)).toEqual(['Entrada · Fundo de loja', '12', '3 → 15', 'Compra sem nota · Nota chega depois'])
    expect(m.secoes[0].linhas.filter((l) => l.tipo === 'resumo').map((l) => (l as { valores: { texto: string }[] }).valores.map((v) => v.texto))).toEqual([['2'], ['12', '2', '10']])
  })

  test('RL-02 · Histórico de custo: variação %, altas e quedas', async () => {
    const m = await modelo('historico-custo')
    const ls = m.secoes[0].linhas as LinhaTabela[]
    expect(ls.slice(0, 2).map((l) => l.celulas[4].texto)).toEqual(['20,0%', '-25,0%'])
    expect(m.secoes[0].linhas.at(-1)).toMatchObject({ rotulo: 'Altas / quedas', valores: [{ texto: '1' }, { texto: '1' }] })
  })

  test('RL-02 · Transferências: o desfeito fica fora do transferido a custo', async () => {
    const m = await modelo('transferencias')
    const resumo = m.secoes[0].linhas.filter((l) => l.tipo === 'resumo') as Array<{ rotulo: string; valores: { texto: string }[] }>
    expect(resumo.map((r) => [r.rotulo, r.valores[0].texto])).toEqual([
      ['Transferido a custo', '300,00'],
      ['Desfeito a custo', '7,50'],
    ])
  })

  test('RL-02 · Preços alterados e caixa geral: o operador vai para o banco pelo id', async () => {
    const f = { ...FILTROS, operadorId: 'op-arthur', operadorNome: 'Arthur' }
    const m = await modelo('precos-alterados', f)
    expect(rpc.relatorio).toHaveBeenLastCalledWith('precos_alterados', f, 'loja-pnz')
    const ls = m.secoes[0].linhas.filter((l) => l.tipo === 'dados') as LinhaTabela[]
    expect(ls.map((l) => l.celulas[4].texto)).toEqual(['16,7%', '-10,0%'])
    await modelo('caixa-geral', f)
    expect(rpc.caixaGeral).toHaveBeenLastCalledWith({ p_loja_id: 'loja-pnz', p_de: '2026-11-01', p_ate: '2026-11-24', p_operador_id: 'op-arthur' })
  })

  test('RL-02 · Fechamento (teste cruzado): vendido = soma dos caixas e recebido por forma = soma dos resumos', async () => {
    const m = await modelo('fechamento')
    const [caixas, formas, totalizadores, divergencias] = m.secoes
    expect(m.secoes.map((s) => s.id)).toEqual(['caixas', 'formas', 'totalizadores', 'divergencias'])
    expect(centavos(total(caixas.linhas).celulas[5].valor)).toBe(40010 + 9990)
    expect(total(formas.linhas).celulas.map((c) => c.texto)).toEqual(['Total', '500,00', '20,00', '520,00'])
    expect((totalizadores.linhas[0] as LinhaTabela).celulas.map((c) => c.texto)).toEqual(['Vendido no DAV', '500,00'])
    expect((divergencias.linhas[0] as LinhaTabela).celulas[4].texto).toBe('-10,00')
    expect(caixas.linhas.find((l) => l.tipo === 'resumo')).toMatchObject({ valores: [{ texto: '0' }, { texto: '4' }] })
  })

  test('RL-02 · Fechamento: filtro Operador pelo id fica só com os caixas dele e a divergência some quando não há', async () => {
    const m = await modelo('fechamento', { ...FILTROS, operadorId: 'op-ana', operadorNome: 'outro nome' })
    expect(rpc.resumoCaixa).not.toHaveBeenCalledWith({ p_caixa_id: 'c2' })
    expect(m.secoes.map((s) => s.id)).toEqual(['caixas', 'formas', 'totalizadores'])
  })

  test('RL-02 · Contas a pagar: por situação (vencida, paga), com subtotal', async () => {
    const m = await modelo('contas-pagar')
    const ls = m.secoes[0].linhas
    expect(ls.filter((l) => l.tipo === 'grupo').map((l) => (l as { texto: string }).texto)).toEqual(['Vencida', 'Paga'])
    expect(ls.filter((l) => l.tipo === 'subtotal')).toHaveLength(2)
  })

  test('RL-02 · Caixa geral e fluxo de caixa (teste cruzado): o saldo do fluxo bate com entradas − saídas do caixa geral', async () => {
    const cg = await modelo('caixa-geral')
    const t = total(cg.secoes[0].linhas)
    expect([t.celulas[4].texto, t.celulas[5].texto]).toEqual(['210,25', '100,10'])
    expect(cg.secoes[0].linhas.at(-1)).toMatchObject({ valores: [{ texto: '110,15' }] })
    const fl = await modelo('fluxo-caixa')
    const dias = fl.secoes[0].linhas.filter((l) => l.tipo === 'dados') as LinhaTabela[]
    expect(dias.map((d) => d.celulas.map((c) => c.texto))).toEqual([
      ['02/11/2026', '210,05', '100,10', '109,95', '109,95'],
      ['03/11/2026', '0,20', '0,00', '0,20', '110,15'],
    ])
    expect(total(fl.secoes[0].linhas).celulas[3].texto).toBe('110,15')
  })

  test('RL-02 · todos os relatórios prontos cabem na folha A4 (nome longo, paisagem)', async () => {
    for (const r of CATALOGO.filter(prontoParaAbrir)) {
      const m = await modelo(r.definicao.id)
      const paginas = paginar(m, medidorPdf)
      expect(foraDaFolha(paginas, medidorPdf), r.definicao.id).toEqual([])
    }
  })

  test('RL-02 · Listagem de produtos: estoque da Frente e do Fundo (sem Matriz, D1) e margem', async () => {
    const m = await modelo('listagem-produtos')
    const linhas = m.secoes[0].linhas.filter((l) => l.tipo === 'dados') as LinhaTabela[]
    expect(linhas.map((l) => [l.celulas[1].texto, l.celulas[5].texto, l.celulas[6].texto])).toEqual([
      ['Seda Zomo Rosa', '2', '40'],
      [NOME_LONGO, '1', '1'],
      ['Isqueiro Clipper', '9', '5'],
      ['Piteira', '0', '0'],
    ])
    expect(linhas[0].celulas[4].texto).toBe('50,0%')
    expect(m.secoes[0].linhas.at(-1)).toMatchObject({ rotulo: 'Estoque a custo (frente + fundo)', valores: [{ texto: '87,00' }] })
    expect(rpc.estoqueLista).toHaveBeenCalledWith({ p_loja_id: 'loja-pnz', p_local: 'fundo', p_filtro: 'todos' })
  })

  test('RL-02 · Estoque mínimo: só a frente no mínimo ou abaixo, dizendo se transfere do fundo ou se compra', async () => {
    const m = await modelo('estoque-minimo')
    const linhas = m.secoes[0].linhas.filter((l) => l.tipo === 'dados') as LinhaTabela[]
    expect(linhas.map((l) => [l.celulas[1].texto, l.celulas[4].texto, l.celulas[6].texto])).toEqual([
      ['Seda Zomo Rosa', '4', 'Transferir 4 do fundo'],
      [NOME_LONGO, '3', 'Transferir 1 do fundo e comprar 2'],
      ['Piteira', '2', 'Comprar 2'],
    ])
    expect(m.secoes[0].linhas.at(-1)).toMatchObject({ valores: [{ texto: '2' }, { texto: '2' }] })
  })

  test('RL-02 · Listagem de clientes: do CRM, com o crédito do cliente', async () => {
    const m = await modelo('listagem-clientes')
    const linhas = m.secoes[0].linhas.filter((l) => l.tipo === 'dados') as LinhaTabela[]
    expect(linhas.map((l) => [l.celulas[0].texto, l.celulas[2].texto, l.celulas[6].texto, l.celulas[7].texto])).toEqual([
      ['Mariana Albuquerque', 'Petrolina-PE', '', 'Ativo'],
      ['Tabacaria do Porto Ltda', '', '25,50', 'Bloqueado'],
    ])
    expect(total(m.secoes[0].linhas).celulas[6].texto).toBe('25,50')
    expect(rpc.clientesLista).toHaveBeenCalledWith({ p_filtro: 'todos', p_limite: 500, p_offset: 0 })
  })

  test('RL-02 · Contas a receber: em aberto e vencido somados, uso do limite', async () => {
    const m = await modelo('contas-receber')
    const t = total(m.secoes[0].linhas)
    expect([t.celulas[2].texto, t.celulas[3].texto]).toEqual(['560,00', '100,00'])
    const [a] = m.secoes[0].linhas as LinhaTabela[]
    expect([a.celulas[5].texto, a.celulas[6].texto]).toEqual(['24,0%', 'Em atraso'])
  })

  test('RL-02 · relatório de posição (sem período) mostra "Situação atual" no cabeçalho', async () => {
    const m = await modelo('estoque-minimo')
    const textos = paginar(m, medidorPdf)[0].elementos.flatMap((e) => (e.tipo === 'texto' ? e.linhas : []))
    expect(textos).toContain('Situação atual')
  })
})
