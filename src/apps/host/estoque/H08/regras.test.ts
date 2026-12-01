import { describe, expect, test } from 'vitest'
import {
  digitoVerificador,
  lerNumero,
  lucroMarkup,
  montarDados,
  padroesDaCategoria,
  problemaGtin,
  recalcular,
  validar,
  variacao,
  type Formulario,
} from './regras'
import { formularioVazio } from './Tela'

const base = (o: Partial<Formulario> = {}): Formulario => ({
  ...formularioVazio('frente'),
  descricao: 'Isqueiro Clipper Largo Estampado',
  custo: '7,70',
  margem: '45,0',
  venda: '14,00',
  ...o,
})

describe('H08 · regras', () => {
  test('ES-02 · dinheiro aceita vírgula ou ponto: "23,50" e "23.50" valem 23,5', () => {
    expect(lerNumero('23,50')).toBe(23.5)
    expect(lerNumero('23.50')).toBe(23.5)
    expect(lerNumero('1.234,50')).toBe(1234.5)
    expect(lerNumero('R$ 7,70')).toBe(7.7)
    expect(lerNumero('')).toBeNull()
    expect(lerNumero('abc')).toBeNull()
    expect(lerNumero('1.2.3')).toBeNull()
  })

  test('ES-02 · custo 7,70 com margem 45% dá venda 14,00', () => {
    const r = recalcular({ custo: '7,70', margem: '', venda: '' }, 'margem', '45')
    expect(r.venda).toBe('14,00')
  })

  test('ES-02 · venda 14,00 sobre custo 7,70 dá margem 45,0%', () => {
    const r = recalcular({ custo: '7,70', margem: '', venda: '' }, 'venda', '14,00')
    expect(r.margem).toBe('45,0')
  })

  test('ES-02 · custo novo mantém a margem e recalcula a venda', () => {
    const r = recalcular({ custo: '7,70', margem: '45,0', venda: '14,00' }, 'custo', '8,25', 0.45 * 100)
    expect(r.venda).toBe('15,00')
    expect(r.margem).toBe('45,0')
  })

  test('ES-02 · lucro R$ 6,30 e markup 81,8% (custo 7,70, venda 14,00)', () => {
    const { lucro, markup } = lucroMarkup(7.7, 14)
    expect(lucro).toBe(6.3)
    expect(markup!.toFixed(1)).toBe('81.8')
  })

  test('ES-02 · dígito verificador do EAN-13 7891234100017 não confere; 7891234100016 confere', () => {
    expect(digitoVerificador('789123410001')).toBe(6)
    expect(problemaGtin('7891234100017')).toBe('digito')
    expect(problemaGtin('7891234100016')).toBeNull()
  })

  test('ES-02 · código de barras com 8, 12, 13 ou 14 dígitos', () => {
    expect(problemaGtin('96385074')).toBeNull() // EAN-8
    expect(problemaGtin('036000291452')).toBeNull() // UPC-A
    expect(problemaGtin('17891234100013')).toBeNull() // GTIN-14
    expect(problemaGtin('12345')).toBe('tamanho')
    expect(problemaGtin('12345678901')).toBe('tamanho')
    expect(problemaGtin('')).toBeNull()
  })

  test('ES-02 · venda abaixo do custo, atacado acima da venda e margem de 100% ficam vermelhos', () => {
    expect(validar(base({ venda: '7,00' }), false).venda).toBe('O preço não pode ficar abaixo do custo')
    expect(validar(base({ atacado: '15,00' }), false).atacado).toBe('O atacado não pode passar do preço de venda')
    expect(validar(base({ margem: '100' }), false).margem).toBe('A margem precisa ficar abaixo de 100%')
    expect(validar(base({ custo: '0' }), false).custo).toBe('O custo precisa ser maior que zero')
    expect(validar(base({ descricao: '  ' }), false).descricao).toBe('Informe a descrição')
  })

  test('ES-02 · desconto máximo de 0 a 100%', () => {
    expect(validar(base({ desconto_max: '101' }), false).desconto_max).toBeDefined()
    expect(validar(base({ desconto_max: '100' }), false).desconto_max).toBeUndefined()
    expect(validar(base({ desconto_max: '0' }), false).desconto_max).toBeUndefined()
  })

  test('ES-02 · NCM com 8 dígitos se preenchido; vazio pode', () => {
    expect(validar(base({ ncm: '9613.20' }), false).ncm).toBe('NCM com 8 dígitos')
    expect(validar(base({ ncm: '9613.20.00' }), false).ncm).toBeUndefined()
    expect(validar(base({ ncm: '' }), false).ncm).toBeUndefined()
  })

  test('ES-02 · estoque inicial inteiro; mínimos não negativos', () => {
    expect(validar(base({ estoque_inicial: '2,5' }), true).estoque_inicial).toBe('Estoque inicial em número inteiro')
    expect(validar(base({ estoque_inicial: '12' }), true).estoque_inicial).toBeUndefined()
    expect(validar(base({ minimo_frente: '-1' }), false).minimo_frente).toBeDefined()
  })

  test('ES-02 · estoque inicial só vai ao banco no cadastro novo, com o local escolhido', () => {
    const novo = montarDados(base({ estoque_inicial: '12', local_inicial: 'fundo' }), { novo: true, marca_id: null, foto_path: null })
    expect(novo.estoque_inicial).toBe(12)
    expect(novo.local_inicial).toBe('fundo')
    const edicao = montarDados(base({ estoque_inicial: '12' }), { novo: false, marca_id: null, foto_path: null })
    expect(edicao).not.toHaveProperty('estoque_inicial')
    expect(edicao).not.toHaveProperty('local_inicial')
  })

  test('ES-02 · p_dados grava NCM e CEST só com dígitos e dinheiro como número', () => {
    const d = montarDados(base({ ncm: '2402.20.00', cest: '04.001.00', atacado: '12,50' }), { novo: false, marca_id: 'm1', foto_path: 'x.jpg' })
    expect(d).toMatchObject({ ncm: '24022000', cest: '0400100', custo: 7.7, preco_venda: 14, preco_atacado: 12.5, marca_id: 'm1', foto_path: 'x.jpg' })
  })

  test('ES-02 · P5 vem da categoria: Cigarros preenche NCM, CEST, CFOP 5405 e CSOSN 500', () => {
    const cigarros = { id: 'c1', nome: 'Cigarros', ncm_sugerido: '24022000', cest_sugerido: '0400100', cfop_padrao: '5405', csosn_padrao: '500' }
    const { campos, preenchidos } = padroesDaCategoria(cigarros, { ncm: '', cest: '', cfop: '5102', csosn: '102' })
    expect(campos).toEqual({ ncm: '2402.20.00', cest: '04.001.00', cfop: '5405', csosn: '500' })
    expect(preenchidos).toEqual(['ncm', 'cest', 'cfop', 'csosn'])
  })

  test('ES-02 · categoria sem padrão não apaga o que já está no produto', () => {
    const semPadrao = { id: 'c2', nome: 'Diversos', ncm_sugerido: null, cest_sugerido: null, cfop_padrao: '5102', csosn_padrao: null }
    const { campos, preenchidos } = padroesDaCategoria(semPadrao, { ncm: '9613.20.00', cest: '', cfop: '', csosn: '102' })
    expect(campos).toEqual({ ncm: '9613.20.00', cest: '', cfop: '5102', csosn: '102' })
    expect(preenchidos).toEqual(['cfop'])
  })

  test('ES-02 · variação do custo: 7,20 → 7,70 subiu 6,9%', () => {
    const v = variacao(7.2, 7.7)!
    expect(v.sentido).toBe('subiu')
    expect(v.pct.toFixed(1)).toBe('6.9')
    expect(variacao(null, 7)).toBeNull()
  })
})
