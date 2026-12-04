// A fonte real da H03: o total que a soma da coluna Vendido tem que igualar é o totais.total_caixa do relatório Vendas por período
// (migração 1030), não o totais.total (que soma também o pedido do site, que não passa por caixa).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ relatorio: vi.fn() }))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), relatorio: m.relatorio }))

import { fonteReal } from './fonte'

beforeEach(() => m.relatorio.mockReset())

describe('RT-01 · H03 fonte real · total do relatório Vendas por período', () => {
  it('RT-01 · usa totais.total_caixa (vendas de caixa), e pede o relatório do dia em vendas_periodo', async () => {
    m.relatorio.mockResolvedValue({ totais: { vendas: 8, total: 3800.5, total_caixa: 3482.5, total_site: 318 } })
    await expect(fonteReal.totalVendasPorPeriodo('loja-pnz', '2026-11-24')).resolves.toBe(3482.5)
    expect(m.relatorio).toHaveBeenCalledWith({ p_codigo: 'vendas_periodo', p_loja_id: 'loja-pnz', p_de: '2026-11-24', p_ate: '2026-11-24' })
  })

  it('RT-01 · dia só com pedido do site: total_caixa 0 é zero de verdade, e não cai para o total', async () => {
    m.relatorio.mockResolvedValue({ totais: { vendas: 1, total: 318, total_caixa: 0, total_site: 318 } })
    await expect(fonteReal.totalVendasPorPeriodo('loja-pnz', '2026-11-24')).resolves.toBe(0)
  })

  it('RT-01 · total_caixa que vem como texto numérico do PostgREST', async () => {
    m.relatorio.mockResolvedValue({ totais: { total: '3800.50', total_caixa: '3482.50' } })
    await expect(fonteReal.totalVendasPorPeriodo('loja-pnz', '2026-11-24')).resolves.toBe(3482.5)
  })

  it('RT-01 · relatório sem total_caixa: não dá para conferir (lança), não inventa com o total nem com zero', async () => {
    m.relatorio.mockResolvedValue({ totais: { vendas: 8, total: 3800.5 } })
    await expect(fonteReal.totalVendasPorPeriodo('loja-pnz', '2026-11-24')).rejects.toThrow('O relatório não trouxe o total dos caixas')
    m.relatorio.mockResolvedValue({})
    await expect(fonteReal.totalVendasPorPeriodo('loja-pnz', '2026-11-24')).rejects.toThrow()
    m.relatorio.mockResolvedValue({ totais: { total_caixa: null } })
    await expect(fonteReal.totalVendasPorPeriodo('loja-pnz', '2026-11-24')).rejects.toThrow()
  })
})
