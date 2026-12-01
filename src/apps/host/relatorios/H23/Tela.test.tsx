import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import type { SupabaseFalso } from '@/lib/sessao/supabase-falso'

const f = vi.hoisted(() => ({ atual: null as null | SupabaseFalso }))
vi.mock('@/lib/supabase/cliente', async () => {
  const { criarSupabaseFalso } = await import('@/lib/sessao/supabase-falso')
  f.atual = criarSupabaseFalso()
  return { supabase: f.atual.supabase }
})
vi.mock('../_motor/leituras', async (original) => {
  const real = await original<typeof import('../_motor/leituras')>()
  const { OPERADORES_EXEMPLO } = await import('../_motor/definicoes/vendas-por-periodo.exemplo')
  return {
    ...real,
    agoraDoServidor: vi.fn(async () => '2026-11-24T14:40:00-03:00'),
    listarOperadores: vi.fn(async () => OPERADORES_EXEMPLO.map((o) => ({ ...o }))),
  }
})

import { definirSessaoTeste, LOJA_PNZ } from '@/lib/sessao/testes'
import { renderTela } from '@testes/unit/utilitarios/render'
import rota from './rota'

const ANA = '00000000-0000-4000-8000-000000000001'
const destino = { path: '/host/relatorios/visualizar', element: <p>Pré-visualização</p> }
const abrirTela = (url = '/host/relatorios') => renderTela(rota, { url, rotas: [destino] })

// a paginação roda no jsdom: com a suíte inteira em paralelo, 1 s de espera não basta
configure({ asyncUtilTimeout: 8000 })
vi.setConfig({ testTimeout: 20_000 })

beforeAll(async () => {
  await import('./Tela')
}, 30_000)

beforeEach(() => definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ }))

describe('RL-02 · H23 Relatórios', () => {
  test('RL-02 · relatórios por categoria, período padrão "Este mês" pela data do servidor', async () => {
    abrirTela()
    expect(await screen.findByRole('heading', { name: 'Relatórios', level: 1 })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('De')).toHaveValue('01/11/2026'))
    expect(screen.getByLabelText('Até')).toHaveValue('24/11/2026')
    expect(screen.getByRole('button', { name: 'Este mês' })).toHaveAttribute('aria-pressed', 'true')
    const vendas = screen.getByRole('region', { name: 'Vendas' })
    expect(within(vendas).getAllByRole('button').map((b) => b.textContent)).toEqual(['Vendas por período', 'Produtos vendidos'])
    expect(screen.getByRole('region', { name: 'Financeiro' })).toHaveTextContent('5')
    expect(screen.getByText('emitido por Lucas', { exact: false })).toBeInTheDocument()
  })

  test('RL-02 · relatório em preparação aparece desativado e não abre', async () => {
    const { rotaAtual } = abrirTela()
    const dre = await screen.findByRole('button', { name: /^DRE/ })
    expect(dre).toBeDisabled()
    expect(dre).toHaveTextContent('Em preparação')
    fireEvent.click(dre)
    expect(rotaAtual()).toBe('/host/relatorios')
  })

  test('RL-02 · sem a permissão do relatório ele não aparece (categoria vazia some)', async () => {
    definirSessaoTeste({ permissoes: ['host.acessar', 'relatorios.ver'] })
    abrirTela()
    await screen.findByRole('button', { name: /^Vendas por período/ })
    expect(screen.queryByRole('button', { name: /^Fechamento/ })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Financeiro' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Clientes' })).toBeNull()
  })

  test('RL-02 · busca sem acento acha "Histórico de custo"', async () => {
    abrirTela()
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Buscar relatório' }), { target: { value: 'historico' } })
    expect(screen.getByRole('button', { name: /^Histórico de custo/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Vendas por período/ })).toBeNull()
  })

  test('RL-02 · Pré-visualizar abre a H24 com o relatório escolhido, o período e o operador', async () => {
    const { rotaAtual } = abrirTela()
    await waitFor(() => expect(screen.getByLabelText('De')).toHaveValue('01/11/2026'))
    await screen.findByRole('option', { name: 'Ana' })
    fireEvent.change(screen.getByLabelText('Operador'), { target: { value: ANA } })
    fireEvent.click(screen.getByRole('button', { name: /^Produtos vendidos/ }))
    expect(screen.getByRole('button', { name: /^Produtos vendidos/ })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: /Pré-visualizar/ }))
    await waitFor(() => expect(rotaAtual()).toBe(`/host/relatorios/visualizar?r=produtos-vendidos&de=2026-11-01&ate=2026-11-24&op=${ANA}`))
  })

  test('RL-02 · Contas a pagar não filtra por operador: abre sem ele', async () => {
    const { rotaAtual } = abrirTela(`/host/relatorios?de=2026-11-01&ate=2026-11-24&op=${ANA}`)
    const contas = await screen.findByRole('button', { name: /^Contas a pagar/ })
    fireEvent.click(contas)
    fireEvent.click(contas)
    await waitFor(() => expect(rotaAtual()).toBe('/host/relatorios/visualizar?r=contas-pagar&de=2026-11-01&ate=2026-11-24'))
  })

  test('RL-02 · data futura e fim antes do início são recusados antes de abrir', async () => {
    const { rotaAtual } = abrirTela('/host/relatorios?de=2026-11-20&ate=2026-11-10')
    await waitFor(() => expect(screen.getByLabelText('De')).toHaveValue('20/11/2026'))
    fireEvent.click(screen.getByRole('button', { name: /Pré-visualizar/ }))
    expect(await screen.findByText('O fim é antes do início')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '25112026' } })
    fireEvent.click(screen.getByRole('button', { name: /Pré-visualizar/ }))
    expect(await screen.findByText('Data futura')).toBeInTheDocument()
    expect(rotaAtual()).toContain('/host/relatorios?')
  })

  test('RL-02 · Enter abre o relatório marcado; setas trocam', async () => {
    const { rotaAtual } = abrirTela()
    await waitFor(() => expect(screen.getByLabelText('De')).toHaveValue('01/11/2026'))
    fireEvent.keyDown(window, { key: 'ArrowDown' })
    expect(screen.getByRole('button', { name: /^Produtos vendidos/ })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    fireEvent.keyDown(window, { key: 'Enter' })
    await waitFor(() => expect(rotaAtual()).toBe('/host/relatorios/visualizar?r=vendas-por-periodo&de=2026-11-01&ate=2026-11-24'))
  })
})
