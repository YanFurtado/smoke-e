// D16 · o que vai ao banco na busca: número com zeros à esquerda sai sem os zeros (o banco compara numero::text).
import { listarDavs } from './banco'

const m = vi.hoisted(() => ({ vendasEmitidas: vi.fn() }))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), vendasEmitidas: m.vendasEmitidas }))

beforeEach(() => m.vendasEmitidas.mockReset().mockResolvedValue([]))

describe('D16 · banco · busca', () => {
  it('CX-04 · "001479" chega ao banco como p_busca "1479"', async () => {
    await listarDavs({ lojaId: 'loja-pnz', busca: '001479' })
    expect(m.vendasEmitidas).toHaveBeenCalledWith({ p_loja_id: 'loja-pnz', p_tipo: 'dav', p_filtro: 'todos', p_busca: '1479' })
  })

  it('CX-04 · nome e produto vão como foram digitados; busca vazia não manda p_busca', async () => {
    await listarDavs({ lojaId: 'loja-pnz', busca: ' Larissa ' })
    expect(m.vendasEmitidas.mock.calls[0][0].p_busca).toBe('Larissa')
    await listarDavs({ lojaId: 'loja-pnz', busca: '   ' })
    expect(m.vendasEmitidas.mock.calls[1][0]).not.toHaveProperty('p_busca')
  })
})
