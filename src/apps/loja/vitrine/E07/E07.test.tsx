import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderApp } from '@testes/unit/utilitarios/render'
import * as rpc from '@/lib/rpc'
import { CHAVES } from '../../_moldura/armazenamento'
import { rotuloProdutos, textoDasOfertas } from './Menu'

// renderApp carrega as telas sob demanda (lazy); com a suíte inteira rodando, 1 s de espera não basta
configure({ asyncUtilTimeout: 5000 })

// leituras públicas da loja com os dados de exemplo; lojaCategorias pode ser trocada por teste
vi.mock('@/lib/rpc', async (original) => {
  const exemplos = (await import('../../_moldura/exemplos-rpc')).rpcLojaExemplo
  return { ...(await original<Record<string, unknown>>()), ...exemplos, lojaCategorias: vi.fn(exemplos.lojaCategorias) }
})

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem(CHAVES.idade, JSON.stringify({ confirmadaEm: '2026-11-30T12:00:00Z' }))
  localStorage.setItem(CHAVES.cookies, JSON.stringify('essenciais'))
  localStorage.setItem(CHAVES.sigla, JSON.stringify('pnz'))
})
afterEach(() => vi.unstubAllGlobals())

function simularCelular() {
  vi.stubGlobal('matchMedia', (consulta: string) => ({ matches: false, media: consulta, addEventListener: () => {}, removeEventListener: () => {} }))
}

const botaoTodas = () => screen.findByRole('button', { name: 'Todas categorias' })
const menu = () => screen.findByRole('region', { name: 'Todas as categorias' })

describe('E07 · Menu de categorias (tablet e computador)', () => {
  test('E07 · "Todas categorias" abre o menu com cada categoria, quantos produtos e o link da E04', async () => {
    renderApp('/loja/pnz/x')
    const botao = await botaoTodas()
    expect(botao).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(botao)
    const m = await menu()
    expect(botao).toHaveAttribute('aria-expanded', 'true')
    const lista = within(within(m).getByRole('navigation', { name: 'Categorias da loja' })).getAllByRole('link')
    // na ordem do banco
    expect(lista.map((a) => a.querySelector('b')!.textContent)).toEqual(['Sedas', 'Piteiras', 'Isqueiros', 'Acessórios', 'Tattoo Supply', 'Vinhos', 'Presentes', 'Atacado', 'Narguilé'])
    const sedas = within(m).getByRole('link', { name: /Sedas/ })
    expect(sedas).toHaveAttribute('href', '/loja/pnz/categoria/sedas')
    expect(sedas).toHaveTextContent('13 produtos')
    expect(within(m).getByRole('link', { name: /Atacado/ })).toHaveTextContent('4 produtos')
    expect(within(m).getByRole('link', { name: /Narguilé/ })).toHaveTextContent('2 produtos')
    expect(within(m).getByRole('link', { name: /Mais vendidos/ })).toHaveAttribute('href', '/loja/pnz/categoria/mais-vendidos')
  })

  test('E07 · cartão "Ofertas da semana" diz só o que a loja oferece e leva para as ofertas', async () => {
    renderApp('/loja/pnz/x')
    fireEvent.click(await botaoTodas())
    const cartao = within(await menu()).getByRole('region', { name: 'Ofertas da semana' })
    expect(cartao).toHaveTextContent('Leve 3 e pague 2 nos produtos marcados, e 5% off pagando no Pix.')
    expect(cartao).not.toHaveTextContent('24%')
    expect(within(cartao).getByRole('link', { name: 'Ver ofertas' })).toHaveAttribute('href', '/loja/pnz/categoria/ofertas')
  })

  test('E07 · o foco vai para a primeira categoria; Esc fecha e devolve o foco ao botão', async () => {
    renderApp('/loja/pnz/x')
    const botao = await botaoTodas()
    botao.focus()
    fireEvent.click(botao)
    const m = await menu()
    await waitFor(() => expect(within(m).getByRole('link', { name: /Sedas/ })).toHaveFocus())
    expect(document.activeElement!.closest('nav')).toHaveAttribute('aria-label', 'Categorias da loja')
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Todas as categorias' })).toBeNull())
    expect(botao).toHaveFocus()
    expect(botao).toHaveAttribute('aria-expanded', 'false')
  })

  test('E07 · escolher a categoria da própria página também fecha o menu', async () => {
    const { rotaAtual } = renderApp('/loja/pnz/categoria/sedas')
    fireEvent.click(await botaoTodas())
    fireEvent.click(within(await menu()).getByRole('link', { name: /Sedas/ }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Todas as categorias' })).toBeNull())
    expect(rotaAtual()).toBe('/loja/pnz/categoria/sedas')
  })

  test('E07 · escolher outra categoria navega e fecha o menu', async () => {
    const { rotaAtual } = renderApp('/loja/pnz/x')
    fireEvent.click(await botaoTodas())
    fireEvent.click(within(await menu()).getByRole('link', { name: /Piteiras/ }))
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/categoria/piteiras'))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Todas as categorias' })).toBeNull())
  })

  test('E07 · o botão de novo fecha o menu', async () => {
    renderApp('/loja/pnz/x')
    const botao = await botaoTodas()
    fireEvent.click(botao)
    await menu()
    fireEvent.click(botao)
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Todas as categorias' })).toBeNull())
  })

  test('E07 · categoria sem produto no site não aparece no menu', async () => {
    const { categoriasExemplo } = await import('../../_moldura/exemplos-rpc')
    vi.mocked(rpc.lojaCategorias).mockResolvedValue([...categoriasExemplo(), { id: '00000000-0000-4000-8000-0000000000ff', nome: 'Cachimbos', ordem: 99, produtos: 0 }])
    renderApp('/loja/pnz/x')
    fireEvent.click(await botaoTodas())
    const m = await menu()
    await within(m).findByRole('link', { name: /Sedas/ })
    expect(within(m).queryByRole('link', { name: /Cachimbos/ })).toBeNull()
  })
})

