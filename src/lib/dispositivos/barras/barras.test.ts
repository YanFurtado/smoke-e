import { describe, expect, it } from 'vitest'
import { codificarCode128, conjuntoCode128, digitoEan13, modulosCode128, modulosEan13, PADROES_CODE128, validarEan13 } from './barras'

describe('DV-02 · CODE128', () => {
  it('tabela: 107 padrões únicos; cada símbolo soma 11 módulos (parada 13) e as barras somam número par', () => {
    expect(PADROES_CODE128).toHaveLength(107)
    expect(new Set(PADROES_CODE128).size).toBe(107)
    PADROES_CODE128.forEach((p, i) => {
      const larguras = [...p].map(Number)
      const soma = larguras.reduce((a, b) => a + b, 0)
      expect(soma, `símbolo ${i}`).toBe(i === 106 ? 13 : 11)
      const barras = larguras.filter((_, j) => j % 2 === 0).reduce((a, b) => a + b, 0)
      expect(barras % 2, `paridade das barras do símbolo ${i}`).toBe(0)
    })
  })

  it('escolhe o conjunto C para número de tamanho par com 4 ou mais dígitos', () => {
    expect(conjuntoCode128('123456')).toBe('C')
    expect(conjuntoCode128('12345')).toBe('B')
    expect(conjuntoCode128('12')).toBe('B')
    expect(conjuntoCode128('T000482')).toBe('B')
  })

  it('verificador: início + soma posição × valor, módulo 103', () => {
    // "AB" no conjunto B: A = 33, B = 34 → (104 + 33·1 + 34·2) % 103 = 205 % 103 = 102
    expect(codificarCode128('AB').valores).toEqual([104, 33, 34, 102, 106])
    // "1234" no conjunto C: 12, 34 → (105 + 12 + 68) % 103 = 82
    expect(codificarCode128('1234').valores).toEqual([105, 12, 34, 82, 106])
  })

  it('módulos: início B começa com barra 2, espaço 1, barra 1…', () => {
    const m = modulosCode128('AB')
    expect(m.slice(0, 6)).toEqual([2, 1, 1, 2, 1, 4])
    expect(m.reduce((a, b) => a + b, 0)).toBe(11 * 4 + 13)
  })

  it('recusa caractere fora do conjunto', () => {
    expect(() => codificarCode128('ação')).toThrow(/fora do CODE128/)
    expect(() => codificarCode128('')).toThrow()
  })
})

describe('DV-02 · EAN-13', () => {
  it('dígito verificador', () => {
    expect(digitoEan13('400638133393')).toBe(1)
    expect(digitoEan13('789123456789')).toBe(5)
    expect(validarEan13('400638133393')).toBe('4006381333931')
    expect(() => validarEan13('4006381333930')).toThrow(/esperado 1/)
    expect(() => validarEan13('123')).toThrow()
  })

  it('95 módulos com guardas nas pontas e no meio', () => {
    const bits = modulosEan13('4006381333931')
    expect(bits).toHaveLength(95)
    expect(bits.slice(0, 3)).toBe('101')
    expect(bits.slice(45, 50)).toBe('01010')
    expect(bits.slice(92)).toBe('101')
    // primeiro dígito 4 → paridade LGLLGG; segundo dígito 0 em L = 0001101
    expect(bits.slice(3, 10)).toBe('0001101')
    // terceiro dígito 0 em G = 0100111
    expect(bits.slice(10, 17)).toBe('0100111')
  })
})
