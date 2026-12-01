import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderApp } from '@testes/unit/utilitarios/render'
import * as rpc from '@/lib/rpc'
import { CHAVES } from '../../_moldura/armazenamento'
import { catalogoExemplo } from '../../_moldura/exemplos-rpc'
import type { ProdutoVitrine } from '../../_moldura/produtos'
import { aplicar, chipsAtivos, contarFiltros, facetas, FILTRO_VAZIO, gravarFiltro, lerFiltro, type Filtro } from '../E04/filtros'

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
afterEach(async () => {
  vi.unstubAllGlobals()
  vi.mocked(rpc.lojaCatalogo).mockImplementation((await import('../../_moldura/exemplos-rpc')).rpcLojaExemplo.lojaCatalogo)
})

function simularCelular() {
  vi.stubGlobal('matchMedia', (consulta: string) => ({ matches: false, media: consulta, addEventListener: () => {}, removeEventListener: () => {} }))
}

/** Sedas do exemplo com tamanho e tipo de papel (como o loja_catalogo passará a devolver), pelo nome do produto. */
function comAtributos() {
  const atributos: Record<string, [string, string]> = {
    'Seda Zomo King Size Brown': ['King Size', 'Brown'],
    'Seda Zomo King Size Rosa': ['King Size', 'Rosa'],
    'OCB King Size Slim Premium': ['KS Slim', 'Branca'],
    'OCB King Size Slim Ultimate': ['KS Slim', 'Branca'],
    'Seda Raw King Size Classic': ['KS Slim', 'Brown'],
    'Seda Raw KS Slim Organic Hemp': ['KS Slim', 'Hemp'],
  }
  vi.mocked(rpc.lojaCatalogo).mockImplementation(async (args) => {
    const linhas = catalogoExemplo(args.p_loja).filter((l) => !args.p_categoria_id || l.categoria_id === args.p_categoria_id)
    return linhas.map((l) => (atributos[l.descricao] ? { ...l, tamanho: atributos[l.descricao][0], tipo_papel: atributos[l.descricao][1] } : l)) as never
  })
}

const grade = () => screen.findByRole('list', { name: 'Produtos' })
const filtrosAtivos = () => screen.findByRole('group', { name: 'Filtros ativos' })
const URL_PREVIA = '/loja/pnz/categoria/sedas?disponivel=1&marca=OCB&marca=Raw&preco=10-30'

describe('E05 · chips dos filtros ativos acima da grade', () => {
  test('E05 · prévia: Disponível na PNZ, OCB, Raw e R$ 10 a R$ 30, com 3 produtos', async () => {
    renderApp(URL_PREVIA)
    const chips = await filtrosAtivos()
    expect(within(chips).getAllByRole('button').map((b) => b.textContent?.trim())).toEqual(['Disponível na PNZ', 'OCB', 'Raw', 'R$ 10 a R$ 30', 'Limpar filtros'])
    expect(within(await grade()).getAllByRole('article')).toHaveLength(3)
    expect(screen.getByText('3 produtos na loja PNZ')).toBeInTheDocument()
  })

  test('E05 · tirar um chip tira só aquela escolha (e a URL acompanha)', async () => {
    const { rotaAtual } = renderApp(URL_PREVIA)
    const chips = await filtrosAtivos()
    fireEvent.click(within(chips).getByRole('button', { name: 'Remover filtro OCB' }))
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/categoria/sedas?disponivel=1&marca=Raw&preco=10-30'))
    expect(within(await grade()).getAllByRole('article')).toHaveLength(2)
    expect(within(await filtrosAtivos()).queryByRole('button', { name: 'Remover filtro OCB' })).toBeNull()
  })

  test('E05 · "Limpar filtros" tira tudo e mantém a ordem escolhida', async () => {
    const { rotaAtual } = renderApp(`${URL_PREVIA}&ordem=menor-preco`)
    fireEvent.click(within(await filtrosAtivos()).getByRole('button', { name: 'Limpar filtros' }))
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/categoria/sedas?ordem=menor-preco'))
    expect(within(await grade()).getAllByRole('article')).toHaveLength(13)
    expect(screen.queryByRole('group', { name: 'Filtros ativos' })).toBeNull()
  })

  test('E05 · com um filtro só aparece o chip, sem "Limpar filtros"', async () => {
    renderApp('/loja/pnz/categoria/sedas?promo=1')
    const chips = await filtrosAtivos()
    expect(within(chips).getAllByRole('button').map((b) => b.textContent?.trim())).toEqual(['Em promoção'])
  })

  test('E05 · sem filtro não aparece a linha de chips', async () => {
    renderApp('/loja/pnz/categoria/sedas')
    await grade()
    expect(screen.queryByRole('group', { name: 'Filtros ativos' })).toBeNull()
  })

  test('E05 · a busca também mostra os chips e mantém o q ao tirar um', async () => {
    const { rotaAtual } = renderApp('/loja/pnz/busca?q=seda&marca=Raw&promo=1')
    const chips = await filtrosAtivos()
    fireEvent.click(within(chips).getByRole('button', { name: 'Remover filtro Raw' }))
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/busca?q=seda&promo=1'))
  })
})

