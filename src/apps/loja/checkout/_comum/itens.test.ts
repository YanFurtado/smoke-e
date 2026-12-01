import { describe, expect, test } from 'vitest'
import { precoVigente, type InfoProduto } from './itens'

const info = (preco: number): InfoProduto => ({ marca: 'Zomo', preco, promocao3por2: false, disponivel: 5 })

describe('E09 a E12 · preço que vale no checkout', () => {
  test('E11 · vale o preço do banco, não o guardado no carrinho', () => {
    expect(precoVigente(10, info(12))).toBe(12)
    expect(precoVigente(12, info(10))).toBe(10)
  })

  test('E11 · sem leitura do banco, ou leitura sem preço, vale o guardado (o servidor confere no fim)', () => {
    expect(precoVigente(10, null)).toBe(10)
    expect(precoVigente(10, undefined)).toBe(10)
    expect(precoVigente(10, info(Number.NaN))).toBe(10)
    expect(precoVigente(10, info(0))).toBe(10)
  })
})
