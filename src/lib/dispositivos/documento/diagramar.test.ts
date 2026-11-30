import { describe, expect, it } from 'vitest'
import { comoTexto, diagramar, montarColunas, normalizarTexto, quebrarTexto } from './diagramar'
import { criarDocumento, ErroDocumento, juntarDocumentos } from './documento'

describe('DV-02 · diagramação da bobina', () => {
  it('normaliza para um caractere por coluna', () => {
    expect(normalizarTexto('a\tb – c — d … “e” ‘f’ −1')).toBe('a b - c - d ... "e" \'f\' -1')
    expect(normalizarTexto('ok 😀')).toBe('ok ?')
    expect(normalizarTexto('Ação')).toBe('Ação') // NFD vira NFC
    expect(normalizarTexto('linha\u0007')).toBe('linha')
  })

  it('linha que cabe sai igual, com os espaços', () => {
    expect(quebrarTexto('    006264  2 x 5,00', 48)).toEqual(['    006264  2 x 5,00'])
  })

  it('quebra por palavra, mantém o recuo e corta palavra maior que a linha', () => {
    expect(quebrarTexto('Papelito Marrom com Piteira e Bandeja', 20)).toEqual(['Papelito Marrom com', 'Piteira e Bandeja'])
    expect(quebrarTexto('    Carvão de coco Zomo 1 kg extra', 20)).toEqual(['    Carvão de coco', '    Zomo 1 kg extra'])
    expect(quebrarTexto('abcdefghijklmnopqrstuvwxyz', 10)).toEqual(['abcdefghij', 'klmnopqrst', 'uvwxyz'])
    expect(quebrarTexto('', 10)).toEqual([''])
    expect(quebrarTexto('a\n\nb', 10)).toEqual(['a', '', 'b'])
  })

  it('colunas: esquerda e direita na largura exata', () => {
    expect(montarColunas('Subtotal', '100,00', 20)).toEqual(['Subtotal      100,00'])
    expect(montarColunas('Cliente Mariana Albuquerque Souza', '123.456.789-09', 30)).toEqual([
      'Cliente Mariana Albuquerque',
      'Souza           123.456.789-09',
    ])
    expect(montarColunas('abcdefghij abcdefghij', 'xxxxxxxxxx', 20)).toEqual(['abcdefghij', 'abcdefghij', '          xxxxxxxxxx'])
  })

  it('separador ocupa as colunas do papel e cada bloco guarda o estilo da hora', () => {
    const doc = criarDocumento({ colunas: 32 }).centro().negrito().linha('A').normal().separador('=').linha('B').documento()
    const pecas = diagramar(doc)
    expect(pecas[0]).toEqual({ tipo: 'linha', texto: 'A', negrito: true, alinhar: 'centro', tamanho: 1 })
    expect(pecas[1]).toEqual({ tipo: 'linha', texto: '='.repeat(32), negrito: false, alinhar: 'esquerda', tamanho: 1 })
    expect(pecas[2]).toMatchObject({ texto: 'B', negrito: false, alinhar: 'esquerda' })
  })

  it('comoTexto centraliza e alinha à direita', () => {
    const doc = criarDocumento({ colunas: 24 }).centro().linha('ABCD').direita().linha('fim').documento()
    expect(comoTexto(doc)).toBe('          ABCD\n' + '                     fim')
  })

  it('valida limites do montador', () => {
    expect(() => criarDocumento({ colunas: 10 })).toThrow(ErroDocumento)
    expect(() => criarDocumento().qrcode('')).toThrow(/sem dados/)
    expect(() => criarDocumento().qrcode('x', { modulo: 20 })).toThrow(/1 a 16/)
    expect(() => criarDocumento().codigoBarras('1', { largura: 9 })).toThrow(/2 a 6/)
    expect(() => criarDocumento().separador('--')).toThrow()
  })

  it('o documento é um objeto simples (vai inteiro para JSON) e junta vias', () => {
    const a = criarDocumento({ titulo: 'Via 1' }).linha('um').cortar().documento()
    const b = criarDocumento().linha('dois').cortar().documento()
    expect(JSON.parse(JSON.stringify(a))).toEqual(a)
    const j = juntarDocumentos([a, b])
    expect(j.titulo).toBe('Via 1')
    expect(j.blocos).toHaveLength(4)
    expect(() => juntarDocumentos([a, criarDocumento({ colunas: 42 }).documento()])).toThrow(/colunas/)
  })
})
