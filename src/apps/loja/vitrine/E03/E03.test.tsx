import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { renderApp } from '@testes/unit/utilitarios/render'
import { lojaCatalogo, ErroRpc } from '@/lib/rpc'
import { CHAVE_ATRIBUICAO } from '../E15'
import { CHAVES } from '../../_moldura/armazenamento'
import { parcelasDe, precoNoPix, type ProdutoVitrine } from '../../_moldura/produtos'
import { categoriasDosCirculos, prateleiras } from './Tela'

// renderApp carrega as telas sob demanda (lazy); com a suíte inteira rodando, 1 s de espera não basta
configure({ asyncUtilTimeout: 5000 })

// leituras públicas da loja com os dados de exemplo (iguais aos dados de teste do banco)
vi.mock('@/lib/rpc', async (original) => {
  const { rpcLojaExemplo } = await import('../../_moldura/exemplos-rpc')
  return { ...(await original<Record<string, unknown>>()), ...rpcLojaExemplo, lojaCatalogo: vi.fn(rpcLojaExemplo.lojaCatalogo) }
})

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem(CHAVES.idade, JSON.stringify({ confirmadaEm: '2026-11-30T12:00:00Z' }))
  localStorage.setItem(CHAVES.cookies, JSON.stringify('essenciais'))
})

const secao = (nome: RegExp) => screen.findByRole('region', { name: nome }, { timeout: 5000 })

describe('E03 · Início da loja', () => {
  test('E03 · /loja/pnz abre o início com o título e a faixa de confiança da PNZ', async () => {
    renderApp('/loja/pnz')
    expect(await screen.findByRole('heading', { level: 1, name: /Do jeito que você imagina/i }, { timeout: 5000 })).toBeInTheDocument()
    const confianca = screen.getByRole('list', { name: 'Por que comprar aqui' })
    expect(within(confianca).getByText('4,6 ★ no Google')).toBeInTheDocument()
    expect(within(confianca).getByText('Aberto até 23h')).toBeInTheDocument()
  })

  test('E03 · Mais vendidos: produtos em destaque com preço no Pix (5%) e no cartão', async () => {
    renderApp('/loja/pnz')
    const mv = await secao(/Mais vendidos/i)
    const cartao = (await within(mv).findByText('Seda Zomo King Size Brown')).closest('article')!
    expect(within(cartao).getByText('R$ 4,75')).toBeInTheDocument()
    expect(within(cartao).getByText('no Pix')).toBeInTheDocument()
    expect(within(cartao).getByText('ou R$ 5,00 no cartão')).toBeInTheDocument()
    expect(within(mv).getAllByRole('article')).toHaveLength(4)
    expect(within(mv).getByRole('link', { name: 'Ver mais' })).toHaveAttribute('href', '/loja/pnz/categoria/mais-vendidos')
  })

  test('E03 · Ofertas da semana: produtos no 3 por 2, com o selo', async () => {
    renderApp('/loja/pnz')
    const of = await secao(/Ofertas da semana/i)
    await within(of).findByText('Seda Zomo King Size Rosa')
    expect(within(of).getAllByText('3 por 2').length).toBeGreaterThan(0)
    expect(within(of).getByRole('link', { name: 'Confira todas' })).toHaveAttribute('href', '/loja/pnz/categoria/ofertas')
  })

  test('E03 · consulta o catálogo da loja da URL (LEM)', async () => {
    renderApp('/loja/lem')
    await secao(/Mais vendidos/i)
    await waitFor(() => expect(vi.mocked(lojaCatalogo)).toHaveBeenCalledWith(expect.objectContaining({ p_loja: 'LEM' })))
  })

  test('E03 · "Adicionar ao carrinho" põe no carrinho do topo e o botão vira "Adicionado"', async () => {
    renderApp('/loja/pnz')
    const mv = await secao(/Mais vendidos/i)
    fireEvent.click(await within(mv).findByRole('button', { name: 'Adicionar Seda Zomo King Size Brown ao carrinho' }))
    expect(within(mv).getByRole('button', { name: 'Seda Zomo King Size Brown no carrinho' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Carrinho, 1 item, R\$\s5,00/ })).toBeInTheDocument()
    expect(await screen.findByRole('status')).toHaveTextContent('Seda Zomo King Size Brown no carrinho')
    expect(JSON.parse(localStorage.getItem(CHAVES.carrinho('pnz'))!)).toEqual([
      expect.objectContaining({ nome: 'Seda Zomo King Size Brown', preco: 5, quantidade: 1 }),
    ])
  })

  test('E03 · círculos: Sedas, Isqueiros, Tattoo Supply, Acessórios, Presentes e Atacado', async () => {
    renderApp('/loja/pnz')
    const cat = await secao(/Encontre o produto certo/i)
    const links = await within(cat).findAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual(['Sedas', 'Isqueiros', 'Tattoo Supply', 'Acessórios', 'Presentes', 'Atacado'])
    expect(links[0]).toHaveAttribute('href', '/loja/pnz/categoria/sedas')
  })

  test('E03 · com o link do colaborador, o herói diz quem atende', async () => {
    localStorage.setItem(CHAVE_ATRIBUICAO, JSON.stringify({ id: 'c001', nome: 'Carla', sigla: 'pnz', em: new Date().toISOString() }))
    renderApp('/loja/pnz')
    expect(await screen.findByText('Carla recebe o seu pedido e acompanha até a retirada ou a entrega')).toBeInTheDocument()
  })

  test('E03 · catálogo fora do ar: aviso e "Tentar de novo"', async () => {
    vi.mocked(lojaCatalogo).mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    renderApp('/loja/pnz')
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar os produtos.')
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await secao(/Mais vendidos/i)).toBeInTheDocument()
  })
})

