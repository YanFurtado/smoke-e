import { describe, expect, it } from 'vitest'
import type { Relatorio, ResumoCaixa } from '@/lib/rpc'
import { deRelatorioRpc } from '@/apps/host/relatorios/_motor/definicoes/vendas-por-periodo'
import type { CaixaDoDia } from './fonte'
import { dataBr, diaLocal, diaValido, hora } from './formato'
import { CAIXAS_EXEMPLO, DIVERGENCIA_ANA, FORMA, resumosExemplo } from './memoria'
import { conferirComRelatorio, diferencaCega, divergenciasAtivas, linhasConferencia, podeDesfazer, situacaoNaLista, somaDoVendido, textoDiferenca } from './regras'

const HOJE = '2026-11-24'
const caixa = (mudar: Partial<CaixaDoDia>): CaixaDoDia => ({ ...CAIXAS_EXEMPLO[0], ...mudar })
const resumoAna = (mudar: Partial<ResumoCaixa> = {}): ResumoCaixa => ({ ...resumosExemplo()['cx-ana'], ...mudar })

describe('RT-01 · H03 situação na lista', () => {
  it('RT-01 · caixa de dia anterior nunca aparece como Aberto: vira "Sem fechamento"', () => {
    expect(situacaoNaLista(caixa({ abertoEm: '2026-11-23T08:00:00-03:00' }), HOJE)).toBe('sem_fechamento')
    expect(situacaoNaLista(caixa({ abertoEm: '2026-11-24T00:01:00-03:00' }), HOJE)).toBe('aberto')
  })

  it('RT-01 · o dia é o da loja: 23:59 de Recife ainda é o mesmo dia mesmo já sendo o dia seguinte em UTC', () => {
    expect(diaLocal('2026-11-24T23:59:00-03:00')).toBe('2026-11-24')
    expect(diaLocal('2026-11-25T02:59:00.000Z')).toBe('2026-11-24')
    expect(situacaoNaLista(caixa({ abertoEm: '2026-11-24T23:59:00-03:00' }), '2026-11-24')).toBe('aberto')
    expect(situacaoNaLista(caixa({ abertoEm: '2026-11-24T23:59:00-03:00' }), '2026-11-25')).toBe('sem_fechamento')
  })

  it('RT-01 · fechado com divergência, fechado e fechado sozinho', () => {
    const fechado = { fechadoEm: '2026-11-24T13:10:00-03:00', situacao: 'fechado' as const }
    expect(situacaoNaLista(caixa({ ...fechado, temDivergencia: true }), HOJE)).toBe('divergencia')
    expect(situacaoNaLista(caixa({ ...fechado }), HOJE)).toBe('fechado')
    expect(situacaoNaLista(caixa({ ...fechado, situacao: 'fechado_automaticamente' }), HOJE)).toBe('fechado_automaticamente')
    // dia anterior fechado continua fechado
    expect(situacaoNaLista(caixa({ ...fechado, abertoEm: '2026-11-20T08:00:00-03:00' }), HOJE)).toBe('fechado')
  })
})

describe('RT-01 · H03 soma do Vendido', () => {
  it('RT-01 · soma em centavos inteiros (0,1 + 0,2 = 0,30) e conferência com o relatório', () => {
    const soma = somaDoVendido([caixa({ vendido: 0.1 }), caixa({ vendido: 0.2 })])
    expect(soma).toBe(0.3)
    expect(conferirComRelatorio(soma, 0.3)).toEqual({ estado: 'igual' })
    expect(conferirComRelatorio(3482.5, 4133.55)).toEqual({ estado: 'difere', relatorio: 4133.55, diferenca: -651.05 })
  })

  it('RT-01 · a soma da coluna bate com o total que o motor do relatório Vendas por período mostra, nas mesmas vendas', () => {
    // As vendas do dia como a RPC relatorio('vendas_periodo') devolve: uma linha por venda.
    const total = ['1846.20', '1012.30', '624.00']
    const relatorio = {
      linhas: [
        { data: '2026-11-24T08:12:00-03:00', tipo: 'dav', numero: 4902, cliente: null, operador: 'Arthur', total: total[0] },
        { data: '2026-11-24T09:05:00-03:00', tipo: 'nfce', numero: 1104, cliente: null, operador: 'Ana', total: total[1] },
        { data: '2026-11-24T13:30:00-03:00', tipo: 'dav', numero: 4903, cliente: null, operador: 'Carla', total: total[2] },
      ],
      por_forma: [],
    } as unknown as Pick<Relatorio, 'linhas' | 'por_forma'>
    const vendas = deRelatorioRpc(relatorio).vendas as unknown as Array<{ total: string }>
    const doRelatorio = vendas.reduce((s, v) => s + Math.round(Number(v.total) * 100), 0) / 100
    expect(somaDoVendido(CAIXAS_EXEMPLO)).toBe(3482.5)
    expect(conferirComRelatorio(somaDoVendido(CAIXAS_EXEMPLO), doRelatorio)).toEqual({ estado: 'igual' })
  })
})

