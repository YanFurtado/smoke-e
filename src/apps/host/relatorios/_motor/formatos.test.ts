import { describe, expect, test } from 'vitest'
import {
  centavos,
  dataNaLoja,
  descreverCnpj,
  formatarData,
  formatarDataHora,
  formatarDinheiro,
  formatarPercentual,
  lerDataBr,
  lerDataIso,
  somarDias,
} from './formatos'

describe('RL-01 · formatos', () => {
  test('RL-01 · dinheiro em centavos inteiros: "12.50", 0,1 + 0,2 e milhar', () => {
    expect(centavos('12.50')).toBe(1250)
    expect(centavos('12.5')).toBe(1250)
    expect(centavos('0.005')).toBe(1)
    expect((centavos(0.1) ?? 0) + (centavos(0.2) ?? 0)).toBe(30)
    expect(centavos('-3.20')).toBe(-320)
    expect(centavos('abc')).toBeNull()
    expect(formatarDinheiro(5837830)).toBe('58.378,30')
    expect(formatarDinheiro(-1876)).toBe('-18,76')
    expect(formatarDinheiro(5)).toBe('0,05')
  })

  test('RL-01 · percentual com uma casa: 0,214 = "21,4%"', () => {
    expect(formatarPercentual(0.2138)).toBe('21,4%')
    expect(formatarPercentual(1)).toBe('100,0%')
  })

  test('RL-01 · datas do servidor no fuso da loja (21:00 de Recife já é o dia seguinte em UTC)', () => {
    expect(dataNaLoja('2026-12-01T00:30:00Z')).toBe('2026-11-30')
    expect(formatarDataHora('2026-11-24T17:40:00Z')).toBe('24/11/2026 14:40')
    expect(formatarDataHora('2026-11-01T08:12:00-03:00', true)).toBe('01/11 08:12')
    expect(formatarData('2026-11-01')).toBe('01/11/2026')
  })

  test('RL-01 · data inexistente é recusada (31/02, 00/11)', () => {
    expect(lerDataIso('2026-02-31')).toBeNull()
    expect(lerDataIso('2028-02-29')).not.toBeNull()
    expect(lerDataBr('31/02/2026')).toBeNull()
    expect(lerDataBr('00/11/2026')).toBeNull()
    expect(lerDataBr('24/11/2026')).toBe('2026-11-24')
    expect(somarDias('2026-01-03', -6)).toBe('2025-12-28')
  })

  test('RL-01 · CNPJ ainda não informado aparece como "CNPJ a informar"', () => {
    expect(descreverCnpj(null)).toBe('CNPJ a informar')
    expect(descreverCnpj('12345678000190')).toBe('CNPJ 12.345.678/0001-90')
  })
})
