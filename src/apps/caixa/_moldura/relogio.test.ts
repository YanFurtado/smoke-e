import { formatarData, formatarHora, horaDoServidor, lerTimestamp, msAteProximoSegundo, sincroniaDe } from './relogio'

describe('VE-01 · hora do servidor', () => {
  it('desconta metade da ida e volta e anda pelo relógio monotônico', () => {
    const servidor = Date.parse('2026-11-24T20:42:08.000Z')
    const s = sincroniaDe(1000, 1200, servidor) // 200 ms de ida e volta
    expect(s.servidorMs).toBe(servidor + 100)
    expect(horaDoServidor(s, 1200)).toBe(servidor + 100)
    expect(horaDoServidor(s, 4200)).toBe(servidor + 3100)
  })

  it('não usa o relógio do computador: mudar Date.now não mexe na hora calculada', () => {
    const servidor = Date.parse('2026-11-24T20:42:08.000Z')
    const s = sincroniaDe(0, 0, servidor)
    const antes = horaDoServidor(s, 5000)
    vi.useFakeTimers({ now: new Date('2030-01-01T00:00:00Z') })
    try {
      expect(horaDoServidor(s, 5000)).toBe(antes)
    } finally {
      vi.useRealTimers()
    }
  })

  it('lê o timestamptz do PostgREST com microssegundos e fuso', () => {
    expect(lerTimestamp('2026-11-30T15:56:59.610785-03:00')).toBe(Date.parse('2026-11-30T18:56:59.610Z'))
    expect(lerTimestamp('2026-11-30 15:56:59-03')).toBe(Date.parse('2026-11-30T18:56:59.000Z'))
    expect(() => lerTimestamp('ontem')).toThrow()
  })

  it('agenda o próximo tique na virada do segundo', () => {
    expect(msAteProximoSegundo(10_250)).toBe(750)
    expect(msAteProximoSegundo(10_000)).toBe(1000)
    expect(msAteProximoSegundo(10_999)).toBe(1)
  })

  it('formata hora com segundos e data no fuso da loja (America/Recife), não no do computador', () => {
    const ms = Date.parse('2026-11-24T20:42:08.000Z') // 17:42:08 em Recife
    expect(formatarHora(ms)).toBe('17:42:08')
    expect(formatarHora(Date.parse('2026-11-25T02:59:59Z'))).toBe('23:59:59')
    expect(formatarData(ms)).toBe('terça, 24 de novembro de 2026')
    expect(formatarData(Date.parse('2026-11-30T15:00:00Z'))).toBe('segunda, 30 de novembro de 2026')
    expect(formatarData(Date.parse('2026-11-28T15:00:00Z'))).toBe('sábado, 28 de novembro de 2026')
    // 01:30 UTC do dia 30 ainda é dia 29 (domingo) em Recife
    expect(formatarData(Date.parse('2026-11-30T01:30:00Z'))).toBe('domingo, 29 de novembro de 2026')
  })
})
