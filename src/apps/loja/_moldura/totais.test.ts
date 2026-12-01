import { describe, expect, test } from 'vitest'
import { calcularTotais, descontoPixEmCentavos, emCentavos, parcelasMaximas, type ItemConta } from './totais'

const REGRAS = { promo3por2: true, descontoPixPct: 5 }
const um = (preco: number, extra: Partial<ItemConta> = {}): ItemConta => ({ produtoId: `p${preco}`, preco, quantidade: 1, ...extra })

/** round(base * pct / 100, 2) do Postgres, feito à parte com BigInt (meio para cima), sem usar a função testada. */
function pixDoPostgres(baseCentavos: number, pctCentesimos: number): number {
  const numerador = BigInt(baseCentavos) * BigInt(pctCentesimos) // centavos × 10^4
  return Number((numerador * 2n + 10000n) / 20000n)
}

describe('loja · totais do pedido (contas em centavos, iguais às do Postgres)', () => {
  test('totais-loja · desconto Pix de R$ 20,30, 2,90, 5,70 e 11,30 a 5% (meio para cima, como round(...,2) do banco)', () => {
    const casos: Array<[number, number]> = [
      [20.3, 1.02], // 1,015 → 1,02 (a conta em ponto flutuante dava 1,01)
      [2.9, 0.15], // 0,145 → 0,15
      [5.7, 0.29], // 0,285 → 0,29
      [11.3, 0.57], // 0,565 → 0,57
    ]
    for (const [subtotal, desconto] of casos) {
      const t = calcularTotais([um(subtotal)], REGRAS, { pix: true })
      expect(t.subtotal).toBe(subtotal)
      expect(t.descontoPix).toBe(desconto)
      expect(t.total).toBe(emCentavos(subtotal) / 100 - desconto)
      expect(t.totalPix).toBe(t.total)
    }
    // o valor mostrado antes de escolher a forma é o mesmo do Pix
    expect(calcularTotais([um(20.3)], REGRAS).totalPix).toBe(19.28)
    expect(calcularTotais([um(20.3)], REGRAS).descontoPix).toBe(0)
  })

  test('totais-loja · todos os subtotais de R$ 1,00 a R$ 200,00 dão o mesmo desconto Pix do Postgres (5%)', () => {
    const divergencias: number[] = []
    for (let c = 100; c <= 20000; c++) {
      if (descontoPixEmCentavos(c, 5) !== pixDoPostgres(c, 500)) divergencias.push(c)
      const t = calcularTotais([um(c / 100)], REGRAS, { pix: true })
      if (Math.round(t.descontoPix * 100) !== pixDoPostgres(c, 500)) divergencias.push(c)
    }
    expect(divergencias).toEqual([])
  })

  test('totais-loja · percentual com casas (2,5% e 7,75%) também bate com o banco, de R$ 1,00 a R$ 200,00', () => {
    for (const pct of [2.5, 7.75, 10, 0.5]) {
      const centesimos = Math.round(pct * 100)
      for (let c = 100; c <= 20000; c++) expect(descontoPixEmCentavos(c, pct)).toBe(pixDoPostgres(c, centesimos))
    }
    expect(descontoPixEmCentavos(12345, 0)).toBe(0)
  })

  test('totais-loja · soma de preços com casas não acumula erro de ponto flutuante', () => {
    const t = calcularTotais([um(0.1, { quantidade: 3 }), um(0.2, { produtoId: 'b' })], { promo3por2: false, descontoPixPct: 5 })
    expect(t.subtotal).toBe(0.5)
    expect(calcularTotais([um(19.99, { quantidade: 3 })], { promo3por2: false, descontoPixPct: 0 }).subtotal).toBe(59.97)
  })

  test('totais-loja · 3 por 2 tira a unidade mais barata de cada três e o Pix incide sobre o que sobra', () => {
    const itens = [um(8.7, { quantidade: 2, promocao3por2: true }), um(5.1, { produtoId: 'c', promocao3por2: true }), um(20.3, { produtoId: 'd' })]
    const t = calcularTotais(itens, REGRAS, { pix: true, taxaEntrega: 7 })
    expect(t.subtotal).toBe(42.8) // 17,40 + 5,10 + 20,30
    expect(t.promocao).toBe(5.1) // a de R$ 5,10
    expect(t.descontoPix).toBe(1.89) // 37,70 a 5% = 1,885 → 1,89
    expect(t.total).toBe(42.81) // 42,80 − 5,10 − 1,89 + 7,00
  })

  test('totais-loja · 3 por 2 desligado na loja não dá desconto nenhum', () => {
    const itens = [um(5, { quantidade: 3, promocao3por2: true })]
    expect(calcularTotais(itens, { promo3por2: false, descontoPixPct: 5 }).promocao).toBe(0)
    expect(calcularTotais(itens, REGRAS).promocao).toBe(5)
  })

  test('totais-loja · parcelas: até 3x a partir de R$ 60, parcela mínima de R$ 30', () => {
    expect(parcelasMaximas(59.99)).toBe(1)
    expect(parcelasMaximas(60)).toBe(2)
    expect(parcelasMaximas(89.99)).toBe(2)
    expect(parcelasMaximas(90)).toBe(3)
    expect(parcelasMaximas(300)).toBe(3)
  })
})
