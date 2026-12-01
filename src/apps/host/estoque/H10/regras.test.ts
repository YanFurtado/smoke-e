import { describe, expect, test } from 'vitest'
import { TRANSFERENCIAS_EXEMPLO } from './exemplo'
import { codigoTr, combina, daRota, montarMotivo, periodoDaUrl, situacaoDe, somaDesfeitos, totais } from './regras'

const [t184, t183] = TRANSFERENCIAS_EXEMPLO

describe('H10 · regras', () => {
  test('ES-04 · numeração TR-000184 com seis dígitos', () => {
    expect(codigoTr(184)).toBe('TR-000184')
    expect(codigoTr(1234567)).toBe('TR-1234567')
  })

  test('ES-04 · unidades e valor contam só o transferido; o desfeito vai à parte, em centavos exatos', () => {
    const t = totais(t184)
    expect(t.unidades).toBe(24)
    expect(t.valor).toBe(98.4) // 12 × 2,60 + 12 × 5,60, sem 98.40000000000001
    expect(t.unidadesDesfeitas).toBe(6)
    expect(t.valorDesfeito).toBe(58.8) // 6 × 9,80
    expect(somaDesfeitos(TRANSFERENCIAS_EXEMPLO)).toEqual({ unidades: 6, valor: 58.8 })
  })

  test('ES-04 · situação: feita, desfeita em parte, desfeita', () => {
    expect(situacaoDe(t183)).toBe('feita')
    expect(situacaoDe(t184)).toBe('parcial')
    expect(situacaoDe({ itens: t184.itens.map((i) => ({ ...i, desfeito_em: '2026-11-30T11:00:00-03:00' })) })).toBe('desfeita')
  })

  test('ES-04 · filtro por rota usa o local de origem', () => {
    expect(daRota(t184, 'fundo-frente')).toBe(true)
    expect(daRota(t184, 'frente-fundo')).toBe(false)
    expect(daRota(t183, 'frente-fundo')).toBe(true)
    expect(daRota(t183, 'todas')).toBe(true)
  })

  test('ES-04 · busca por número, produto, código de barras, código e usuário', () => {
    expect(combina(t184, 'TR-000184')).toBe(true)
    expect(combina(t184, '184')).toBe(true)
    expect(combina(t184, 'tr-183')).toBe(false)
    expect(combina(t184, 'ocb')).toBe(true)
    expect(combina(t184, '7898920550025')).toBe(true)
    expect(combina(t184, '6265')).toBe(true)
    expect(combina(t183, 'carla')).toBe(true)
    expect(combina(t183, 'lucas')).toBe(false)
    expect(combina(t183, '  ')).toBe(true)
  })

  test('ES-04 · motivo: precisa escolher; Outro exige observação; observação vai junto', () => {
    expect(montarMotivo('', '').erro).toBe('Escolha o motivo')
    expect(montarMotivo('Outro', '  ').erro).toBe('Conte o motivo na observação')
    expect(montarMotivo('Outro', 'Mercadoria avariada').texto).toBe('Outro · Mercadoria avariada')
    expect(montarMotivo('Quantidade errada', '').texto).toBe('Quantidade errada')
    expect(montarMotivo('Quantidade errada', ' Contagem refeita ').texto).toBe('Quantidade errada · Contagem refeita')
  })

  test('ES-04 · período não aceita data futura nem início depois do fim', () => {
    const hoje = '2026-11-30'
    expect(periodoDaUrl(null, null, hoje)).toEqual({ de: hoje, ate: hoje })
    expect(periodoDaUrl('2026-11-20', '2026-12-05', hoje)).toEqual({ de: '2026-11-20', ate: hoje })
    expect(periodoDaUrl('2026-12-10', '2026-12-12', hoje)).toEqual({ de: hoje, ate: hoje })
    expect(periodoDaUrl('2026-11-25', '2026-11-20', hoje)).toEqual({ de: '2026-11-20', ate: '2026-11-20' })
    expect(periodoDaUrl('lixo', 'lixo', hoje)).toEqual({ de: hoje, ate: hoje })
  })
})