describe('E05 · folha de filtros no celular (chips com contagem)', () => {
  test('E05 · "Filtrar" mostra o número de filtros e abre a folha com chips, chaves e "Ver N produtos"', async () => {
    simularCelular()
    renderApp(URL_PREVIA)
    await grade()
    const botao = screen.getByRole('button', { name: /^Filtrar/ })
    expect(botao).toHaveTextContent('Filtrar')
    expect(within(botao).getByText('4')).toBeInTheDocument()
    fireEvent.click(botao)
    const folha = await screen.findByRole('dialog', { name: 'Filtros' })
    expect(within(folha).getByRole('switch', { name: /Disponível na loja PNZ/ })).toHaveAttribute('aria-checked', 'true')
    expect(within(folha).getByRole('switch', { name: /Em promoção/ })).toHaveAttribute('aria-checked', 'false')
    // marca e preço são chips que ligam e desligam, com a contagem do que mostrariam
    expect(within(folha).getByRole('button', { name: /^OCB/ })).toHaveAttribute('aria-pressed', 'true')
    expect(within(folha).getByRole('button', { name: /^Raw/ })).toHaveAttribute('aria-pressed', 'true')
    expect(within(folha).getByRole('button', { name: /^Zomo/ })).toHaveAttribute('aria-pressed', 'false')
    expect(within(folha).getByRole('button', { name: /^R\$ 10 a R\$ 30/ })).toHaveAttribute('aria-pressed', 'true')
    expect(within(folha).queryByRole('checkbox')).toBeNull()
    expect(within(folha).getByRole('button', { name: 'Ver 3 produtos' })).toBeInTheDocument()
    expect(within(folha).getByRole('button', { name: 'Limpar tudo' })).toBeInTheDocument()
  })

  test('E05 · tocar num chip de marca filtra na hora e o botão do pé acompanha', async () => {
    simularCelular()
    const { rotaAtual } = renderApp('/loja/pnz/categoria/sedas')
    await grade()
    fireEvent.click(screen.getByRole('button', { name: /^Filtrar/ }))
    const folha = await screen.findByRole('dialog', { name: 'Filtros' })
    fireEvent.click(within(folha).getByRole('button', { name: /^OCB/ }))
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/categoria/sedas?marca=OCB'))
    expect(await within(folha).findByRole('button', { name: 'Ver 2 produtos' })).toBeInTheDocument()
    // tocar de novo tira
    fireEvent.click(within(folha).getByRole('button', { name: /^OCB/ }))
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/categoria/sedas'))
    expect(within(folha).queryByRole('button', { name: 'Limpar tudo' })).toBeNull()
  })

  test('E05 · preço é de uma faixa só; tocar na ligada desliga; "Limpar tudo" zera', async () => {
    simularCelular()
    const { rotaAtual } = renderApp('/loja/pnz/categoria/sedas')
    await grade()
    fireEvent.click(screen.getByRole('button', { name: /^Filtrar/ }))
    const folha = await screen.findByRole('dialog', { name: 'Filtros' })
    fireEvent.click(within(folha).getByRole('button', { name: /^Até R\$ 10/ }))
    await waitFor(() => expect(rotaAtual()).toContain('preco=ate-10'))
    fireEvent.click(within(folha).getByRole('button', { name: /^R\$ 10 a R\$ 30/ }))
    await waitFor(() => expect(rotaAtual()).toContain('preco=10-30'))
    expect(within(folha).getByRole('button', { name: /^Até R\$ 10/ })).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(within(folha).getByRole('button', { name: 'Limpar tudo' }))
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/categoria/sedas'))
  })

  test('E05 · chip sem produto fica apagado e não clica', async () => {
    simularCelular()
    renderApp('/loja/pnz/categoria/sedas?marca=OCB')
    await grade()
    fireEvent.click(screen.getByRole('button', { name: /^Filtrar/ }))
    const folha = await screen.findByRole('dialog', { name: 'Filtros' })
    // com a marca OCB ligada, "Acima de R$ 100" não mostra nada
    expect(within(folha).getByRole('button', { name: /^Acima de R\$ 100/ })).toBeDisabled()
  })

  test('E05 · Esc fecha a folha e o foco volta ao botão Filtrar', async () => {
    simularCelular()
    renderApp('/loja/pnz/categoria/sedas')
    await grade()
    const botao = screen.getByRole('button', { name: /^Filtrar/ })
    botao.focus()
    fireEvent.click(botao)
    const folha = await screen.findByRole('dialog', { name: 'Filtros' })
    fireEvent.keyDown(folha, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Filtros' })).toBeNull())
    expect(botao).toHaveFocus()
  })
})

describe('E05 · tamanho e tipo de papel (quando o catálogo traz)', () => {
  test('E05 · sem esses campos no catálogo, os grupos Tamanho e Tipo de papel não aparecem', async () => {
    renderApp('/loja/pnz/categoria/sedas')
    await grade()
    expect(screen.queryByRole('group', { name: 'Tamanho' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Tipo de papel' })).toBeNull()
    expect(screen.getByRole('group', { name: 'Marca' })).toBeInTheDocument()
  })

  test('E05 · sem esses campos no catálogo, ?tamanho= e ?papel= da URL não esvaziam a lista nem criam chip', async () => {
    renderApp('/loja/pnz/categoria/sedas?tamanho=KS%20Slim&papel=Brown')
    expect(within(await grade()).getAllByRole('article')).toHaveLength(13)
    expect(screen.queryByRole('group', { name: 'Filtros ativos' })).toBeNull()
  })

  test('E05 · com os campos: grupos com contagem, filtro por tamanho e chip "Papel Brown"', async () => {
    comAtributos()
    const { rotaAtual } = renderApp('/loja/pnz/categoria/sedas')
    await grade()
    const tamanho = await screen.findByRole('group', { name: 'Tamanho' })
    expect(within(tamanho).getByRole('checkbox', { name: /KS Slim/ }).closest('label')).toHaveTextContent('4')
    expect(within(tamanho).getByRole('checkbox', { name: /King Size/ }).closest('label')).toHaveTextContent('2')
    fireEvent.click(within(tamanho).getByRole('checkbox', { name: /KS Slim/ }))
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/categoria/sedas?tamanho=KS+Slim'))
    expect(within(await grade()).getAllByRole('article')).toHaveLength(4)
    const papel = screen.getByRole('group', { name: 'Tipo de papel' })
    // as contagens do papel já levam em conta o tamanho escolhido
    expect(within(papel).getByRole('checkbox', { name: /Brown/ }).closest('label')).toHaveTextContent('1')
    expect(within(papel).getByRole('checkbox', { name: /Rosa/ })).toBeDisabled()
    fireEvent.click(within(papel).getByRole('checkbox', { name: /Brown/ }))
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/categoria/sedas?tamanho=KS+Slim&papel=Brown'))
    const chips = await filtrosAtivos()
    expect(within(chips).getAllByRole('button').map((b) => b.textContent?.trim())).toEqual(['KS Slim', 'Papel Brown', 'Limpar filtros'])
    expect(within(await grade()).getAllByRole('article')).toHaveLength(1)
  })
})

describe('E05 · regras dos filtros', () => {
  const p = (id: string, extra: Partial<ProdutoVitrine> = {}): ProdutoVitrine => ({
    id,
    nome: id,
    marca: 'Raw',
    categoriaId: null,
    categoria: null,
    preco: 10,
    precoPix: 10,
    disponivel: 3,
    destaque: false,
    promo3por2: false,
    ...extra,
  })
  const lista = [
    p('a', { tamanho: 'KS Slim', papel: 'Brown' }),
    p('b', { tamanho: 'KS Slim', papel: 'Hemp' }),
    p('c', { tamanho: 'King Size', papel: 'Brown' }),
    p('d'), // sem tamanho nem papel no cadastro
  ]

  test('E05 · tamanho e papel vão e voltam pela URL, na ordem, sem repetir', () => {
    const f = { ...FILTRO_VAZIO, tamanhos: ['KS Slim', 'King Size'], papeis: ['Brown'] }
    const params = gravarFiltro(new URLSearchParams('q=seda'), f)
    expect(params.toString()).toBe('q=seda&tamanho=KS+Slim&tamanho=King+Size&papel=Brown')
    expect(lerFiltro(params, true)).toEqual({ ...f, tamanhos: ['KS Slim', 'King Size'] })
    expect(lerFiltro(new URLSearchParams('tamanho=A&tamanho=A&papel='), true)).toMatchObject({ tamanhos: ['A'], papeis: [] })
    // sem os campos no catálogo, tamanho e papel da URL são ignorados
    expect(lerFiltro(params)).toEqual({ ...FILTRO_VAZIO })
    expect(lerFiltro(new URLSearchParams('tamanho=A&papel=B&marca=Raw'))).toEqual({ ...FILTRO_VAZIO, marcas: ['Raw'] })
  })

  test('E05 · filtrar por tamanho e papel (E: papel dentro do tamanho); produto sem o campo sai', () => {
    expect(aplicar(lista, { ...FILTRO_VAZIO, tamanhos: ['KS Slim'] }).map((x) => x.id)).toEqual(['a', 'b'])
    expect(aplicar(lista, { ...FILTRO_VAZIO, tamanhos: ['KS Slim'], papeis: ['Brown'] }).map((x) => x.id)).toEqual(['a'])
    expect(aplicar(lista, { ...FILTRO_VAZIO, papeis: ['Brown', 'Hemp'] }).map((x) => x.id)).toEqual(['a', 'b', 'c'])
  })

  test('E05 · contagens: cada grupo ignora a própria escolha e respeita as dos outros', () => {
    const f = { ...FILTRO_VAZIO, tamanhos: ['KS Slim'] }
    const c = facetas(lista, f)
    expect(c.tamanhos).toEqual([
      { nome: 'King Size', n: 1 },
      { nome: 'KS Slim', n: 2 },
    ])
    expect(c.papeis).toEqual([
      { nome: 'Brown', n: 1 },
      { nome: 'Hemp', n: 1 },
    ])
  })

  test('E05 · grupo com uma opção só some (como no site de hoje), a menos que ela esteja marcada', () => {
    const umSo = [p('a', { tamanho: 'KS Slim' }), p('b', { tamanho: 'KS Slim' })]
    expect(facetas(umSo, FILTRO_VAZIO).tamanhos).toEqual([])
    expect(facetas(umSo, { ...FILTRO_VAZIO, tamanhos: ['KS Slim'] }).tamanhos).toEqual([{ nome: 'KS Slim', n: 2 }])
    expect(facetas([p('a'), p('b')], FILTRO_VAZIO)).toMatchObject({ tamanhos: [], papeis: [] })
  })

  test('E05 · chips ativos: um por escolha, com o rótulo da prévia, e cada um tira só a sua', () => {
    const f = { ...FILTRO_VAZIO, disponivel: true, promo: true, marcas: ['OCB', 'Raw'], preco: '10-30' as const, tamanhos: ['KS Slim'], papeis: ['Brown'], ordem: 'nome' as const }
    const chips = chipsAtivos(f, 'PNZ')
    expect(chips.map((c) => c.rotulo)).toEqual(['Disponível na PNZ', 'Em promoção', 'OCB', 'Raw', 'R$ 10 a R$ 30', 'KS Slim', 'Papel Brown'])
    expect(chips).toHaveLength(contarFiltros(f))
    const semOcb = chips[2].remover(f)
    expect(semOcb.marcas).toEqual(['Raw'])
    expect(semOcb).toMatchObject({ disponivel: true, promo: true, preco: '10-30', ordem: 'nome' })
    expect(chips[4].remover(f).preco).toBeNull()
    expect(chips.reduce<Filtro>((acc, c) => c.remover(acc), f)).toEqual({ ...FILTRO_VAZIO, ordem: 'nome' })
    expect(chipsAtivos(FILTRO_VAZIO, 'PNZ')).toEqual([])
  })
})
