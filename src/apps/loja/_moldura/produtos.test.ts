import { describe, expect, test } from 'vitest'
import { paraProdutoVitrine, precoNoPix } from './produtos'
import { calcularTotais } from './totais'
import { catalogoExemplo } from './exemplos-rpc'

/** round(base * pct / 100, 2) do Postgres com BigInt (meio para cima), sem usar a função testada. */
const pixDoBanco = (centavos: number, pctCentesimos: number) => Number((BigInt(centavos) * BigInt(pctCentesimos) * 2n + 10000n) / 20000n)

describe('loja · preço no Pix da vitrine (igual ao que o banco cobra)', () => {
  test('produtos-loja · R$ 2,10 a 5% sai R$ 1,99 (a conta em ponto flutuante mostrava R$ 2,00)', () => {
    expect(precoNoPix(2.1, 5)).toBe(1.99)
    expect(precoNoPix(5, 5)).toBe(4.75)
    expect(precoNoPix(99, 5)).toBe(94.05)
    expect(precoNoPix(20.3, 5)).toBe(19.28) // desconto de 1,015 vira 1,02
    expect(precoNoPix(2.9, 5)).toBe(2.75) // 0,145 vira 0,15
  })

  test('produtos-loja · todos os preços de R$ 1,00 a R$ 200,00: o mesmo que o banco, e o mesmo do total do pedido no Pix', () => {
    const diferentes: number[] = []
    for (let c = 100; c <= 20000; c++) {
      const esperado = (c - pixDoBanco(c, 500)) / 100
      const noPedido = calcularTotais([{ produtoId: 'p', preco: c / 100, quantidade: 1 }], { promo3por2: false, descontoPixPct: 5 }, { pix: true }).total
      if (precoNoPix(c / 100, 5) !== esperado || precoNoPix(c / 100, 5) !== noPedido) diferentes.push(c)
    }
    expect(diferentes).toEqual([])
  })

  test('produtos-loja · desconto com casas e zero', () => {
    expect(precoNoPix(10, 2.5)).toBe(9.75)
    expect(precoNoPix(19.99, 0)).toBe(19.99)
  })

  test('produtos-loja · ProdutoVitrine.precoPix usa a mesma conta', () => {
    const zomo = catalogoExemplo('PNZ').find((l) => l.descricao === 'Seda Zomo King Size Brown')!
    expect(paraProdutoVitrine({ ...zomo, preco: 2.1 }, { descontoPixPct: 5 }).precoPix).toBe(1.99)
    expect(paraProdutoVitrine(zomo, { descontoPixPct: 5 })).toMatchObject({ preco: 5, precoPix: 4.75 })
  })
})
