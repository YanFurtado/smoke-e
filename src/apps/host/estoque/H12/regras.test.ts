import { describe, expect, test } from 'vitest'
import { NOTA_EXEMPLO } from './exemplo'
import {
  diasEntre, erroVencimento, formatarCnpj, formatarNumeroNota, isoDeBr, ligacaoDoItem, mascaraData, montarItens, motivoDeNaoEntrar, nomeSugerido,
  pendencias, produtoDoItem, somarDias, statusDoItem, unidadeDoCadastro, vencimentoPadrao, type Escolha,
} from './regras'

const item = (n: number) => NOTA_EXEMPLO.itens.find((i) => i.n_item === n)!
const nota = (extra: Partial<typeof NOTA_EXEMPLO> = {}) => ({ ...NOTA_EXEMPLO, ...extra })
const resolvidas: Record<number, Escolha> = { 6: { tipo: 'produto', produto_id: 'prod-9', nome: 'Seda Slim Preta' }, 7: { tipo: 'fora' } }

describe('H12 · regras', () => {
  test('ES-06 · cada item: ligado, sem ligação (escolher) ou fracionado (bloqueia)', () => {
    expect(statusDoItem(item(1), undefined)).toBe('ligado')
    expect(statusDoItem(item(6), undefined)).toBe('escolher')
    expect(statusDoItem(item(7), undefined)).toBe('bloqueia')
  })

  test('ES-06 · ligação: código de barras quando a nota traz o GTIN, senão o código do fornecedor', () => {
    expect(ligacaoDoItem(item(1))).toBe('Código de barras')
    expect(ligacaoDoItem(item(3))).toBe('Código do fornecedor')
  })

  test('ES-06 · item sem ligação: escolher produto, cadastrar novo ou não dar entrada', () => {
    expect(statusDoItem(item(6), { tipo: 'produto', produto_id: 'p', nome: 'X' })).toBe('escolhido')
    expect(statusDoItem(item(6), { tipo: 'novo', produto_id: 'p', nome: 'X' })).toBe('novo')
    expect(statusDoItem(item(6), { tipo: 'fora' })).toBe('fora')
    expect(produtoDoItem(item(6), { tipo: 'novo', produto_id: 'p9', nome: 'Novo' })).toEqual({ id: 'p9', nome: 'Novo' })
    expect(produtoDoItem(item(6), { tipo: 'fora' })).toBeNull()
    expect(produtoDoItem(item(1), undefined)).toEqual({ id: 'prod-6264', nome: 'Seda Zomo King Size Brown' })
  })

  test('ES-06 · quantidade fracionada bloqueia até o item sair; não dá para ligar item fracionado', () => {
    expect(statusDoItem(item(7), { tipo: 'produto', produto_id: 'p', nome: 'X' })).toBe('bloqueia')
    expect(statusDoItem(item(7), { tipo: 'fora' })).toBe('fora')
    expect(motivoDeNaoEntrar(nota(), { 6: resolvidas[6] }, '2026-12-18')).toBe('Quantidade fracionada no item 07: deixe de fora')
  })

  test('ES-06 · só libera Dar entrada com todos os itens decididos', () => {
    expect(motivoDeNaoEntrar(nota(), {}, '2026-12-18')).toMatch(/^Quantidade fracionada no item 07/)
    expect(motivoDeNaoEntrar(nota(), { 7: { tipo: 'fora' } }, '2026-12-18')).toBe('Decida o item 06: escolher, cadastrar ou não dar entrada')
    expect(motivoDeNaoEntrar(nota(), resolvidas, '2026-12-18')).toBeNull()
    expect(pendencias(NOTA_EXEMPLO.itens, resolvidas)).toMatchObject({ entram: 6, fora: 1 })
  })

  test('ES-06 · nota repetida e nota sem item que entre não liberam o botão', () => {
    expect(motivoDeNaoEntrar(nota({ ja_importada: true }), resolvidas, '2026-12-18')).toBe('Esta nota já foi importada')
    const todosFora = Object.fromEntries(NOTA_EXEMPLO.itens.map((i) => [i.n_item, { tipo: 'fora' } as Escolha]))
    expect(motivoDeNaoEntrar(nota(), todosFora, '2026-12-18')).toBe('Nenhum item vai dar entrada')
  })

  test('ES-06 · p_itens: ligados vão com o produto, escolhidos e novos com o escolhido, de fora com produto nulo', () => {
    expect(montarItens(NOTA_EXEMPLO.itens, resolvidas)).toEqual([
      { n_item: 1, produto_id: 'prod-6264' },
      { n_item: 2, produto_id: 'prod-6265' },
      { n_item: 3, produto_id: 'prod-5510' },
      { n_item: 4, produto_id: 'prod-5514' },
      { n_item: 5, produto_id: 'prod-7001' },
      { n_item: 6, produto_id: 'prod-9' },
      { n_item: 7, produto_id: null },
    ])
  })

  test('ES-06 · vencimento: 30 dias depois da emissão, editável, nunca antes da emissão', () => {
    expect(vencimentoPadrao('2026-11-18', '2026-11-30')).toBe('2026-12-18')
    expect(vencimentoPadrao(null, '2026-11-30')).toBe('2026-12-30')
    expect(somarDias('2026-01-31', 30)).toBe('2026-03-02')
    expect(diasEntre('2026-11-18', '2026-12-18')).toBe(30)
    expect(erroVencimento('2026-12-18', '2026-11-18')).toBeNull()
    expect(erroVencimento('2026-11-17', '2026-11-18')).toBe('O vencimento não pode ser antes da emissão da nota')
    expect(erroVencimento('', '2026-11-18')).toBe('Informe o vencimento')
    expect(erroVencimento('2026-02-30', '2026-01-01')).toBe('Informe o vencimento')
  })

  test('ES-06 · data digitada: máscara dd/mm/aaaa e conversão para o banco', () => {
    expect(mascaraData('18122026')).toBe('18/12/2026')
    expect(mascaraData('1812')).toBe('18/12')
    expect(mascaraData('18/12/20269')).toBe('18/12/2026')
    expect(isoDeBr('18/12/2026')).toBe('2026-12-18')
    expect(isoDeBr('31/02/2026')).toBe('')
    expect(isoDeBr('18/12')).toBe('')
  })

  test('ES-06 · textos da nota', () => {
    expect(formatarCnpj('23456789000110')).toBe('23.456.789/0001-10')
    expect(formatarNumeroNota('1245')).toBe('001.245')
    expect(formatarNumeroNota('1234567')).toBe('1234.567')
    expect(nomeSugerido('SEDA ZOMO SLIM KS PRETA')).toBe('Seda zomo slim ks preta')
    expect(unidadeDoCadastro('pct')).toBe('PCT')
    expect(unidadeDoCadastro('KG')).toBe('UN')
  })
})
