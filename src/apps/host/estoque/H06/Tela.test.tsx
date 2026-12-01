import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import { CONTAGENS_EXEMPLO, FRENTE_EXEMPLO, FUNDO_EXEMPLO } from './exemplo'
import * as dados from './dados'
import Tela from './Tela'

vi.mock('./dados', () => ({ listar: vi.fn(), contar: vi.fn(), assinarSaldos: vi.fn() }))
vi.mock('../H08/caminho', () => ({
  urlProduto: (id: string, local?: string) => `/host/estoque/produtos/${id}${local ? `?local=${local}` : ''}`,
  urlDaTela: (codigo: string, busca?: Record<string, string | undefined>) => {
    if (codigo !== 'H09') return null
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(busca ?? {})) if (v) q.set(k, v)
    return `/host/estoque/movimento?${q}`
  },
}))

const m = vi.mocked(dados)
let avisarMudanca: () => void = () => {}

function abrir(url = '/host/estoque') {
  return renderComRoteador(<Tela />, {
    url,
    caminho: '/host/estoque',
    rotas: [
      { path: '/host/estoque/produtos/:id', element: <p>Cadastro do produto</p> },
      { path: '/host/estoque/movimento', element: <p>Entrada e saída</p> },
    ],
  })
}

beforeEach(() => {
  definirSessaoTeste({ perfil: 'gerente', permissoes: ['host.acessar', 'estoque.ver', 'produtos.editar', 'estoque.entrada', 'estoque.saida', 'estoque.transferir'] })
  m.listar.mockImplementation(async (_l, local, filtro, busca) => {
    let linhas = local === 'fundo' ? FUNDO_EXEMPLO : FRENTE_EXEMPLO
    if (filtro === 'repor') linhas = linhas.filter((x) => x.situacao === 'repor')
    if (filtro === 'inativos') linhas = linhas.filter((x) => !x.ativo)
    if (busca) linhas = linhas.filter((x) => x.descricao.toLowerCase().includes(busca.toLowerCase()) || x.codigo_barras.startsWith(busca))
    return structuredClone(linhas)
  })
  m.contar.mockImplementation(async (_l, local) => ({ ...CONTAGENS_EXEMPLO[local] }))
  m.assinarSaldos.mockImplementation((_l, fn) => {
    avisarMudanca = fn
    return () => {}
  })
})
afterEach(() => vi.clearAllMocks())

