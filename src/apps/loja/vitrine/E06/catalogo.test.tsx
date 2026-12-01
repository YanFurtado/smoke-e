import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import * as rpc from '@/lib/rpc'
import { catalogoExemplo } from '../../_moldura/exemplos-rpc'
import type { ProdutoVitrine } from '../../_moldura/produtos'
import { catalogoCompleto, LIMITE_CATALOGO, limparCacheCatalogo, mesclar, useBuscaNoCatalogo, useCatalogoCompleto, VALIDADE_MS } from './catalogo'

vi.mock('@/lib/rpc', async (original) => {
  const exemplos = (await import('../../_moldura/exemplos-rpc')).rpcLojaExemplo
  return { ...(await original<Record<string, unknown>>()), ...exemplos, lojaCatalogo: vi.fn(exemplos.lojaCatalogo) }
})

const loja = { codigo: 'PNZ', descontoPixPct: 5 }
const chamadas = () => vi.mocked(rpc.lojaCatalogo).mock.calls.map(([a]) => a as { p_loja: string; p_busca?: string; p_limite?: number })

beforeEach(async () => {
  limparCacheCatalogo()
  vi.mocked(rpc.lojaCatalogo).mockReset().mockImplementation((await import('../../_moldura/exemplos-rpc')).rpcLojaExemplo.lojaCatalogo)
})
afterEach(() => vi.useRealTimers())

describe('E06 · cache do catálogo completo', () => {
  test('E06 · pede o catálogo todo (até 1000) e guarda por loja', async () => {
    await catalogoCompleto('PNZ')
    await catalogoCompleto('PNZ')
    await catalogoCompleto('LEM')
    expect(chamadas()).toEqual([
      { p_loja: 'PNZ', p_limite: LIMITE_CATALOGO },
      { p_loja: 'LEM', p_limite: LIMITE_CATALOGO },
    ])
  })

  test('E06 · pedidos ao mesmo tempo dividem uma consulta só', async () => {
    const [a, b] = await Promise.all([catalogoCompleto('PNZ'), catalogoCompleto('PNZ')])
    expect(a).toBe(b)
    expect(chamadas()).toHaveLength(1)
  })

  test('E06 · depois de um minuto o catálogo é pedido de novo', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T10:00:00-03:00'))
    await catalogoCompleto('PNZ')
    vi.setSystemTime(Date.now() + VALIDADE_MS - 1)
    await catalogoCompleto('PNZ')
    expect(chamadas()).toHaveLength(1)
    vi.setSystemTime(Date.now() + 2)
    await catalogoCompleto('PNZ')
    expect(chamadas()).toHaveLength(2)
  })

  test('E06 · falha não fica no cache: o pedido seguinte tenta de novo', async () => {
    vi.mocked(rpc.lojaCatalogo).mockRejectedValueOnce(new Error('sem rede'))
    await expect(catalogoCompleto('PNZ')).rejects.toThrow('sem rede')
    expect((await catalogoCompleto('PNZ')).length).toBeGreaterThan(0)
    expect(chamadas()).toHaveLength(2)
  })

  test('E06 · o hook começa já com o cache (sem "carregando") e "recarregar" busca de novo', async () => {
    await catalogoCompleto('PNZ')
    const { result } = renderHook(() => useCatalogoCompleto(loja))
    expect(result.current.carregando).toBe(false)
    expect(result.current.produtos).toHaveLength(36)
    expect(chamadas()).toHaveLength(1)
    act(() => result.current.recarregar())
    await waitFor(() => expect(chamadas()).toHaveLength(2))
    await waitFor(() => expect(result.current.carregando).toBe(false))
  })

  test('E06 · primeira vez: carregando, depois os produtos; erro vira mensagem', async () => {
    const { result } = renderHook(() => useCatalogoCompleto(loja))
    expect(result.current.carregando).toBe(true)
    await waitFor(() => expect(result.current.produtos).toHaveLength(36))
    expect(result.current.incompleto).toBe(false)

    limparCacheCatalogo()
    vi.mocked(rpc.lojaCatalogo).mockRejectedValueOnce(new Error('sem rede'))
    const falha = renderHook(() => useCatalogoCompleto(loja))
    await waitFor(() => expect(falha.result.current.erro).toBe('Não foi possível carregar os produtos.'))
    expect(falha.result.current.carregando).toBe(false)
  })
})

