import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderApp } from '@testes/unit/utilitarios/render'
import * as rpc from '@/lib/rpc'
import { CHAVES } from '../../_moldura/armazenamento'
import { limparCacheCatalogo } from './catalogo'
import { lerBuscasRecentes, registrarBusca } from './recentes'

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
  limparCacheCatalogo()
})
afterEach(() => vi.unstubAllGlobals())

function simularCelular() {
  vi.stubGlobal('matchMedia', (consulta: string) => ({ matches: false, media: consulta, addEventListener: () => {}, removeEventListener: () => {} }))
}

const campo = () => screen.findByRole('combobox', { name: 'Buscar produtos' })
const caixa = () => screen.findByRole('region', { name: 'Sugestões de busca' })
const lista = async () => within(await caixa()).findByRole('listbox')
const digitar = async (texto: string) => {
  const c = await campo()
  fireEvent.focus(c)
  fireEvent.change(c, { target: { value: texto } })
  return c
}

describe('E06 · Busca com sugestões', () => {
  test('E06 · o campo é um combobox ligado ao listbox das sugestões', async () => {
    renderApp('/loja/pnz/x')
    const c = await campo()
    expect(c).toHaveAttribute('aria-autocomplete', 'list')
    expect(c).toHaveAttribute('aria-haspopup', 'listbox')
    expect(c).toHaveAttribute('aria-expanded', 'false')
    fireEvent.focus(c)
    const l = await lista()
    expect(c).toHaveAttribute('aria-expanded', 'true')
    expect(c).toHaveAttribute('aria-controls', l.id)
    expect(l).toHaveAttribute('role', 'listbox')
  })

  test('E06 · campo vazio: "Mais procurados" (sem recentes enquanto ninguém digitou e enviou)', async () => {
    renderApp('/loja/pnz/x')
    fireEvent.focus(await campo())
    const l = await lista()
    expect(within(l).queryByRole('group', { name: 'Buscas recentes' })).toBeNull()
    const populares = within(l).getByRole('group', { name: 'Mais procurados' })
    expect(within(populares).getAllByRole('option').map((a) => a.textContent)).toEqual(['Raw', 'OCB', 'Zomo', 'Isqueiro', 'Tattoo Supply', 'Piteira de vidro', 'Caixa de seda', 'Kit presente'])
    expect(within(populares).getByRole('option', { name: 'Raw' })).toHaveAttribute('href', '/loja/pnz/busca?q=Raw')
  })

  test('E06 · buscas recentes: as 5 últimas, sem repetir, e "Limpar" apaga', async () => {
    for (const t of ['seda', 'raw', 'zomo', 'Seda', 'ocb', 'kit', 'vinho']) registrarBusca(t)
    expect(lerBuscasRecentes()).toEqual(['vinho', 'kit', 'ocb', 'Seda', 'zomo']) // "seda" e "Seda" são a mesma busca; 5 no máximo
    renderApp('/loja/pnz/x')
    fireEvent.focus(await campo())
    const recentes = within(await lista()).getByRole('group', { name: 'Buscas recentes' })
    expect(within(recentes).getAllByRole('option').map((a) => a.textContent)).toEqual(['Limpar', 'vinho', 'kit', 'ocb', 'Seda', 'zomo'])
    fireEvent.click(within(recentes).getByRole('option', { name: 'Limpar buscas recentes' }))
    expect(within(await lista()).queryByRole('group', { name: 'Buscas recentes' })).toBeNull()
    expect(JSON.parse(localStorage.getItem(CHAVES.buscasRecentes)!)).toEqual([])
  })

  test('E06 · "seda": categorias com resultado, 6 produtos com destaque, preço e "Ver todos os 18 resultados"', async () => {
    renderApp('/loja/pnz/x')
    await digitar('seda')
    const l = await lista()
    const cats = await within(l).findByRole('group', { name: 'Categorias' })
    expect(within(cats).getByRole('option', { name: /Sedas\s*13/ })).toHaveAttribute('href', '/loja/pnz/categoria/sedas')
    expect(within(cats).getByRole('option', { name: /Atacado\s*4/ })).toHaveAttribute('href', '/loja/pnz/categoria/atacado')
    expect(within(cats).getAllByRole('option')).toHaveLength(2)

    const produtos = within(l).getByRole('group', { name: 'Produtos' })
    const linhas = within(produtos).getAllByRole('option')
    expect(linhas).toHaveLength(6)
    expect(linhas[0]).toHaveTextContent('Seda Zomo King Size Brown')
    expect(linhas[0]).toHaveTextContent('Sedas · Zomo')
    expect(linhas[0]).toHaveTextContent('R$ 5,00')
    expect(linhas[0].querySelector('mark')).toHaveTextContent('Seda')
    expect(within(l).getByRole('option', { name: /Ver todos os 18 resultados para “seda”/ })).toHaveAttribute('href', '/loja/pnz/busca?q=seda')
    expect(within(await caixa()).getByRole('status')).toHaveTextContent('18 resultados para seda')
  })

  test('E06 · produto esgotado na loja mostra "Esgotado" no lugar do preço (vinhos da PNZ)', async () => {
    renderApp('/loja/pnz/x')
    await digitar('vinho')
    const linhas = within(await within(await lista()).findByRole('group', { name: 'Produtos' })).getAllByRole('option')
    expect(linhas).toHaveLength(2)
    for (const l of linhas) {
      expect(l).toHaveTextContent('Esgotado')
      expect(l).not.toHaveTextContent('R$')
    }
  })

  test('E06 · erro de digitação: "Mostrando resultados para seda"', async () => {
    renderApp('/loja/pnz/x')
    await digitar('sedda')
    const aviso = await within(await lista()).findByRole('option', { name: 'Mostrando resultados para seda' })
    expect(aviso).toHaveAttribute('href', '/loja/pnz/busca?q=seda')
    expect(aviso).toHaveTextContent('seda')
  })

  test('E06 · sem resultado: aviso e buscas para tentar', async () => {
    renderApp('/loja/pnz/x')
    await digitar('xilofone')
    const c = await caixa()
    expect((await within(c).findByText('“xilofone”')).parentElement).toHaveTextContent('Nenhum produto encontrado para “xilofone”.')
    expect(within(await lista()).getAllByRole('option').map((a) => a.textContent)).toEqual(['Raw', 'OCB', 'Zomo', 'Isqueiro', 'Tattoo Supply', 'Piteira de vidro'])
    expect(within(c).queryByRole('option', { name: /Ver todos/ })).toBeNull()
  })

  test('E06 · produto leva à busca pelo nome dele e fecha as sugestões', async () => {
    const { rotaAtual } = renderApp('/loja/pnz/x')
    await digitar('zippo')
    const link = await within(await lista()).findByRole('option', { name: /Isqueiro Zippo Clássico/ })
    expect(link).toHaveAttribute('href', '/loja/pnz/busca?q=Isqueiro%20Zippo%20Cl%C3%A1ssico')
    fireEvent.click(link)
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/busca?q=Isqueiro%20Zippo%20Cl%C3%A1ssico'))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Sugestões de busca' })).toBeNull())
  })

  test('E06 · setas marcam a opção (aria-activedescendant e aria-selected), Enter abre a marcada e Esc fecha', async () => {
    const { rotaAtual } = renderApp('/loja/pnz/x')
    const c = await digitar('seda')
    const l = await lista()
    await within(l).findByRole('group', { name: 'Produtos' })
    fireEvent.keyDown(c, { key: 'ArrowDown' })
    const primeira = document.getElementById(c.getAttribute('aria-activedescendant')!)!
    expect(primeira).toHaveAttribute('href', '/loja/pnz/categoria/sedas') // a primeira opção é a primeira categoria
    expect(primeira).toHaveAttribute('aria-selected', 'true')
    expect(primeira).toHaveAttribute('data-ativo')
    expect(within(l).getAllByRole('option', { selected: true })).toHaveLength(1)
    fireEvent.keyDown(c, { key: 'ArrowUp' }) // do começo volta ao fim: "Ver todos"
    const ultima = document.getElementById(c.getAttribute('aria-activedescendant')!)!
    expect(ultima).toHaveAttribute('href', '/loja/pnz/busca?q=seda')
    expect(primeira).toHaveAttribute('aria-selected', 'false')
    fireEvent.keyDown(c, { key: 'ArrowDown' }) // e dá a volta
    expect(c.getAttribute('aria-activedescendant')).toBe(primeira.id)
    fireEvent.keyDown(c, { key: 'Enter' })
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/categoria/sedas'))
  })

  test('E06 · Esc fecha as sugestões', async () => {
    renderApp('/loja/pnz/x')
    const c = await digitar('seda')
    await caixa()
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
    const alerta = await within(await caixa()).findByRole('alert')
    expect(alerta).toHaveTextContent('Não foi possível carregar as sugestões')
    expect(within(alerta).getByRole('link', { name: 'Buscar “seda”' })).toHaveAttribute('href', '/loja/pnz/busca?q=seda')
    fireEvent.click(within(alerta).getByRole('button', { name: 'Tentar de novo' }))
    expect(await within(await lista()).findByRole('option', { name: /Ver todos os 18 resultados/ })).toBeInTheDocument()
  })

  test('E06 · o "x" dentro do campo limpa o texto e deixa o foco no campo', async () => {
    renderApp('/loja/pnz/x')
    const c = await digitar('seda')
    expect(c.closest('form')!.querySelector('button[aria-label="Limpar a busca"]')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Limpar a busca' }))
    expect(c).toHaveValue('')
    expect(c).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Limpar a busca' })).toBeNull()
    expect(within(await lista()).getByRole('group', { name: 'Mais procurados' })).toBeInTheDocument()
  })

  test('E06 · celular com a busca aberta: a faixa de avisos some e volta ao fechar', async () => {
    simularCelular()
    renderApp('/loja/pnz/x')
    const banner = await screen.findByRole('banner')
    expect(screen.getByRole('region', { name: 'Avisos da loja' })).toBeInTheDocument()
    fireEvent.click(within(banner).getByRole('button', { name: 'Buscar' }))
    await caixa()
    expect(screen.queryByRole('region', { name: 'Avisos da loja' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar a busca' }))
    expect(await screen.findByRole('region', { name: 'Avisos da loja' })).toBeInTheDocument()
  })

  test('E06 · celular: "Buscar" abre a tela de busca; 5 produtos e o botão "Ver os 18 resultados"', async () => {
    simularCelular()
    renderApp('/loja/pnz/x')
    fireEvent.click(within(await screen.findByRole('banner')).getByRole('button', { name: 'Buscar' }))
    const c = await campo()
    expect(c).toHaveAttribute('aria-expanded', 'true')
    expect(within(await lista()).getByRole('group', { name: 'Mais procurados' })).toBeInTheDocument()
    fireEvent.change(c, { target: { value: 'seda' } })
    const l = await lista()
    const linhas = within(await within(l).findByRole('group', { name: 'Produtos' })).getAllByRole('option')
    expect(linhas).toHaveLength(5)
    expect(within(l).getByRole('option', { name: 'Ver os 18 resultados' })).toHaveAttribute('href', '/loja/pnz/busca?q=seda')
    fireEvent.click(screen.getByRole('button', { name: 'Fechar a busca' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Sugestões de busca' })).toBeNull())
  })

  test('E06 · celular: a tela de busca vai até a barra de baixo medida (--loja-base), sem vão fixo de 64 px', async () => {
    simularCelular()
    renderApp('/loja/pnz/x')
    fireEvent.click(within(await screen.findByRole('banner')).getByRole('button', { name: 'Buscar' }))
    const c = await caixa()
    expect((c as HTMLElement).style.bottom).toBe('var(--loja-base, 0px)')
    expect((c.closest('.loja') as HTMLElement).style.getPropertyValue('--loja-base')).toMatch(/^\d+px$/)
    expect(screen.getByRole('navigation', { name: 'Navegação da loja' })).toHaveAttribute('data-loja-barra')
  })
})

describe('E06 · quando a busca entra nas recentes', () => {
  test('E06 · Enter no campo (busca digitada) grava; abrir o link de busca ou escolher uma sugestão, não', async () => {
    const { rotaAtual } = renderApp('/loja/pnz/x')
    const c = await digitar('seda zomo')
    fireEvent.submit(c.closest('form')!)
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/busca?q=seda%20zomo'))
    expect(lerBuscasRecentes()).toEqual(['seda zomo'])
  })

  test('E06 · "Ver todos os N resultados" grava o texto digitado', async () => {
    const { rotaAtual } = renderApp('/loja/pnz/x')
    await digitar('kit')
    fireEvent.click(await within(await lista()).findByRole('option', { name: /Ver todos os 2 resultados para “kit”/ }))
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/busca?q=kit'))
    expect(lerBuscasRecentes()).toEqual(['kit'])
  })

  test('E06 · produto, categoria, "Mais procurados" e correção não gravam nada', async () => {
    const { rotaAtual } = renderApp('/loja/pnz/x')
    await digitar('zippo')
    fireEvent.click(await within(await lista()).findByRole('option', { name: /Isqueiro Zippo Clássico/ }))
    await waitFor(() => expect(rotaAtual()).toContain('/loja/pnz/busca?q=Isqueiro'))
    expect(lerBuscasRecentes()).toEqual([])

    fireEvent.focus(await campo())
    fireEvent.change(await campo(), { target: { value: '' } })
    fireEvent.click(await within(await lista()).findByRole('option', { name: 'OCB' }))
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/busca?q=OCB'))
    expect(lerBuscasRecentes()).toEqual([])
  })

  test('E06 · a página de resultado aberta por link não grava a busca', async () => {
    renderApp('/loja/pnz/busca?q=sedda')
    expect(await screen.findByRole('heading', { level: 1, name: /Resultado para sedda/i })).toBeInTheDocument()
    expect(lerBuscasRecentes()).toEqual([])
  })

  test('E06 · a chave das recentes está registrada em CHAVES', () => {
    expect(CHAVES.buscasRecentes).toBe('smokehouse.loja.buscas-recentes')
    registrarBusca('raw')
    expect(JSON.parse(localStorage.getItem(CHAVES.buscasRecentes)!)).toEqual(['raw'])
  })
})

describe('E06 · página de resultado e cache do catálogo', () => {
  test('E06 · página de resultado usa as mesmas regras e avisa da correção', async () => {
    renderApp('/loja/pnz/busca?q=sedda')
    expect(await screen.findByRole('heading', { level: 1, name: /Resultado para sedda/i })).toBeInTheDocument()
    expect(await screen.findByText('18 produtos na loja PNZ')).toBeInTheDocument()
    const aviso = screen.getByText(/Mostrando resultados para/)
    expect(within(aviso).getByRole('link', { name: 'seda' })).toHaveAttribute('href', '/loja/pnz/busca?q=seda')
  })

  test('E06 · sugestões e página de resultado dividem o mesmo catálogo: uma consulta só', async () => {
    vi.mocked(rpc.lojaCatalogo).mockClear()
    const { rotaAtual } = renderApp('/loja/pnz/x')
    const c = await digitar('seda')
    await within(await lista()).findByRole('option', { name: /Ver todos/ })
    fireEvent.submit(c.closest('form')!)
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/busca?q=seda'))
    expect(await screen.findByText('18 produtos na loja PNZ')).toBeInTheDocument()
    expect(vi.mocked(rpc.lojaCatalogo).mock.calls.filter(([a]) => (a as { p_limite?: number }).p_limite === 1000)).toHaveLength(1)
  })

  test('E06 · abrir a busca de novo reaproveita o catálogo em cache', async () => {
    vi.mocked(rpc.lojaCatalogo).mockClear()
    renderApp('/loja/pnz/x')
    const c = await digitar('seda')
    await within(await lista()).findByRole('option', { name: /Ver todos/ })
    fireEvent.keyDown(c, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Sugestões de busca' })).toBeNull())
    fireEvent.change(c, { target: { value: 'zomo' } })
    fireEvent.focus(c)
    // nada de "carregando": o catálogo já está na memória
    expect(await within(await lista()).findByRole('option', { name: /Ver todos/ })).toBeInTheDocument()
    expect(vi.mocked(rpc.lojaCatalogo)).toHaveBeenCalledTimes(1)
  })
})
