import { numero, numeroItem, reais } from './formato'

const sp = (s: string) => s.replace(/ /g, ' ')

describe('formato', () => {
  it('reais no formato R$ 1.234,50', () => {
    expect(sp(reais(1234.5))).toBe('R$ 1.234,50')
    expect(sp(reais(100))).toBe('R$ 100,00')
    expect(sp(reais(0.1 + 0.2))).toBe('R$ 0,30')
    expect(sp(reais(-5))).toBe('-R$ 5,00')
    expect(reais(15, { simbolo: false })).toBe('15,00')
    expect(sp(reais(2, { sinal: true }))).toBe('+R$ 2,00')
    expect(sp(reais(1234567.891))).toBe('R$ 1.234.567,89')
  })

  it('número e item do cupom', () => {
    expect(numero(1284)).toBe('1.284')
    expect(numero(2.5, 1)).toBe('2,5')
    expect(numeroItem(5)).toBe('005')
  })
})
