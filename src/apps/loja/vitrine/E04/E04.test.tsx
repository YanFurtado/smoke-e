import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { renderApp } from '@testes/unit/utilitarios/render'
import { CHAVES } from '../../_moldura/armazenamento'
import type { ProdutoVitrine } from '../../_moldura/produtos'
import { aplicar, facetas, FILTRO_VAZIO, gravarFiltro, lerFiltro } from './filtros'

// renderApp carrega as telas sob demanda (lazy); com a suíte inteira rodando, 1 s de espera não basta
configure({ asyncUtilTimeout: 5000 })

// leituras públicas da loja com os dados de exemplo (iguais aos dados de teste do banco)
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../../_moldura/exemplos-rpc')).rpcLojaExemplo }))

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem(CHAVES.idade, JSON.stringify({ confirmadaEm: '2026-11-30T12:00:00Z' }))
  localStorage.setItem(CHAVES.cookies, JSON.stringify('essenciais'))
})

const grade = () => screen.findByRole('list', { name: 'Produtos' })
const nomes = (lista: HTMLElement) => within(lista).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)

describe('E04 · Categoria', () => {
  test('E04 · Sedas da PNZ: 13 produtos, migalhas e título', async () => {
    renderApp('/loja/pnz/categoria/sedas')
    expect(await screen.findByRole('heading', { level: 1, name: 'Sedas' })).toBeInTheDocument()
    expect(within(await grade()).getAllByRole('article')).toHaveLength(13)
    expect(screen.getByText('13 produtos na loja PNZ')).toBeInTheDocument()
    const migalhas = screen.getByRole('navigation', { name: 'Você está em' })
    expect(within(migalhas).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/loja/pnz')
  })

  test('E04 · marca OCB: 2 produtos e a escolha vai para a URL', async () => {
    const { rotaAtual } = renderApp('/loja/pnz/categoria/sedas')
    await grade()
    fireEvent.click(screen.getByRole('checkbox', { name: /OCB/ }))
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Produtos' })).getAllByRole('article')).toHaveLength(2))
    expect(rotaAtual()).toBe('/loja/pnz/categoria/sedas?marca=OCB')
    expect(screen.getByText('2 produtos na loja PNZ')).toBeInTheDocument()
  })

  test('E04 · preço "R$ 10 a R$ 30" mostra 4 sedas (R$ 10,00 entra aqui, não em "Até R$ 10")', async () => {
    renderApp('/loja/pnz/categoria/sedas')
    await grade()
    expect(screen.getByRole('radio', { name: /Até R\$ 10/ }).closest('label')).toHaveTextContent('9')
    fireEvent.click(screen.getByRole('radio', { name: /R\$ 10 a R\$ 30/ }))
    await waitFor(() => expect(screen.getByText('4 produtos na loja PNZ')).toBeInTheDocument())
  })

  test('E04 · ordem "Menor preço" começa pela Zomo de R$ 5,00', async () => {
    const { rotaAtual } = renderApp('/loja/pnz/categoria/sedas?ordem=nome')
    await grade()
    fireEvent.change(screen.getByRole('combobox', { name: 'Ordenar por' }), { target: { value: 'menor-preco' } })
    await waitFor(() => expect(nomes(screen.getByRole('list', { name: 'Produtos' }))[0]).toMatch(/Zomo/))
    expect(rotaAtual()).toBe('/loja/pnz/categoria/sedas?ordem=menor-preco')
  })

  test('E04 · vinhos esgotados na PNZ: "Disponível na loja" zera e oferece limpar', async () => {
    renderApp('/loja/pnz/categoria/vinhos?disponivel=1')
    expect(await screen.findByText('Nenhum produto com esses filtros.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(within(await grade()).getAllByRole('article')).toHaveLength(2)
    expect(within(screen.getByRole('list', { name: 'Produtos' })).getAllByRole('button', { name: /esgotado/ })).toHaveLength(2)
  })

  test('E04 · "ofertas" lista os produtos no 3 por 2', async () => {
    renderApp('/loja/pnz/categoria/ofertas')
    expect(await screen.findByRole('heading', { level: 1, name: /Ofertas da semana/i })).toBeInTheDocument()
    expect(within(await grade()).getAllByRole('article')).toHaveLength(6)
  })

  test('E04 · "mais-vendidos" lista os destaques do cadastro', async () => {
    renderApp('/loja/lem/categoria/mais-vendidos')
    expect(await screen.findByRole('heading', { level: 1, name: /Mais vendidos/i })).toBeInTheDocument()
    expect(within(await grade()).getAllByRole('article')).toHaveLength(8)
  })

  test('E04 · categoria que não existe mostra as categorias da loja', async () => {
    renderApp('/loja/pnz/categoria/cachimbos')
    expect(await screen.findByRole('heading', { level: 1, name: /Categoria não encontrada/i })).toBeInTheDocument()
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Tattoo Supply' })).toHaveAttribute('href', '/loja/pnz/categoria/tattoo-supply')
  })
})

describe('E04 · Resultado da busca', () => {
  test('E04 · busca "zomo" acha as sedas e as caixas Zomo', async () => {
    renderApp('/loja/pnz/busca?q=zomo')
    expect(await screen.findByRole('heading', { level: 1, name: /Resultado para zomo/i })).toBeInTheDocument()
    expect(within(await grade()).getAllByRole('article')).toHaveLength(6)
    expect(screen.getByRole('searchbox', { name: 'Buscar produtos' })).toHaveValue('zomo')
  })

  test('E04 · busca sem resultado sugere buscas comuns', async () => {
    renderApp('/loja/pnz/busca?q=xilofone')
    expect(await screen.findByText('Não encontramos “xilofone”.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Raw' })).toHaveAttribute('href', '/loja/pnz/busca?q=Raw')
  })
})

describe('E04 · filtros e ordem (regras)', () => {
  const p = (id: string, marca: string, preco: number, extra: Partial<ProdutoVitrine> = {}): ProdutoVitrine => ({
    id,
    nome: id,
    marca,
    categoriaId: null,
    categoria: null,
    preco,
    precoPix: preco,
    disponivel: 3,
    destaque: false,
    promo3por2: false,
    ...extra,
  })
  const lista = [p('a', 'Raw', 10), p('b', 'OCB', 8, { promo3por2: true }), p('c', 'Raw', 120, { disponivel: 0 }), p('d', 'Zomo', 30)]

  test('E04 · URL ida e volta mantém o q da busca', () => {
    const f = { ...FILTRO_VAZIO, disponivel: true, marcas: ['Raw', 'OCB'], preco: '10-30' as const, ordem: 'maior-preco' as const }
    const params = gravarFiltro(new URLSearchParams('q=seda'), f)
    expect(params.toString()).toBe('q=seda&disponivel=1&marca=OCB&marca=Raw&preco=10-30&ordem=maior-preco')
    expect(lerFiltro(params)).toEqual({ ...f, marcas: ['OCB', 'Raw'] })
    expect(lerFiltro(new URLSearchParams('preco=xx&ordem=yy'))).toEqual(FILTRO_VAZIO)
  })

  test('E04 · contagens de cada opção levam em conta os outros filtros', () => {
    const f = { ...FILTRO_VAZIO, marcas: ['Raw'] }
    const c = facetas(lista, f)
    expect(c.marcas).toEqual([
      { nome: 'OCB', n: 1 },
      { nome: 'Raw', n: 2 },
      { nome: 'Zomo', n: 1 },
    ])
    expect(c.precos.map((x) => x.n)).toEqual([0, 1, 0, 1])
    expect(c.disponivel).toBe(1)
  })

  test('E04 · aplicar: disponível, promoção e ordem por preço', () => {
    expect(aplicar(lista, { ...FILTRO_VAZIO, disponivel: true, ordem: 'maior-preco' }).map((x) => x.id)).toEqual(['d', 'a', 'b'])
    expect(aplicar(lista, { ...FILTRO_VAZIO, promo: true }).map((x) => x.id)).toEqual(['b'])
    expect(aplicar(lista, { ...FILTRO_VAZIO, preco: 'acima-100' }).map((x) => x.id)).toEqual(['c'])
  })
})