describe('E07 · Menu de categorias (celular)', () => {
  test('E07 · no celular o foco vai para a primeira categoria da lista, não para "Ver ofertas" do cartão que vem antes', async () => {
    simularCelular()
    renderApp('/loja/pnz/x')
    const barra = await screen.findByRole('navigation', { name: 'Navegação da loja' })
    fireEvent.click(within(barra).getByRole('button', { name: 'Categorias' }))
    const tela = await screen.findByRole('region', { name: 'Categorias' })
    await waitFor(() => expect(within(tela).getByRole('link', { name: /Sedas/ })).toHaveFocus())
    expect(within(tela).getByRole('link', { name: 'Ver ofertas' })).not.toHaveFocus()
  })

  test('E07 · "Categorias" da barra de baixo abre a tela: título, ofertas, lista com chevron e "Mais vendidos"', async () => {
    simularCelular()
    renderApp('/loja/pnz/x')
    const barra = await screen.findByRole('navigation', { name: 'Navegação da loja' })
    const botao = within(barra).getByRole('button', { name: 'Categorias' })
    fireEvent.click(botao)
    const tela = await screen.findByRole('region', { name: 'Categorias' })
    expect(botao).toHaveAttribute('aria-expanded', 'true')
    expect(within(tela).getByRole('heading', { level: 2, name: 'Categorias' })).toBeInTheDocument()
    expect(within(tela).getByRole('region', { name: 'Ofertas da semana' })).toBeInTheDocument()
    expect(within(tela).getByRole('link', { name: /Sedas/ })).toHaveTextContent('13 produtos')
    expect(within(tela).getByRole('link', { name: /Mais vendidos/ })).toHaveTextContent('Os preferidos das duas lojas')
    fireEvent.click(within(tela).getByRole('link', { name: /Isqueiros/ }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Categorias' })).toBeNull())
  })

  test('E07 · de novo em "Categorias" fecha a tela', async () => {
    simularCelular()
    renderApp('/loja/pnz/x')
    const botao = within(await screen.findByRole('navigation', { name: 'Navegação da loja' })).getByRole('button', { name: 'Categorias' })
    fireEvent.click(botao)
    await screen.findByRole('region', { name: 'Categorias' })
    fireEvent.click(botao)
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Categorias' })).toBeNull())
  })
})

describe('E07 · textos', () => {
  test('E07 · "N produtos" no singular e no plural', () => {
    expect(rotuloProdutos(1)).toBe('1 produto')
    expect(rotuloProdutos(13)).toBe('13 produtos')
  })

  test('E07 · texto das ofertas segue o que a loja liga (3 por 2 e Pix), sem percentual inventado', () => {
    expect(textoDasOfertas({ promo3por2: true, descontoPixPct: 5 })).toBe('Leve 3 e pague 2 nos produtos marcados, e 5% off pagando no Pix.')
    expect(textoDasOfertas({ promo3por2: true, descontoPixPct: 0 })).toBe('Leve 3 e pague 2 nos produtos marcados.')
    expect(textoDasOfertas({ promo3por2: false, descontoPixPct: 5 })).toBe('5% off pagando no Pix em todo o site.')
    expect(textoDasOfertas({ promo3por2: false, descontoPixPct: 0 })).toBe('Confira os produtos em oferta nesta loja.')
    expect(textoDasOfertas({ promo3por2: true, descontoPixPct: 2.5 })).toContain('2,5% off')
  })
})
