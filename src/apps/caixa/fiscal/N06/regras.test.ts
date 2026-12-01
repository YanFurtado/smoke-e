import { describe, expect, test } from 'vitest'
import { PRAZO_PROVISORIO_MIN, erroJustificativa, formatarPrazo, normalizarJustificativa, prazoRestante } from './regras'

const EMISSAO = '2026-11-24T17:42:53-03:00'

describe('N06 · regras', () => {
  test('FS-08 · prazo provisório de 30 minutos, contado pela hora do servidor', () => {
    expect(PRAZO_PROVISORIO_MIN).toBe(30)
    expect(prazoRestante(EMISSAO, '2026-11-24T17:42:53-03:00')).toBe(30 * 60_000)
    expect(prazoRestante(EMISSAO, '2026-11-24T17:59:53-03:00')).toBe(13 * 60_000)
    expect(prazoRestante(EMISSAO, '2026-11-24T18:12:53-03:00')).toBe(0)
    expect(prazoRestante(EMISSAO, '2026-11-24T18:13:53-03:00')).toBe(-60_000)
  })

  test('FS-08 · prazo vindo da UF (outro valor) também vale', () => {
    expect(prazoRestante(EMISSAO, '2026-11-24T18:25:53-03:00', 60)).toBe(60_000 * 17)
  })

  test('FS-08 · prazo escrito como na prévia: "0 h 48 min", segundos no último minuto, "encerrado" no fim', () => {
    expect(formatarPrazo(48 * 60_000)).toBe('0 h 48 min')
    expect(formatarPrazo(90 * 60_000)).toBe('1 h 30 min')
    expect(formatarPrazo(45_000)).toBe('45 s')
    expect(formatarPrazo(0)).toBe('encerrado')
    expect(formatarPrazo(-1000)).toBe('encerrado')
  })

  test('FS-08 · justificativa com 15 a 255 caracteres (espaços sobrando não contam)', () => {
    expect(erroJustificativa('')).toBe('Pelo menos 15 caracteres')
    expect(erroJustificativa('desistiu')).toBe('Pelo menos 15 caracteres')
    expect(erroJustificativa('   erro   de    digitação  ')).toBeUndefined() // 17 depois de limpar
    expect(erroJustificativa('quatorze carac')).toBe('Pelo menos 15 caracteres') // 14
    expect(erroJustificativa('quinze caracter')).toBeUndefined() // 15
    expect(erroJustificativa('a'.repeat(255))).toBeUndefined()
    expect(erroJustificativa('a'.repeat(256))).toBe('No máximo 255 caracteres')
    expect(normalizarJustificativa('  Cliente \n desistiu  ')).toBe('Cliente desistiu')
  })
})
