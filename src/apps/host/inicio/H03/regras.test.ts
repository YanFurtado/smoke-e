import { describe, expect, it } from 'vitest'
import type { Relatorio, ResumoCaixa } from '@/lib/rpc'
import { deRelatorioRpc } from '@/apps/host/relatorios/_motor/definicoes/vendas-por-periodo'
import type { CaixaDoDia } from './fonte'
import { dataBr, diaLocal, diaValido, hora } from './formato'
import { CAIXAS_EXEMPLO, DIVERGENCIA_ANA, FORMA, resumoCego, resumosExemplo } from './memoria'
import { conferirComRelatorio, divergenciasAtivas, linhasConferencia, podeDesfazer, situacaoNaLista, somaDoVendido, textoDiferenca, totalConferido } from './regras'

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

  const cegoDaAna = (mudar: Record<string, number> = {}) =>
    resumoCego(resumoAna({ divergencias: [] }), { [FORMA.dinheiro]: 412, [FORMA.pix]: 318.4, [FORMA.debito]: 146.9, [FORMA.credito]: 85, [FORMA.prazo]: 50, [FORMA.creditoCliente]: 0, ...mudar })

  it('RT-01 · fechamento cego: esperado e diferença são os do banco (1020), sem conta na tela', () => {
    const r = cegoDaAna({ [FORMA.pix]: 318.1 })
    const pix = linhasConferencia(r).find((l) => l.chave === FORMA.pix)!
    expect(pix).toMatchObject({ sistema: 318.4, informado: 318.1, diferenca: -0.3, origem: 'cego' })
    expect(linhasConferencia(r).find((l) => l.chave === FORMA.dinheiro)).toMatchObject({ rotulo: 'Dinheiro (gaveta)', sistema: 412, informado: 412, diferenca: 0, origem: 'cego' })
  })

  it('RT-01 · a tela mostra a diferença que o banco mandou, mesmo que não seja informado − esperado (prova de que não refaz a conta)', () => {
    const base = cegoDaAna({ [FORMA.pix]: 318.1 })
    const r = { ...base, por_forma: base.por_forma.map((f) => (f.forma_id === FORMA.pix ? { ...f, esperado: 999, diferenca: -7.77 } : f)) }
    expect(linhasConferencia(r).find((l) => l.chave === FORMA.pix)).toMatchObject({ sistema: 999, informado: 318.1, diferenca: -7.77 })
  })

  it('RT-01 · dinheiro no fechamento cego compara com a gaveta (esperado), não com o total da forma', () => {
    const base = resumoAna({ divergencias: [], dinheiro_gaveta: 512 }) // fundo de troco e suprimento: gaveta 512 e vendas 412
    const r = resumoCego(base, { [FORMA.dinheiro]: 500 })
    expect(linhasConferencia(r).find((l) => l.chave === FORMA.dinheiro)).toMatchObject({ sistema: 512, informado: 500, diferenca: -12 })
  })

  it('RT-01 · retrato de antes da 1020 (informado sem esperado nem diferença): "—", nunca zero nem NaN', () => {
    const r = resumoCego(resumoAna({ divergencias: [] }), { [FORMA.dinheiro]: 402, [FORMA.pix]: 318.4 }, { retratoAntigo: true })
    const linhas = linhasConferencia(r)
    for (const chave of [FORMA.dinheiro, FORMA.pix]) {
      const l = linhas.find((x) => x.chave === chave)!
      expect(l.origem).toBe('cego')
      expect(l.sistema).toBeNull()
      expect(l.diferenca).toBeNull()
    }
    expect(linhas.find((l) => l.chave === FORMA.dinheiro)).toMatchObject({ rotulo: 'Dinheiro', informado: 402 })
    for (const l of linhas) for (const n of [l.sistema, l.informado, l.diferenca]) expect(Number.isNaN(n)).toBe(false)
  })

  it('RT-01 · valores do banco que não são número viram "—" (null), não NaN', () => {
    const base = cegoDaAna()
    const r = { ...base, por_forma: base.por_forma.map((f) => (f.forma_id === FORMA.pix ? ({ ...f, esperado: 'abc', diferenca: '' } as unknown as typeof f) : f)) }
    expect(linhasConferencia(r).find((l) => l.chave === FORMA.pix)).toMatchObject({ sistema: null, diferenca: null })
  })

  it('RT-01 · total do fechamento cego: esperado_total, informado_total e diferenca_total do banco', () => {
    const r = cegoDaAna({ [FORMA.pix]: 318.1, [FORMA.dinheiro]: 402 })
    // só as formas que contam no total recebido (sem PRAZO e Crédito do cliente): 412 + 318,40 + 146,90 + 85
    expect(totalConferido(r)).toEqual({ esperado: 962.3, informado: 952, diferenca: -10.3 })
  })

  it('RT-01 · total conferido some fora do fechamento cego e fica "—" no retrato antigo', () => {
    expect(totalConferido(resumoAna({ divergencias: [] }))).toBeNull() // fechado sem valores informados
    expect(totalConferido(resumosExemplo()['cx-arthur'])).toBeNull() // aberto
    const antigo = resumoCego(resumoAna({ divergencias: [] }), { [FORMA.dinheiro]: 402 }, { retratoAntigo: true })
    expect(totalConferido(antigo)).toEqual({ esperado: null, informado: null, diferenca: null })
    // null do banco (fora do cego) também não vira zero
    expect(totalConferido({ ...resumoAna(), informado_total: null, esperado_total: null, diferenca_total: null })).toBeNull()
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
