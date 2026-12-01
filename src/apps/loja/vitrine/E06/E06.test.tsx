import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderApp } from '@testes/unit/utilitarios/render'
import * as rpc from '@/lib/rpc'
import { CHAVES } from '../../_moldura/armazenamento'
import { CHAVE_BUSCAS_RECENTES, lerBuscasRecentes, registrarBusca } from './recentes'

// renderApp carrega as telas sob demanda (lazy); com a suíte inteira rodando, 1 s de espera não basta
configure({ asyncUtilTimeout: 5000 })

// leituras públicas da loja com os dados de exemplo; lojaCatalogo pode ser trocada por teste
vi.mock('@/lib/rpc', async (original) => {
  const exemplos = (await import('../../_moldura/exemplos-rpc')).rpcLojaExemplo
  return { ...(await original<Record<string, unknown>>()), ...exemplos, lojaCatalogo: vi.fn(exemplos.lojaCatalogo) }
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

const campo = () => screen.findByRole('searchbox', { name: 'Buscar produtos' })
const painel = () => screen.findByRole('region', { name: 'Sugestões de busca' })
const digitar = async (texto: string) => {
  const c = await campo()
  fireEvent.focus(c)
  fireEvent.change(c, { target: { value: texto } })
  return c
}

describe('E06 · Busca com sugestões', () => {
  test('E06 · campo vazio: "Mais procurados" e, depois de buscar, "Buscas recentes"', async () => {
    renderApp('/loja/pnz/x')
    fireEvent.focus(await campo())
    const p = await painel()
    expect(within(p).queryByRole('region', { name: 'Buscas recentes' })).toBeNull()
    const populares = within(p).getByRole('region', { name: 'Mais procurados' })
    expect(within(populares).getAllByRole('link').map((a) => a.textContent)).toEqual(['Raw', 'OCB', 'Zomo', 'Isqueiro', 'Tattoo Supply', 'Piteira de vidro', 'Caixa de seda', 'Kit presente'])
    expect(within(populares).getByRole('link', { name: 'Raw' })).toHaveAttribute('href', '/loja/pnz/busca?q=Raw')
    expect(await campo()).toHaveAttribute('aria-expanded', 'true')
  })

  test('E06 · buscas recentes: as 5 últimas, sem repetir, e "Limpar" apaga', async () => {
    for (const t of ['seda', 'raw', 'zomo', 'Seda', 'ocb', 'kit', 'vinho']) registrarBusca(t)
    expect(lerBuscasRecentes()).toEqual(['vinho', 'kit', 'ocb', 'Seda', 'zomo']) // "seda" e "Seda" são a mesma busca; 5 no máximo
    renderApp('/loja/pnz/x')
    fireEvent.focus(await campo())
    const recentes = within(await painel()).getByRole('region', { name: 'Buscas recentes' })
    expect(within(recentes).getAllByRole('link').map((a) => a.textContent)).toEqual(['vinho', 'kit', 'ocb', 'Seda', 'zomo'])
    fireEvent.click(within(recentes).getByRole('button', { name: 'Limpar' }))
    expect(within(await painel()).queryByRole('region', { name: 'Buscas recentes' })).toBeNull()
    expect(JSON.parse(localStorage.getItem(CHAVE_BUSCAS_RECENTES)!)).toEqual([])
  })

  test('E06 · "seda": categorias com resultado, 6 produtos com destaque, preço e "Ver todos os 18 resultados"', async () => {
    renderApp('/loja/pnz/x')
    await digitar('seda')
    const p = await painel()
    const cats = await within(p).findByRole('region', { name: 'Categorias' })
    expect(within(cats).getByRole('link', { name: /Sedas\s*13/ })).toHaveAttribute('href', '/loja/pnz/categoria/sedas')
    expect(within(cats).getByRole('link', { name: /Atacado\s*4/ })).toHaveAttribute('href', '/loja/pnz/categoria/atacado')
    expect(within(cats).getAllByRole('link')).toHaveLength(2)

    const produtos = within(p).getByRole('region', { name: 'Produtos' })
    const linhas = within(produtos).getAllByRole('link')
    expect(linhas).toHaveLength(6)
    expect(linhas[0]).toHaveTextContent('Seda Zomo King Size Brown')
    expect(linhas[0]).toHaveTextContent('Sedas · Zomo')
    expect(linhas[0]).toHaveTextContent('R$ 5,00')
    expect(linhas[0].querySelector('mark')).toHaveTextContent('Seda')
    expect(within(p).getByRole('link', { name: /Ver todos os 18 resultados para “seda”/ })).toHaveAttribute('href', '/loja/pnz/busca?q=seda')
    expect(within(p).getByRole('status')).toHaveTextContent('18 resultados para seda')
  })

  test('E06 · produto esgotado na loja mostra "Esgotado" no lugar do preço (vinhos da PNZ)', async () => {
    renderApp('/loja/pnz/x')
    await digitar('vinho')
    const linhas = within(await within(await painel()).findByRole('region', { name: 'Produtos' })).getAllByRole('link')
    expect(linhas).toHaveLength(2)
    for (const l of linhas) {
      expect(l).toHaveTextContent('Esgotado')
      expect(l).not.toHaveTextContent('R$')
    }
  })

  test('E06 · erro de digitação: "Mostrando resultados para seda"', async () => {
    renderApp('/loja/pnz/x')
    await digitar('sedda')
    const p = await painel()
    const aviso = await within(p).findByText(/Mostrando resultados para/)
    expect(within(aviso).getByRole('link', { name: 'seda' })).toHaveAttribute('href', '/loja/pnz/busca?q=seda')
  })

  test('E06 · sem resultado: aviso e buscas para tentar', async () => {
    renderApp('/loja/pnz/x')
    await digitar('xilofone')
    const p = await painel()
    expect((await within(p).findByText('“xilofone”')).parentElement).toHaveTextContent('Nenhum produto encontrado para “xilofone”.')
    expect(within(p).getAllByRole('link').map((a) => a.textContent)).toEqual(['Raw', 'OCB', 'Zomo', 'Isqueiro', 'Tattoo Supply', 'Piteira de vidro'])
    expect(within(p).queryByRole('link', { name: /Ver todos/ })).toBeNull()
  })

  test('E06 · produto leva à busca pelo nome dele e fecha as sugestões', async () => {
    const { rotaAtual } = renderApp('/loja/pnz/x')
    await digitar('zippo')
    const link = await within(await painel()).findByRole('link', { name: /Isqueiro Zippo Clássico/ })
    expect(link).toHaveAttribute('href', '/loja/pnz/busca?q=Isqueiro%20Zippo%20Cl%C3%A1ssico')
    fireEvent.click(link)
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/busca?q=Isqueiro%20Zippo%20Cl%C3%A1ssico'))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Sugestões de busca' })).toBeNull())
  })

  test('E06 · setas marcam a opção (aria-activedescendant), Enter abre a marcada e Esc fecha', async () => {
    const { rotaAtual } = renderApp('/loja/pnz/x')
    const c = await digitar('seda')
    const p = await painel()
    await within(p).findByRole('region', { name: 'Produtos' })
    fireEvent.keyDown(c, { key: 'ArrowDown' })
    const primeira = document.getElementById(c.getAttribute('aria-activedescendant')!)!
    expect(primeira).toHaveAttribute('href', '/loja/pnz/categoria/sedas') // a primeira opção é a primeira categoria
    expect(primeira).toHaveAttribute('data-ativo')
    fireEvent.keyDown(c, { key: 'ArrowUp' }) // do começo volta ao fim: "Ver todos"
    expect(document.getElementById(c.getAttribute('aria-activedescendant')!)).toHaveAttribute('href', '/loja/pnz/busca?q=seda')
    fireEvent.keyDown(c, { key: 'ArrowDown' }) // e dá a volta
    expect(c.getAttribute('aria-activedescendant')).toBe(primeira.id)
    fireEvent.keyDown(c, { key: 'Enter' })
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/categoria/sedas'))
  })

  test('E06 · Esc fecha as sugestões', async () => {
    renderApp('/loja/pnz/x')
    const c = await digitar('seda')
    await painel()
    fireEvent.keyDown(c, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Sugestões de busca' })).toBeNull())
    expect(c).toHaveAttribute('aria-expanded', 'false')
  })

  test('E06 · Enter sem opção marcada busca o texto do campo (o campo do topo faz isso)', async () => {
    const { rotaAtual } = renderApp('/loja/pnz/x')
    const c = await digitar('seda zomo')
    fireEvent.keyDown(c, { key: 'Enter' })
    fireEvent.submit(c.closest('form')!)
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/busca?q=seda%20zomo'))
  })

  test('E06 · a lista de produtos falha: mensagem, "Tentar de novo" e busca pelo texto', async () => {
    vi.mocked(rpc.lojaCatalogo).mockRejectedValueOnce(new Error('sem rede'))
    renderApp('/loja/pnz/x')
    await digitar('seda')
    const alerta = await within(await painel()).findByRole('alert')
    expect(alerta).toHaveTextContent('Não foi possível carregar as sugestões')
    expect(within(alerta).getByRole('link', { name: 'Buscar “seda”' })).toHaveAttribute('href', '/loja/pnz/busca?q=seda')
    fireEvent.click(within(alerta).getByRole('button', { name: 'Tentar de novo' }))
    expect(await within(await painel()).findByRole('link', { name: /Ver todos os 18 resultados/ })).toBeInTheDocument()
  })

  test('E06 · pede o catálogo todo da loja (até 1000) uma vez ao abrir', async () => {
    vi.mocked(rpc.lojaCatalogo).mockClear()
    renderApp('/loja/pnz/x')
    await digitar('s')
    await digitar('se')
    await digitar('seda')
    await within(await painel()).findByRole('link', { name: /Ver todos/ })
    expect(vi.mocked(rpc.lojaCatalogo).mock.calls.filter(([a]) => (a as { p_limite?: number }).p_limite === 1000)).toHaveLength(1)
  })

  test('E06 · página de resultado grava a busca, usa as mesmas regras e avisa da correção', async () => {
    renderApp('/loja/pnz/busca?q=sedda')
    expect(await screen.findByRole('heading', { level: 1, name: /Resultado para sedda/i })).toBeInTheDocument()
    expect(await screen.findByText('18 produtos na loja PNZ')).toBeInTheDocument()
    const aviso = screen.getByText(/Mostrando resultados para/)
    expect(within(aviso).getByRole('link', { name: 'seda' })).toHaveAttribute('href', '/loja/pnz/busca?q=seda')
    expect(lerBuscasRecentes()).toEqual(['sedda'])
  })

  test('E06 · celular: "Buscar" abre a tela de busca; 5 produtos e o botão "Ver os 18 resultados"', async () => {
    simularCelular()
    renderApp('/loja/pnz/x')
    fireEvent.click(within(await screen.findByRole('banner')).getByRole('button', { name: 'Buscar' }))
    const c = await campo()
    expect(c).toHaveAttribute('aria-expanded', 'true')
    expect(within(await painel()).getByRole('region', { name: 'Mais procurados' })).toBeInTheDocument()
    fireEvent.change(c, { target: { value: 'seda' } })
    const p = await painel()
    const linhas = within(await within(p).findByRole('region', { name: 'Produtos' })).getAllByRole('link')
    expect(linhas).toHaveLength(5)
    expect(within(p).getByRole('link', { name: 'Ver os 18 resultados' })).toHaveAttribute('href', '/loja/pnz/busca?q=seda')
    fireEvent.click(screen.getByRole('button', { name: 'Fechar a busca' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Sugestões de busca' })).toBeNull())
  })
  test('E06 · o "x" dentro do campo limpa o texto e deixa o foco no campo', async () => {
    renderApp('/loja/pnz/x')
    const c = await digitar('seda')
    expect(c.closest('form')!.querySelector('button[aria-label="Limpar a busca"]')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Limpar a busca' }))
    expect(c).toHaveValue('')
    expect(c).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Limpar a busca' })).toBeNull()
    expect(within(await painel()).getByRole('region', { name: 'Mais procurados' })).toBeInTheDocument()
  })

  test('E06 · celular com a busca aberta: a faixa de avisos some e volta ao fechar', async () => {
    simularCelular()
    renderApp('/loja/pnz/x')
    const banner = await screen.findByRole('banner')
    expect(screen.getByRole('region', { name: 'Avisos da loja' })).toBeInTheDocument()
    fireEvent.click(within(banner).getByRole('button', { name: 'Buscar' }))
    await painel()
    expect(screen.queryByRole('region', { name: 'Avisos da loja' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar a busca' }))
    expect(await screen.findByRole('region', { name: 'Avisos da loja' })).toBeInTheDocument()
  })
})
