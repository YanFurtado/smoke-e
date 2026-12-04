import { describe, expect, it } from 'vitest'
import type { ContaAPagar } from './banco'
import { dataDoVencimento, erroDoValorNaConta, filtrarContas, gavetaDepois, nomeDaConta, textoParcial, valorSugerido } from './regras'

const conta = (mudar: Partial<ContaAPagar> = {}): ContaAPagar => ({
  id: 'cp-1',
  fornecedor: 'Distribuidora Sertão Tabacaria',
  descricao: 'Compra de seda',
  documento: 'NF-e 001.245',
  valor: 380,
  pagoValor: 0,
  falta: 380,
  vencimento: '2026-11-26',
  vencida: false,
  ...mudar,
})

describe('D20b · regras da sangria para fornecedor', () => {
  it('FI-04 · o valor sugerido é o que falta pagar, não o valor da conta', () => {
    expect(valorSugerido(conta())).toBe(380)
    expect(valorSugerido(conta({ valor: 1240, pagoValor: 740, falta: 500 }))).toBe(500)
  })

  it('FI-04 · aviso de valor acima do que falta, em centavos (380,00 passa, 380,01 não)', () => {
    expect(erroDoValorNaConta(380, conta())).toBeUndefined()
    expect(erroDoValorNaConta(380.01, conta())).toBe('O valor passa do que falta pagar da conta (R$\u00a0380,00)')
    expect(erroDoValorNaConta(0.1 + 0.2, conta({ falta: 0.3 }))).toBeUndefined()
    expect(erroDoValorNaConta(null, conta())).toBeUndefined()
    expect(erroDoValorNaConta(10, undefined)).toBeUndefined()
  })

  it('FI-04 · gaveta depois = gaveta − valor, em centavos', () => {
    expect(gavetaDepois(1559.5, 380)).toBe(1179.5)
    expect(gavetaDepois(0.3, 0.1)).toBe(0.2)
    expect(gavetaDepois(100, null)).toBeNull()
  })

  it('FI-04 · nome da conta: fornecedor; sem fornecedor, a descrição', () => {
    expect(nomeDaConta(conta())).toBe('Distribuidora Sertão Tabacaria')
    expect(nomeDaConta(conta({ fornecedor: null }))).toBe('Compra de seda')
  })

  it('FI-04 · conta paga em parte mostra o já pago e o que falta; a intacta não mostra nada', () => {
    expect(textoParcial(conta())).toBeNull()
    expect(textoParcial(conta({ valor: 1240, pagoValor: 740, falta: 500 }))).toBe('Já pago R$\u00a0740,00 · falta R$\u00a0500,00')
  })

  it('FI-04 · vencimento em dd/mm/aaaa', () => {
    expect(dataDoVencimento('2026-11-26')).toBe('26/11/2026')
    expect(dataDoVencimento('2026-12-02T00:00:00Z')).toBe('02/12/2026')
  })

  it('FI-04 · busca por fornecedor, descrição ou documento, sem acento e sem caixa', () => {
    const lista = [conta(), conta({ id: 'b', fornecedor: 'Comércio São João', documento: 'NF-e 88.412', descricao: 'Isqueiros' }), conta({ id: 'c', fornecedor: null, descricao: 'Aluguel do galpão', documento: null })]
    expect(filtrarContas(lista, 'sao joao').map((c) => c.id)).toEqual(['b'])
    expect(filtrarContas(lista, '88.412').map((c) => c.id)).toEqual(['b'])
    expect(filtrarContas(lista, 'ALUGUEL').map((c) => c.id)).toEqual(['c'])
    expect(filtrarContas(lista, '  ').map((c) => c.id)).toEqual(['cp-1', 'b', 'c'])
  })
})