describe('H06 · Estoque', () => {
  test('ES-01 · abas Frente de loja e Fundo de loja, sem aba "Todos"', async () => {
    abrir()
    await screen.findByText('Seda Zomo King Size Brown')
    const abas = screen.getAllByRole('tab').map((t) => t.textContent)
    expect(abas.some((t) => t?.startsWith('Frente de loja'))).toBe(true)
    expect(abas.some((t) => t?.startsWith('Fundo de loja'))).toBe(true)
    expect(abas.some((t) => t?.startsWith('Todos'))).toBe(false)
    expect(screen.getByTestId('h06-resumo')).toHaveTextContent('Frente de loja · 412 produtos · 14 abaixo do mínimo')
  })

  test('ES-01 · cada aba mostra só a quantidade daquele local (Frente 42/20, Fundo 120/40)', async () => {
    abrir()
    const linhaFrente = (await screen.findByText('Seda Zomo King Size Brown')).closest('[role="row"]') as HTMLElement
    expect(within(linhaFrente).getByText('42/20')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Frente/mín.' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Fundo de loja/ }))
    await waitFor(() => expect(m.listar).toHaveBeenLastCalledWith('loja-pnz', 'fundo', 'todos', ''))
    const linhaFundo = (await screen.findByText('120/40')).closest('[role="row"]') as HTMLElement
    expect(within(linhaFundo).getByText('Seda Zomo King Size Brown')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Fundo/mín.' })).toBeInTheDocument()
    expect(screen.queryByText('42/20')).toBeNull()
  })

  test('ES-01 · colunas código, produto (categoria e EAN), custo, venda, margem, estoque/mín., cadastro e situação', async () => {
    abrir()
    const linha = (await screen.findByText('Isqueiro Clipper Largo Estampado')).closest('[role="row"]') as HTMLElement
    const cab = screen.getAllByRole('columnheader').map((c) => c.textContent)
    expect(cab).toEqual(['Código', 'Produto', 'Custo', 'Venda', 'Margem', 'Frente/mín.', 'Cadastro', 'Situação'])
    for (const t of ['002210', 'Isqueiros · 7891234100016', '7,70', '14,00', '45%', '22/10', '12/03/2025', 'Normal']) {
      expect(within(linha).getByText(t)).toBeInTheDocument()
    }
  })

  test('ES-01 · situação Normal, Repor e Inativo; zero na frente fica vermelho', async () => {
    abrir()
    await screen.findByText('Seda Zomo King Size Brown')
    expect(screen.getAllByText('Repor').length).toBeGreaterThan(0)
    expect(screen.getByText('Inativo')).toBeInTheDocument()
    expect(screen.getByText('0/10')).toHaveClass('text-erro')
  })

  test('ES-01 · filtros com contagem: Todos 412, Para repor 14, Inativos 6; Para repor lista só os abaixo do mínimo', async () => {
    abrir()
    await screen.findByText('Seda Zomo King Size Brown')
    expect(screen.getByRole('radio', { name: /Todos.*412/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /Para repor.*14/ }))
    await waitFor(() => expect(m.listar).toHaveBeenLastCalledWith('loja-pnz', 'frente', 'repor', ''))
    await waitFor(() => expect(screen.queryByText('Seda Zomo King Size Brown')).toBeNull())
    expect(screen.getByText('Seda Zomo King Size Rosa')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Inativos.*6/ })).toBeInTheDocument()
  })

  test('ES-01 · busca por código, EAN, referência ou descrição vai ao banco com o texto', async () => {
    abrir()
    await screen.findByText('Seda Zomo King Size Brown')
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar no estoque' }), { target: { value: '7891234' } })
    await waitFor(() => expect(m.listar).toHaveBeenLastCalledWith('loja-pnz', 'frente', 'todos', '7891234'))
    await waitFor(() => expect(screen.queryByText('Seda Zomo King Size Brown')).toBeNull())
    expect(screen.getByText('Isqueiro Clipper Largo Estampado')).toBeInTheDocument()
  })

  test('ES-01 · Enter na linha abre o cadastro (H08) com o local aberto', async () => {
    const { rotaAtual } = abrir('/host/estoque?local=fundo')
    const grade = await screen.findByRole('grid')
    await screen.findByText('120/40')
    grade.focus()
    fireEvent.keyDown(grade, { key: 'ArrowDown' })
    fireEvent.keyDown(grade, { key: 'Enter' })
    expect(await screen.findByText('Cadastro do produto')).toBeInTheDocument()
    expect(rotaAtual()).toBe('/host/estoque/produtos/prod-6264?local=fundo')
  })

  test('ES-01 · Entrada parte do estoque aberto e leva o produto selecionado', async () => {
    const { rotaAtual } = abrir('/host/estoque?local=fundo')
    const linha = (await screen.findByText('120/40')).closest('[role="row"]') as HTMLElement
    fireEvent.click(linha)
    fireEvent.click(screen.getByRole('button', { name: 'Entrada' }))
    await screen.findByText('Entrada e saída')
    expect(rotaAtual()).toBe('/host/estoque/movimento?tipo=entrada&local=fundo&produto=prod-6264')
  })

  test('ES-01 · saldo que muda em outro terminal relê a lista', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      abrir()
      await screen.findByText('Seda Zomo King Size Brown')
      const antes = m.listar.mock.calls.length
      act(() => avisarMudanca())
      await act(async () => void (await vi.advanceTimersByTimeAsync(500)))
      expect(m.listar.mock.calls.length).toBeGreaterThan(antes)
    } finally {
      vi.useRealTimers()
    }
  })

  test('ES-01 · sem produtos.editar não mostra Novo produto; Entrada e Saída ficam (o banco pede a senha do supervisor)', async () => {
    definirSessaoTeste({ perfil: 'supervisor_caixa', permissoes: ['host.acessar', 'estoque.ver'] })
    abrir()
    await screen.findByText('Seda Zomo King Size Brown')
    expect(screen.queryByRole('button', { name: 'Novo produto' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Entrada' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Saída' })).toBeEnabled()
  })
})
