// N01 · regras puras: título do cupom, CPF/CNPJ e o estado das vendas aguardando a SEFAZ.
import { describe, expect, test } from 'vitest'
import { documentoDaNota, documentoValido, mascararDocumento, situacaoDaPendencia, soDigitos, textoAguardando, tituloDoCupom } from './regras'

describe('N01 · título do cupom', () => {
  test('mostra a série e o próximo número como "próxima", sem prometer o número', () => {
    expect(tituloDoCupom({ serie: 1, numero: 4823 })).toBe('Cupom fiscal · próxima série 1 · nº 4.823')
    expect(tituloDoCupom({ serie: 2, numero: 7 })).toBe('Cupom fiscal · próxima série 2 · nº 7')
  })
  test('sem a leitura do terminal o cupom fica só com o título', () => {
    expect(tituloDoCupom(null)).toBe('Cupom fiscal')
  })
})

describe('N01 · CPF e CNPJ na nota', () => {
  test('CPF e CNPJ válidos, com ou sem pontuação', () => {
    expect(documentoValido('123.456.789-09')).toBe(true)
    expect(documentoValido('12345678909')).toBe(true)
    expect(documentoValido('11.222.333/0001-81')).toBe(true)
    expect(documentoValido('11222333000181')).toBe(true)
  })
  test('dígito errado, tamanho errado e sequência repetida são recusados', () => {
    expect(documentoValido('123.456.789-00')).toBe(false)
    expect(documentoValido('11.222.333/0001-82')).toBe(false)
    expect(documentoValido('1234567890')).toBe(false)
    expect(documentoValido('111.111.111-11')).toBe(false)
    expect(documentoValido('00000000000000')).toBe(false)
    expect(documentoValido('')).toBe(false)
  })
  test('a máscara acompanha a digitação do CPF e passa para CNPJ no 12º dígito', () => {
    expect(mascararDocumento('123')).toBe('123')
    expect(mascararDocumento('1234')).toBe('123.4')
    expect(mascararDocumento('1234567')).toBe('123.456.7')
    expect(mascararDocumento('1234567890')).toBe('123.456.789-0')
    expect(mascararDocumento('12345678909')).toBe('123.456.789-09')
    expect(mascararDocumento('123456789012')).toBe('12.345.678/9012')
    expect(mascararDocumento('11222333000181')).toBe('11.222.333/0001-81')
    expect(mascararDocumento('112223330001819999')).toBe('11.222.333/0001-81')
    expect(mascararDocumento('abc 123.456.789-09')).toBe('123.456.789-09')
    expect(soDigitos('123.456.789-09')).toBe('12345678909')
  })
  test('o documento da nota é o informado na venda; sem ele, o do cliente do F1', () => {
    expect(documentoDaNota('12345678909', '98765432100')).toEqual({ rotulo: 'CPF na nota', texto: '123.456.789-09' })
    expect(documentoDaNota(null, '123.456.789-09')).toEqual({ rotulo: 'CPF na nota', texto: '123.456.789-09' })
    expect(documentoDaNota('11222333000181', null)).toEqual({ rotulo: 'CNPJ na nota', texto: '11.222.333/0001-81' })
    expect(documentoDaNota(null, null)).toBeNull()
    expect(documentoDaNota('', undefined)).toBeNull()
  })
})

describe('N01 · o que o terminal sabe da NFC-e que aguarda a SEFAZ', () => {
  test('pendente sem chave: nunca chegou à SEFAZ', () => {
    expect(situacaoDaPendencia({ situacao: 'pendente', chave: null, cstat: null, xmotivo: null })).toEqual({ tom: 'aviso', texto: 'Ainda não enviada à SEFAZ', detalhe: null })
  })
  test('pendente com chave: a resposta não veio, consultar antes de emitir de novo (P15)', () => {
    expect(situacaoDaPendencia({ situacao: 'pendente', chave: '2626', cstat: null, xmotivo: 'serviço fiscal sem resposta' })).toEqual({
      tom: 'aviso',
      texto: 'Enviada, sem resposta da SEFAZ',
      detalhe: 'Consulte na SEFAZ antes de emitir de novo',
    })
  })
  test('rejeitada e denegada mostram o código e o motivo da SEFAZ, sem o prefixo "Rejeição:"', () => {
    expect(situacaoDaPendencia({ situacao: 'rejeitada', chave: '2626', cstat: '778', xmotivo: 'Rejeição: Informado NCM inexistente [nItem:005]' })).toEqual({
      tom: 'erro',
      texto: 'Rejeitada pela SEFAZ · 778',
      detalhe: 'Informado NCM inexistente [nItem:005]',
    })
    expect(situacaoDaPendencia({ situacao: 'denegada', chave: '2626', cstat: '301', xmotivo: 'Uso Denegado' })).toEqual({ tom: 'erro', texto: 'Denegada pela SEFAZ · 301', detalhe: 'Uso Denegado' })
  })
  test('situação que o terminal não conhece não afirma nada além de "aguardando"', () => {
    expect(situacaoDaPendencia({ situacao: 'qualquer', chave: null, cstat: null, xmotivo: null }).texto).toBe('Aguardando autorização')
  })
  test('contagem no singular e no plural', () => {
    expect(textoAguardando(1)).toBe('1 venda aguardando a SEFAZ')
    expect(textoAguardando(3)).toBe('3 vendas aguardando a SEFAZ')
  })
})