describe('E03 · regras de preço e prateleiras', () => {
  const p = (id: string, extra: Partial<ProdutoVitrine> = {}): ProdutoVitrine => ({
    id,
    nome: id,
    marca: '',
    categoriaId: null,
    categoria: null,
    preco: 10,
    precoPix: 9.5,
    disponivel: 5,
    destaque: false,
    promo3por2: false,
    ...extra,
  })

  test('E03 · Pix com o desconto da loja e cartão em até 3x a partir de R$ 60 (parcela mínima R$ 30)', () => {
    expect(precoNoPix(5, 5)).toBe(4.75)
    expect(precoNoPix(99, 5)).toBe(94.05)
    expect(parcelasDe(59)).toBeUndefined()
    expect(parcelasDe(79)).toEqual({ vezes: 2, valor: 39.5 })
    expect(parcelasDe(99)).toEqual({ vezes: 3, valor: 33 })
    expect(parcelasDe(289)).toEqual({ vezes: 3, valor: 96.33 })
  })

  test('E03 · Mais vendidos põe esgotado por último; Ofertas só com estoque e com o 3 por 2 ligado', () => {
    const lista = [p('a', { destaque: true, disponivel: 0 }), p('b', { destaque: true }), p('c', { promo3por2: true }), p('d', { promo3por2: true, disponivel: 0 })]
    const { maisVendidos, ofertas } = prateleiras(lista, true)
    expect(maisVendidos.map((x) => x.id)).toEqual(['b', 'a'])
    expect(ofertas.map((x) => x.id)).toEqual(['c'])
    expect(prateleiras(lista, false).ofertas).toEqual([])
  })

  test('E03 · sem destaque no cadastro, Mais vendidos mostra os primeiros do catálogo', () => {
    expect(prateleiras([p('x'), p('y')], true).maisVendidos.map((x) => x.id)).toEqual(['x', 'y'])
  })

  test('E03 · círculos ignoram categoria sem produto e completam até seis', () => {
    const c = (slug: string, quantidade = 1) => ({ id: slug, nome: slug, slug, ordem: 0, quantidade })
    const r = categoriasDosCirculos([c('piteiras'), c('sedas'), c('vinhos', 0), c('narguile'), c('atacado'), c('isqueiros'), c('presentes'), c('acessorios')])
    expect(r.map((x) => x.slug)).toEqual(['sedas', 'isqueiros', 'acessorios', 'presentes', 'atacado', 'piteiras'])
  })
})
