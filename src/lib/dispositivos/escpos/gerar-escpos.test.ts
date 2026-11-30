import { describe, expect, it } from 'vitest'
import { criarDocumento } from '../documento/documento'
import { codificarTexto } from './codificacao'
import * as c from './comandos'
import { emHex, gerarEscPos, gerarPulsoGaveta } from './gerar-escpos'

const hex = (b: Uint8Array | number[]) => emHex(b)

describe('DV-02 · comandos ESC/POS', () => {
  it('inicializar, negrito, alinhamento, tamanho e avanço', () => {
    expect(hex(c.inicializar())).toBe('1b 40')
    expect(hex(c.negrito(true))).toBe('1b 45 01')
    expect(hex(c.negrito(false))).toBe('1b 45 00')
    expect(hex(c.alinhar('esquerda'))).toBe('1b 61 00')
    expect(hex(c.alinhar('centro'))).toBe('1b 61 01')
    expect(hex(c.alinhar('direita'))).toBe('1b 61 02')
    expect(hex(c.tamanho(1, 1))).toBe('1d 21 00')
    expect(hex(c.tamanho(2, 2))).toBe('1d 21 11')
    expect(hex(c.avancarLinhas(3))).toBe('1b 64 03')
    expect(hex(c.tabelaCaracteres(2))).toBe('1b 74 02')
  })

  it('corte parcial e total (GS V função B)', () => {
    expect(hex(c.cortar(true))).toBe('1d 56 42 03')
    expect(hex(c.cortar(false, 0))).toBe('1d 56 41 00')
  })

  it('pulso da gaveta: ESC p m t1 t2 (pino 2 = 0, pino 5 = 1; unidades de 2 ms)', () => {
    expect(hex(c.pulsoGaveta())).toBe('1b 70 00 19 fa')
    expect(hex(c.pulsoGaveta(5, 100))).toBe('1b 70 01 32 fa')
    expect(hex(gerarPulsoGaveta())).toBe('1b 40 1b 70 00 19 fa')
  })

  it('QR Code: modelo 2, módulo, correção, dados e impressão', () => {
    expect(hex(c.qrModelo())).toBe('1d 28 6b 04 00 31 41 32 00')
    expect(hex(c.qrModulo(4))).toBe('1d 28 6b 03 00 31 43 04')
    expect(hex(c.qrCorrecao('M'))).toBe('1d 28 6b 03 00 31 45 31')
    expect(hex(c.qrCorrecao('H'))).toBe('1d 28 6b 03 00 31 45 33')
    expect(hex(c.qrGuardar(new TextEncoder().encode('abc')))).toBe('1d 28 6b 06 00 31 50 30 61 62 63')
    expect(hex(c.qrImprimir())).toBe('1d 28 6b 03 00 31 51 30')
  })

  it('QR Code com mais de 255 bytes usa pL e pH', () => {
    const dados = new Uint8Array(300).fill(0x41)
    const b = c.qrGuardar(dados)
    expect(b.slice(0, 8)).toEqual([0x1d, 0x28, 0x6b, 303 & 0xff, 303 >> 8, 0x31, 0x50, 0x30])
    expect(b.length).toBe(8 + 300)
  })
})

describe('DV-02 · tabela de caracteres', () => {
  it('PC850: acentos do português, × e · em um byte cada', () => {
    expect(hex(codificarTexto('Ação', 'cp850'))).toBe('41 87 c6 6f')
    expect(hex(codificarTexto('ÉÊÍÓÔÕÚÇÃÂÁÀ', 'cp850'))).toBe('90 d2 d6 e0 e2 e5 e9 80 c7 b6 b5 b7')
    expect(hex(codificarTexto('2 × 5 · nº', 'cp850'))).toBe('32 20 9e 20 35 20 fa 20 6e a7')
  })

  it('PC860: acentos do português', () => {
    expect(hex(codificarTexto('Ação Ã Õ õ', 'cp860'))).toBe('41 87 84 6f 20 8e 20 99 20 94')
  })

  it('o que falta na tabela vira a letra sem acento ou "?", sempre um byte', () => {
    expect(hex(codificarTexto('2 × 5', 'cp860'))).toBe('32 20 78 20 35') // × não existe no PC860
    expect(hex(codificarTexto('Ação', 'ascii'))).toBe('41 63 61 6f')
    expect(codificarTexto('€ ŝ 中', 'cp850').length).toBe(5)
    expect(hex(codificarTexto('中', 'cp850'))).toBe('3f')
  })
})

