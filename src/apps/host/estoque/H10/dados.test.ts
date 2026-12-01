import { beforeEach, describe, expect, test, vi } from 'vitest'
import { TRANSFERENCIAS_BRUTAS } from './exemplo'
import { listar } from './dados'

const resposta = vi.hoisted(() => ({ data: [] as unknown[], count: null as number | null, opcoes: undefined as unknown, filtros: [] as string[] }))
vi.mock('@/lib/supabase/cliente', () => ({
  supabase: {
    from: () => {
      const q = {
        select: (_c: string, opcoes?: unknown) => {
          resposta.opcoes = opcoes
          return q
        },
        eq: (c: string, v: string) => (resposta.filtros.push(`${c}=${v}`), q),
        gte: (c: string, v: string) => (resposta.filtros.push(`${c}>=${v}`), q),
        lt: (c: string, v: string) => (resposta.filtros.push(`${c}<${v}`), q),
        order: () => Promise.resolve({ data: resposta.data, error: null, count: resposta.count }),
      }
      return q
    },
  },
}))

const muitas = (n: number) => Array.from({ length: n }, (_, i) => ({ ...TRANSFERENCIAS_BRUTAS[1], id: `t-${i}`, numero: i + 1 }))

beforeEach(() => {
  resposta.data = []
  resposta.count = null
  resposta.filtros = []
})

describe('H10 · dados', () => {
  test('ES-04 · lê o período na hora da loja e pede o total exato ao servidor', async () => {
    resposta.data = TRANSFERENCIAS_BRUTAS
    resposta.count = 2
    const l = await listar('loja-pnz', '2026-11-20', '2026-11-30')
    expect(resposta.opcoes).toEqual({ count: 'exact' })
    expect(resposta.filtros).toEqual(['loja_id=loja-pnz', 'criado_em>=2026-11-20T00:00:00-03:00', 'criado_em<2026-12-01T00:00:00-03:00'])
    expect(l).toMatchObject({ total: 2, cortada: false })
    expect(l.transferencias).toHaveLength(2)
  })

  test('ES-04 · servidor devolveu menos do que existe: lista cortada', async () => {
    resposta.data = muitas(1000)
    resposta.count = 1432
    expect(await listar('loja-pnz', '2026-01-01', '2026-11-30')).toMatchObject({ total: 1432, cortada: true })
  })

  test('ES-04 · sem o total, resposta no limite de 1.000 linhas já conta como cortada; abaixo dele, não', async () => {
    resposta.data = muitas(1000)
    expect((await listar('loja-pnz', '2026-01-01', '2026-11-30')).cortada).toBe(true)
    resposta.data = muitas(999)
    expect((await listar('loja-pnz', '2026-01-01', '2026-11-30')).cortada).toBe(false)
  })
})