describe('E06 · catálogo com 1000 linhas: o servidor completa a busca', () => {
  /** 1000 produtos de enchimento que não casam com nada do que se busca, sem o "Caderno de poesia" que só o servidor acha. */
  function mil() {
    const base = catalogoExemplo('PNZ')[0]
    return Array.from({ length: LIMITE_CATALOGO }, (_, i) => ({ ...base, id: `00000000-0000-4000-9100-${String(i).padStart(12, '0')}`, descricao: `Item ${i} sortido`, marca: 'Lote', categoria: 'Diversos' }))
  }
  const caderno = () => ({ ...catalogoExemplo('PNZ')[0], id: '00000000-0000-4000-9200-000000000001', descricao: 'Caderno de poesia', marca: 'Papelaria', categoria: 'Diversos' })

  beforeEach(() => {
    vi.mocked(rpc.lojaCatalogo).mockImplementation(async (args) => (args.p_busca ? [caderno()] : mil()) as never)
  })

  test('E06 · com 1000 linhas o catálogo é "incompleto" e a busca pede ao servidor o que digitou', async () => {
    const { result } = renderHook(() => useBuscaNoCatalogo(loja, 'caderno'))
    await waitFor(() => expect(result.current.resultado?.produtos.map((p) => p.nome)).toEqual(['Caderno de poesia']))
    expect(chamadas().filter((a) => a.p_busca)).toEqual([{ p_loja: 'PNZ', p_busca: 'caderno', p_limite: LIMITE_CATALOGO }])
  })

  test('E06 · o que está no navegador continua valendo (sinônimo e erro de digitação) e o servidor só soma', async () => {
    const { result } = renderHook(() => useBuscaNoCatalogo(loja, 'sortidoo'))
    await waitFor(() => expect(result.current.carregando).toBe(false))
    expect(result.current.resultado!.produtos.length).toBeGreaterThan(900)
    expect(result.current.resultado!.corrigido).toBe('sortido')
  })

  test('E06 · com menos de 1000 linhas o servidor não é consultado', async () => {
    vi.mocked(rpc.lojaCatalogo).mockImplementation((await import('../../_moldura/exemplos-rpc')).rpcLojaExemplo.lojaCatalogo)
    const { result } = renderHook(() => useBuscaNoCatalogo(loja, 'seda'))
    await waitFor(() => expect(result.current.resultado?.produtos).toHaveLength(18))
    await new Promise((r) => setTimeout(r, 450))
    expect(chamadas().filter((a) => a.p_busca)).toEqual([])
  })

  test('E06 · se o complemento do servidor falha, vale o que já está no navegador', async () => {
    vi.mocked(rpc.lojaCatalogo).mockImplementation(async (args) => {
      if (args.p_busca) throw new Error('sem rede')
      return mil() as never
    })
    const { result } = renderHook(() => useBuscaNoCatalogo(loja, 'sortido'))
    await waitFor(() => expect(result.current.resultado?.produtos.length).toBeGreaterThan(900))
    await new Promise((r) => setTimeout(r, 450))
    expect(result.current.erro).toBeNull()
  })

  test('E06 · sem texto não há busca nem complemento', async () => {
    const { result } = renderHook(() => useBuscaNoCatalogo(loja, ''))
    await waitFor(() => expect(result.current.carregando).toBe(false))
    expect(result.current.resultado).toBeNull()
    expect(chamadas().filter((a) => a.p_busca)).toEqual([])
  })
})

describe('E06 · juntar achados', () => {
  const p = (id: string): ProdutoVitrine => ({ id, nome: id, marca: '', categoriaId: null, categoria: null, preco: 1, precoPix: 1, disponivel: 1, destaque: false, promo3por2: false })
  test('E06 · só entram os que ainda não estão (por id) e a lista de base não muda sem novidade', () => {
    const base = [p('a'), p('b')]
    expect(mesclar(base, [p('b'), p('c')]).map((x) => x.id)).toEqual(['a', 'b', 'c'])
    expect(mesclar(base, [])).toBe(base)
    expect(mesclar(base, [p('a')])).toBe(base)
  })
})
