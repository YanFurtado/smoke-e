import { describe, expect, test } from 'vitest'
import { calcularTotais, parcelasMaximas } from '../_comum/totais'
import { dataISO, idade, mascararData, mascararWhatsApp, MENSAGENS, validarCliente } from './validacao'

const hoje = new Date(2026, 11, 1, 10, 0) // 01/12/2026

describe('E09 · regras dos dados do cliente', () => {
  test('E09 · máscara do WhatsApp: celular com 11 dígitos e fixo com 10', () => {
    expect(mascararWhatsApp('87988412207')).toBe('(87) 98841-2207')
    expect(mascararWhatsApp('8738611234')).toBe('(87) 3861-1234')
    expect(mascararWhatsApp('(87) 9 8841-2207 ramal')).toBe('(87) 98841-2207')
    expect(mascararWhatsApp('8')).toBe('(8')
    expect(mascararWhatsApp('')).toBe('')
  })

  test('E09 · máscara da data dd/mm/aaaa', () => {
    expect(mascararData('27111994')).toBe('27/11/1994')
    expect(mascararData('2711')).toBe('27/11')
    expect(mascararData('27/11/19945')).toBe('27/11/1994')
  })

  test('E09 · data que não existe é recusada (31/02, 29/02 fora de ano bissexto)', () => {
    expect(dataISO('27/11/1994')).toBe('1994-11-27')
    expect(dataISO('31/02/2000')).toBeNull()
    expect(dataISO('29/02/2001')).toBeNull()
    expect(dataISO('29/02/2004')).toBe('2004-02-29')
    expect(dataISO('1/2/2000')).toBeNull()
  })

  test('E09 · 18 anos completos no dia do aniversário, 17 na véspera', () => {
    expect(idade('01/12/2008', hoje)).toBe(18)
    expect(idade('02/12/2008', hoje)).toBe(17)
    expect(idade('01/12/2030', hoje)).toBeNull()
  })

  test('E09 · nome sem sobrenome, WhatsApp sem DDD e menor de idade são recusados', () => {
    const e = validarCliente({ nome: 'Mariana', whatsapp: '98841-2207', nascimento: '02/12/2008' }, hoje)
    expect(e).toEqual({ nome: MENSAGENS.nome, whatsapp: MENSAGENS.whatsapp, nascimento: MENSAGENS.menor })
  })

  test('E09 · data fora do formato pede dd/mm/aaaa', () => {
    expect(validarCliente({ nome: 'Ana Souza', whatsapp: '(87) 98841-2207', nascimento: '27/11' }, hoje).nascimento).toBe(MENSAGENS.nascimentoFormato)
  })

  test('E09 · dados certos passam sem erro', () => {
    expect(validarCliente({ nome: '  Mariana   Albuquerque ', whatsapp: '(87) 98841-2207', nascimento: '27/11/1994' }, hoje)).toEqual({})
  })
})

describe('E09 · contas do resumo (iguais às de loja_criar_pedido)', () => {
  const regras = { promo3por2: true, descontoPixPct: 5 }

  test('E09 · prévia: subtotal R$ 96,00, 3 por 2 R$ 5,00, Pix R$ 4,55, total no Pix R$ 86,45', () => {
    const t = calcularTotais(
      [
        { produtoId: 'zomo', preco: 5, quantidade: 2, promocao3por2: true },
        { produtoId: 'papelito', preco: 7, quantidade: 1, promocao3por2: true },
        { produtoId: 'lion', preco: 9, quantidade: 1, promocao3por2: true },
        { produtoId: 'macarico', preco: 45, quantidade: 1 },
        { produtoId: 'piteira', preco: 25, quantidade: 1 },
      ],
      regras,
      { pix: true },
    )
    expect(t).toMatchObject({ subtotal: 96, promocao: 5, descontoPix: 4.55, total: 86.45, totalPix: 86.45, quantidade: 6 })
  })

  test('E09 · 3 por 2 desligado na loja não desconta', () => {
    const t = calcularTotais([{ produtoId: 'a', preco: 5, quantidade: 3, promocao3por2: true }], { promo3por2: false, descontoPixPct: 5 })
    expect(t.promocao).toBe(0)
  })

  test('E09 · 6 sedas de R$ 5 a R$ 10: saem de graça as duas mais baratas', () => {
    const t = calcularTotais(
      [
        { produtoId: 'a', preco: 5, quantidade: 2, promocao3por2: true },
        { produtoId: 'b', preco: 10, quantidade: 4, promocao3por2: true },
      ],
      regras,
    )
    expect(t.promocao).toBe(10)
    expect(t.descontoPix).toBe(0)
    expect(t.totalPix).toBe(38) // (50 - 10) - 5%
  })

  test('E09 · taxa de entrega soma no fim e não tem desconto do Pix', () => {
    const t = calcularTotais([{ produtoId: 'a', preco: 100, quantidade: 1 }], regras, { pix: true, taxaEntrega: 7 })
    expect(t.descontoPix).toBe(5)
    expect(t.total).toBe(102)
  })

  test('E09 · cartão: 1x abaixo de R$ 60, 2x com R$ 60, 3x a partir de R$ 90', () => {
    expect(parcelasMaximas(59.9)).toBe(1)
    expect(parcelasMaximas(60)).toBe(2)
    expect(parcelasMaximas(90)).toBe(3)
    expect(parcelasMaximas(500)).toBe(3)
  })
})
