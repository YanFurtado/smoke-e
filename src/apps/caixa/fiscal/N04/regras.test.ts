import { describe, expect, test } from 'vitest'
import { NOTAS } from './exemplo'
import { acoes, chaveCurta, chaveEmBlocos, contagens, cpfMascarado, filtrar, horaLocal, situacaoDaNota } from './regras'

describe('N04 · regras', () => {
  test('FS-08 · contagens por situação (rejeitadas juntam pendente e denegada)', () => {
    expect(contagens(NOTAS)).toEqual({ todas: 8, autorizada: 5, cancelada: 1, contingencia: 1, rejeitada: 1 })
    expect(contagens([...NOTAS, { ...NOTAS[0], id: 'p', situacao: 'pendente' }]).rejeitada).toBe(2)
  })

  test('FS-08 · busca por número (com ou sem ponto), trecho da chave ou cliente sem acento', () => {
    expect(filtrar(NOTAS, 'todas', '4.823').map((n) => n.numero)).toEqual([4823])
    expect(filtrar(NOTAS, 'todas', '9558 2330').map((n) => n.numero)).toEqual([1207])
    expect(filtrar(NOTAS, 'todas', 'joao').map((n) => n.numero)).toEqual([4820])
    expect(filtrar(NOTAS, 'autorizada', 'mariana')).toHaveLength(1)
    expect(filtrar(NOTAS, 'cancelada', 'mariana')).toHaveLength(0)
  })

  test('FS-08 · chave curta e em blocos; CPF e CNPJ mascarados', () => {
    expect(chaveCurta(NOTAS[0].chave)).toBe('… 8193 3372')
    expect(chaveEmBlocos(NOTAS[0].chave!)).toMatch(/^2626 1100 0000 0000 0000 6500 1000 0048 2313 8193 3372$/)
    expect(cpfMascarado('12345678909')).toBe('123.456.789-09')
    expect(cpfMascarado('11222333000181')).toBe('11.222.333/0001-81')
  })

  test('FS-08 · hora no fuso da loja', () => {
    expect(horaLocal('2026-11-24T20:42:00Z')).toBe('17:42')
  })

  test('FS-08 · ações: DANFE e XML só quando guardados; cancelar só em NFC-e autorizada', () => {
    expect(acoes(NOTAS[0])).toEqual({ danfe: true, xml: true, consultar: true, cancelar: true, transmitir: false })
    expect(acoes(NOTAS[6])).toMatchObject({ danfe: false, xml: false, cancelar: false }) // rejeitada
    // a N03 monta o DANFE a partir do XML: com XML guardado já dá para reimprimir, mesmo sem o PDF do serviço
    expect(acoes({ ...NOTAS[0], temDanfe: false }).danfe).toBe(true)
    expect(acoes(NOTAS[5]).cancelar).toBe(false) // já cancelada
    expect(acoes(NOTAS[3]).cancelar).toBe(false) // em contingência: ainda sem protocolo
  })

  test('N05 · só a nota em contingência (com chave) pode ser transmitida agora', () => {
    expect(acoes(NOTAS[3]).transmitir).toBe(true)
    expect(acoes({ ...NOTAS[3], chave: null }).transmitir).toBe(false)
    expect(NOTAS.filter((n) => acoes(n).transmitir).map((n) => n.situacao)).toEqual(['contingencia'])
  })

  test('N05 · situação em contingência traz o prazo de 24 h na hora do servidor; perto do fim ou vencida fica vermelha', () => {
    const c = NOTAS[3]
    const inicio = Date.parse(c.dhCont!)
    const h = 60 * 60 * 1000
    expect(situacaoDaNota(c, inicio + 60_000)).toMatchObject({ tom: 'aviso', texto: 'Em contingência', prazo: '23 h 59 min', nivel: 'folga' })
    expect(situacaoDaNota(c, inicio + 20 * h)).toMatchObject({ tom: 'aviso', nivel: 'atencao' })
    expect(situacaoDaNota(c, inicio + 23.5 * h)).toMatchObject({ tom: 'erro', texto: 'Em contingência', prazo: '30 min', nivel: 'urgente' })
    expect(situacaoDaNota(c, inicio + 25 * h)).toMatchObject({ tom: 'erro', texto: 'Em contingência', prazo: 'Vencido há 1 h 00 min', nivel: 'vencido' })
    // sem a hora do servidor não inventa prazo (nunca usa o relógio do computador)
    expect(situacaoDaNota(c, null)).toEqual({ tom: 'aviso', texto: 'Em contingência', prazo: null, nivel: null })
    expect(situacaoDaNota(NOTAS[0], inicio)).toEqual({ tom: 'positivo', texto: 'Autorizada', prazo: null, nivel: null })
  })
})