describe('RT-01 · H03 conferência por forma', () => {
  it('RT-01 · divergência lançada: sistema, contado e diferença são os da própria divergência; dinheiro compara com a gaveta', () => {
    const linhas = linhasConferencia(resumoAna())
    const dinheiro = linhas.find((l) => l.chave === FORMA.dinheiro)!
    expect(dinheiro).toMatchObject({ rotulo: 'Dinheiro (gaveta)', sistema: 412, informado: 402, diferenca: -10, origem: 'divergencia' })
    const pix = linhas.find((l) => l.chave === FORMA.pix)!
    expect(pix).toMatchObject({ rotulo: 'Pix', sistema: 318.4, informado: 318.4, diferenca: 0, origem: 'conferido' })
    expect(linhas.find((l) => l.chave === FORMA.prazo)).toMatchObject({ rotulo: 'PRAZO', foraDoTotal: true })
  })

  it('RT-01 · desfeita a divergência, o caixa volta a mostrar o valor do sistema', () => {
    const linhas = linhasConferencia(resumoAna({ divergencias: [] }))
    expect(linhas.find((l) => l.chave === FORMA.dinheiro)).toMatchObject({ rotulo: 'Dinheiro', sistema: 412, informado: 412, diferenca: 0 })
  })

  it('RT-01 · caixa aberto: ainda sem informado nem diferença', () => {
    const r = resumosExemplo()['cx-arthur']
    for (const l of linhasConferencia(r)) expect(l).toMatchObject({ informado: null, diferenca: null, origem: 'aberto' })
  })

  it('RT-01 · fechamento cego: o contado de cada forma e a diferença em centavos', () => {
    const r = resumoAna({ divergencias: [], por_forma: resumoAna().por_forma.map((f) => (f.forma_id === FORMA.pix ? { ...f, informado: 318.1 } : { ...f, informado: f.total })) })
    const pix = linhasConferencia(r).find((l) => l.chave === FORMA.pix)!
    expect(pix).toMatchObject({ sistema: 318.4, informado: 318.1, diferenca: -0.3, origem: 'cego' })
    expect(diferencaCega(0.3, 0.1)).toBe(0.2)
  })

  it('RT-01 · divergência de forma que o resumo não lista continua na conferência', () => {
    const r = resumoAna({ por_forma: resumoAna().por_forma.filter((f) => f.forma_id !== FORMA.creditoCliente), divergencias: [{ ...DIVERGENCIA_ANA, id: 'd2', forma_id: 'f-outra', forma: 'Vale', valor_sistema: 0, valor_contado: 5, diferenca: 5 }] })
    const vale = linhasConferencia(r).find((l) => l.chave === 'f-outra')
    expect(vale).toMatchObject({ rotulo: 'Vale', informado: 5, diferenca: 5 })
  })

  it('RT-01 · divergências em vigor, da mais antiga para a mais nova', () => {
    const nova = { ...DIVERGENCIA_ANA, id: 'd2', criado_em: '2026-11-24T13:20:00-03:00' }
    const velha = { ...DIVERGENCIA_ANA, id: 'd1', criado_em: '2026-11-24T13:08:00-03:00' }
    expect(divergenciasAtivas(resumoAna({ divergencias: [nova, velha] })).map((d) => d.id)).toEqual(['d1', 'd2'])
  })

  it('RT-01 · diferença com o sinal de menos da tabela, "+" na sobra e 0,00 no zero', () => {
    expect(textoDiferenca(-10)).toBe('−10,00')
    expect(textoDiferenca(5)).toBe('+5,00')
    expect(textoDiferenca(0)).toBe('0,00')
    expect(textoDiferenca(-1234.5)).toBe('−1.234,50')
  })
})

describe('RT-01 · H03 desfazer só no mesmo dia', () => {
  it('RT-01 · vale até 23:59 do dia do lançamento (data do servidor) e não vale no dia seguinte', () => {
    const d = { criado_em: '2026-11-24T13:08:00-03:00' }
    expect(podeDesfazer(d, '2026-11-24')).toBe(true)
    expect(podeDesfazer(d, '2026-11-25')).toBe(false)
    // 21:00 em Recife já é 00:00 em UTC: quem usasse a data UTC erraria o dia
    expect(podeDesfazer({ criado_em: '2026-11-24T21:00:00-03:00' }, '2026-11-24')).toBe(true)
    expect(podeDesfazer({ criado_em: '2026-11-24T23:59:00-03:00' }, '2026-11-25')).toBe(false)
  })
})

describe('RT-01 · H03 formatos', () => {
  it('RT-01 · datas do servidor no fuso da loja', () => {
    expect(hora('2026-11-24T07:58:00-03:00')).toBe('07:58')
    expect(hora('2026-11-25T02:59:00.000Z')).toBe('23:59')
    expect(dataBr('2026-11-24')).toBe('24/11/2026')
    expect(dataBr('2026-11-25T02:59:00.000Z')).toBe('24/11/2026')
    expect(diaValido('2026-02-30')).toBe(false)
    expect(diaValido('2026-11-24')).toBe(true)
    expect(diaValido('24/11/2026')).toBe(false)
  })
})
