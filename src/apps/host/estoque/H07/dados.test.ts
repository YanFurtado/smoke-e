import { beforeEach, describe, expect, test, vi } from 'vitest'
import * as rpc from '@/lib/rpc'
import { listarParaTransferir, montarArgs, transferir } from './dados'

const reservas = vi.hoisted(() => ({ linhas: [] as { produto_id: string; quantidade: number }[], consultas: 0 }))
vi.mock('@/lib/supabase/cliente', () => ({
  supabase: {
    from: (tabela: string) => ({
      select: () => ({
        eq: (campo: string, valor: string) => {
          reservas.consultas++
          expect([tabela, campo, valor]).toEqual(['reservas', 'loja_id', 'loja-pnz'])
          return Promise.resolve({ data: reservas.linhas, error: null })
        },
      }),
    }),
  },
}))
vi.mock('@/lib/rpc', async (orig) => ({ ...(await orig<typeof import('@/lib/rpc')>()), estoqueLista: vi.fn(), estoqueTransferir: vi.fn() }))

const r = vi.mocked(rpc)
const linha = (id: string, codigo: number, quantidade: number, minimo = 0) => ({
  id,
  codigo,
  codigo_formatado: String(codigo).padStart(6, '0'),
  descricao: `Produto ${codigo}`,
  categoria: 'Sedas',
  codigo_barras: '',
  ativo: true,
  quantidade,
  minimo,
})

beforeEach(() => {
  reservas.linhas = []
  reservas.consultas = 0
  vi.clearAllMocks()
  r.estoqueLista.mockImplementation(async (a) =>
    (a.p_local === 'frente' ? [linha('p1', 1, 11, 5), linha('p2', 2, 4, 0)] : [linha('p1', 1, 20), linha('p2', 2, 0)]) as never,
  )
})

describe('H07 · dados', () => {
  test('ES-04 · saindo da Frente o saldo é frente menos o reservado (soma de todas as vendas abertas)', async () => {
    reservas.linhas = [
      { produto_id: 'p1', quantidade: 2 },
      { produto_id: 'p1', quantidade: 1 },
      { produto_id: 'p2', quantidade: 9 },
    ]
    const l = await listarParaTransferir('loja-pnz', 'frente', 'fundo', '')
    expect(l.find((x) => x.id === 'p1')).toMatchObject({ origem: 8, reservado: 3 })
    expect(l.find((x) => x.id === 'p2')).toMatchObject({ origem: 0, reservado: 9 }) // nunca negativo
    expect(reservas.consultas).toBe(1)
  })

  test('ES-04 · saindo do Fundo não há reservado e não consulta reservas', async () => {
    const l = await listarParaTransferir('loja-pnz', 'fundo', 'frente', '')
    expect(l.find((x) => x.id === 'p1')).toMatchObject({ origem: 20, reservado: 0 })
    expect(reservas.consultas).toBe(0)
  })

  test('ES-04 · p_uuid_local só vai quando o banco aceitar; o uuid da lista é o mesmo nas duas chamadas', () => {
    const itens = [{ produto_id: 'p1', quantidade: 2 }]
    const sem = montarArgs('loja-pnz', 'fundo', 'frente', itens, ' ', null, 'u-1', false)
    expect(sem).not.toHaveProperty('p_uuid_local')
    expect(sem).toMatchObject({ p_loja_id: 'loja-pnz', p_origem: 'fundo', p_destino: 'frente', p_itens: itens, p_observacao: undefined, p_token: undefined })
    const com = montarArgs('loja-pnz', 'fundo', 'frente', itens, 'Reposição', 'tok', 'u-1', true)
    expect(com).toMatchObject({ p_uuid_local: 'u-1', p_observacao: 'Reposição', p_token: 'tok' })
  })

  test('ES-04 · transferir chama a RPC com os argumentos montados', async () => {
    r.estoqueTransferir.mockResolvedValue('t-1')
    await transferir('loja-pnz', 'fundo', 'frente', [{ produto_id: 'p1', quantidade: 2 }], '', null, 'u-1')
    expect(r.estoqueTransferir).toHaveBeenCalledWith(expect.objectContaining({ p_loja_id: 'loja-pnz', p_origem: 'fundo', p_destino: 'frente' }))
  })
})