describe('DV-02 · gerarEscPos', () => {
  it('documento pequeno vira os bytes esperados, sem comando repetido', () => {
    const doc = criarDocumento({ colunas: 32 })
      .centro()
      .negrito()
      .linha('Ação')
      .negrito(false)
      .esquerda()
      .colunas('Total', '9,90')
      .cortar()
      .documento()
    const esperado = [
      '1b 40', // inicializar
      '1b 74 02', // PC850
      '1b 61 01 1b 45 01', // centro, negrito
      '41 87 c6 6f 0a', // "Ação" + LF
      '1b 61 00 1b 45 00', // esquerda, sem negrito
      hex(codificarTexto('Total' + ' '.repeat(23) + '9,90', 'cp850')) + ' 0a',
      '1d 56 42 03', // corte parcial (o documento já termina em corte: sem corte extra)
    ].join(' ')
    expect(hex(gerarEscPos(doc))).toBe(esperado)
  })

  it('corta no fim quando o documento não termina em corte', () => {
    const doc = criarDocumento({ colunas: 32 }).linha('x').documento()
    expect(hex(gerarEscPos(doc))).toBe('1b 40 1b 74 02 78 0a 1b 64 02 1d 56 42 03')
    expect(hex(gerarEscPos(doc, { cortarNoFim: false }))).toBe('1b 40 1b 74 02 78 0a')
    expect(hex(gerarEscPos(doc, { codificacao: 'ascii', avancoAntesDoCorte: 0 }))).toBe('1b 40 78 0a 1d 56 42 03')
  })

  it('tamanho 2 manda GS ! 0x11 e quebra em metade das colunas', () => {
    const doc = criarDocumento({ colunas: 32 }).tamanho(2).linha('1234567890123456789').documento()
    const b = hex(gerarEscPos(doc, { cortarNoFim: false }))
    expect(b).toContain('1d 21 11')
    // 16 colunas no dobro: a palavra de 19 caracteres é cortada em 16 + 3
    expect(b).toContain(hex(codificarTexto('1234567890123456', 'cp850')) + ' 0a')
    expect(b).toContain(hex(codificarTexto('789', 'cp850')) + ' 0a')
  })

  it('código de barras CODE128 numérico par vai no conjunto C', () => {
    const doc = criarDocumento({ colunas: 32 }).centro().codigoBarras('123456').documento()
    expect(hex(gerarEscPos(doc, { cortarNoFim: false }))).toBe(
      '1b 40 1b 74 02 1b 61 01 1d 48 02 1d 66 00 1d 68 40 1d 77 02 1d 6b 49 05 7b 43 0c 22 38 0a',
    )
  })

  it('código de barras CODE128 com texto vai no conjunto B e dobra o "{"', () => {
    const doc = criarDocumento({ colunas: 32 }).codigoBarras('T{1', { legenda: false, altura: 50 }).documento()
    expect(hex(gerarEscPos(doc, { cortarNoFim: false }))).toBe(
      '1b 40 1b 74 02 1d 48 00 1d 66 00 1d 68 32 1d 77 02 1d 6b 49 06 7b 42 54 7b 7b 31 0a',
    )
  })

  it('EAN-13 manda 12 dígitos e confere o verificador', () => {
    const doc = criarDocumento({ colunas: 32 }).codigoBarras('4006381333931', { formato: 'EAN13' }).documento()
    expect(hex(gerarEscPos(doc, { cortarNoFim: false }))).toContain('1d 6b 43 0c 34 30 30 36 33 38 31 33 33 33 39 33 0a')
    const errado = criarDocumento({ colunas: 32 }).codigoBarras('4006381333932', { formato: 'EAN13' }).documento()
    expect(() => gerarEscPos(errado)).toThrow(/verificador/)
  })

  it('QR Code no documento', () => {
    const doc = criarDocumento({ colunas: 32 }).centro().qrcode('abc', { modulo: 5, correcao: 'M' }).documento()
    expect(hex(gerarEscPos(doc, { cortarNoFim: false }))).toBe(
      [
        '1b 40 1b 74 02 1b 61 01',
        '1d 28 6b 04 00 31 41 32 00',
        '1d 28 6b 03 00 31 43 05',
        '1d 28 6b 03 00 31 45 31',
        '1d 28 6b 06 00 31 50 30 61 62 63',
        '1d 28 6b 03 00 31 51 30',
        '0a',
      ].join(' '),
    )
  })
})
