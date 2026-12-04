import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => ({ visao: vi.fn(), financeiro: vi.fn(), pedidos: vi.fn() }))
vi.mock('@/lib/rpc', async (original) => {
  const { rpcDonosExemplo } = await import('../_comum/exemplos-rpc')
  const ex = rpcDonosExemplo()
  rpc.pedidos.mockImplementation(ex.donosPedidos)
  rpc.financeiro.mockImplementation(ex.donosFinanceiro)
  return { ...(await original<object>()), donosFinanceiro: rpc.financeiro, donosPedidos: rpc.pedidos }
})
vi.mock('../_comum/tempoReal', () => ({ assinarPedidos: () => () => undefined }))
vi.mock('../_comum/useAgora', () => ({ useAgora: () => '2026-11-30T10:00:00-03:00' }))

import { ErroRpc, type PedidoSite } from '@/lib/rpc'
import { avisarMudanca } from '../_comum/mudancas'
import { filtrarPedidos, PEDIDOS_EXEMPLO } from '../_comum/exemplos-rpc'
import { montarDonos } from '../_comum/testes'
import Pedidos, { filtrarNaTela, noPeriodo } from './Tela'
import rota from './rota'

const URL = '/loja/donos/pedidos'

async function abrir(url = URL, o: Partial<Parameters<typeof montarDonos>[1]> = {}) {
  const r = montarDonos(<Pedidos />, { url, ...o })
  await screen.findByRole('heading', { level: 1, name: 'Pedidos' })
  await screen.findByRole('table')
  return r
}

const chamadasDaLista = () => rpc.pedidos.mock.calls.map((c) => c[0] as { p_loja?: string; p_situacao?: string; p_busca?: string }).filter((a) => a.p_situacao !== 'novo' || a.p_loja !== 'ALL')

beforeEach(async () => {
  const { rpcDonosExemplo } = await import('../_comum/exemplos-rpc')
  rpc.pedidos.mockReset().mockImplementation(rpcDonosExemplo().donosPedidos)
})
afterEach(() => {
  // @ts-expect-error volta ao jsdom puro (sem matchMedia = computador)
  delete window.matchMedia
})

describe('O04 · Pedidos', () => {
  it('O04 · rota /loja/donos/pedidos pede loja.pedidos', () => {
    expect(rota).toMatchObject({ codigo: 'O04', app: 'loja', caminho: 'donos/pedidos', permissao: 'loja.pedidos' })
  })

  it('O04 · lista os pedidos do banco com data do servidor, cliente, colaborador, canal, total e situação', async () => {
    await abrir()
    const tabela = screen.getByRole('table')
    const linha = within(within(tabela).getByRole('link', { name: 'PNZ-1001' }).closest('tr')!)
    expect(linha.getByText('hoje, 09:24')).toBeInTheDocument()
    expect(linha.getByText('Mariana Lima')).toBeInTheDocument()
    expect(linha.getByText('Carla')).toBeInTheDocument()
    expect(linha.getByText('Site')).toBeInTheDocument()
    expect(linha.getByText('R$ 212,00')).toBeInTheDocument()
    expect(linha.getByText('Novo')).toBeInTheDocument()
    expect(within(tabela).getByText('21/11, 10:49')).toBeInTheDocument()
    expect(within(tabela).getByText('Sem atendente')).toBeInTheDocument()
    // mais recente primeiro
    const codigos = within(tabela)
      .getAllByRole('link')
      .map((l) => l.textContent)
    expect(codigos.slice(0, 4)).toEqual(['PNZ-1001', 'PNZ-1028', 'LEM-1001', 'LEM-1002'])
  })

  it('O04 · resumo: quantidade e vendas sem contar cancelado', async () => {
    await abrir()
    expect(screen.getByText('7 pedidos · R$ 746,50 em vendas')).toBeInTheDocument()
  })

  it('O04 · chama o banco com loja, situação e busca, e guarda o filtro na URL', async () => {
    const r = await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'LEM' }))
    await waitFor(() => expect(chamadasDaLista().at(-1)).toMatchObject({ p_loja: 'LEM' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Situação' }), { target: { value: 'ativos' } })
    await waitFor(() => expect(chamadasDaLista().at(-1)).toMatchObject({ p_loja: 'LEM', p_situacao: 'ativos' }))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar pedidos' }), { target: { value: ' dieg ' } })
    await waitFor(() => expect(chamadasDaLista().at(-1)).toMatchObject({ p_loja: 'LEM', p_situacao: 'ativos', p_busca: 'dieg' }))
    expect(r.rotaAtual()).toBe(`${URL}?loja=lem&situacao=ativos&q=dieg`)
    expect(await screen.findByRole('link', { name: 'LEM-1002' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'LEM-1001' })).not.toBeInTheDocument()
  })

  it('O04 · a busca espera a pausa na digitação (uma chamada só)', async () => {
    await abrir()
    const antes = rpc.pedidos.mock.calls.length
    const campo = screen.getByRole('searchbox', { name: 'Buscar pedidos' })
    for (const t of ['m', 'ma', 'mar']) fireEvent.change(campo, { target: { value: t } })
    await waitFor(() => expect(chamadasDaLista().at(-1)).toMatchObject({ p_busca: 'mar' }))
    const buscas = rpc.pedidos.mock.calls.slice(antes).filter((c) => (c[0] as { p_busca?: string }).p_busca)
    expect(buscas).toHaveLength(1)
  })

  it('O04 · limpar a busca e trocar a situação em seguida: uma troca não desfaz a outra na URL', async () => {
    const r = await abrir(`${URL}?q=diego`)
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar pedidos' }), { target: { value: '' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Situação' }), { target: { value: 'concluido' } })
    await waitFor(() => expect(chamadasDaLista().at(-1)).toMatchObject({ p_situacao: 'concluido', p_busca: undefined }))
    expect(r.rotaAtual()).toBe(`${URL}?situacao=concluido`)
  })

  it('O04 · abre direto no filtro da URL (situação e colaborador)', async () => {
    await abrir(`${URL}?situacao=ativos&colab=c-carla`)
    expect(screen.getByRole('combobox', { name: 'Situação' })).toHaveValue('ativos')
    expect(screen.getByRole('combobox', { name: 'Colaborador' })).toHaveValue('c-carla')
    expect(screen.getByRole('link', { name: 'PNZ-1001' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'PNZ-1028' })).not.toBeInTheDocument()
  })

  it('O04 · filtra por colaborador e por "Sem atendente"', async () => {
    await abrir()
    const seletor = screen.getByRole('combobox', { name: 'Colaborador' })
    expect(within(seletor).getAllByRole('option').map((o) => o.textContent)).toEqual(['Todos os colaboradores', 'Bia', 'Carla', 'João', 'Sem atendente'])
    fireEvent.change(seletor, { target: { value: 'c-carla' } })
    const tabela = screen.getByRole('table')
    expect(within(tabela).getAllByRole('link').map((l) => l.textContent)).toEqual(['PNZ-1001', 'PNZ-1017'])
    fireEvent.change(seletor, { target: { value: '-' } })
    expect(within(tabela).getAllByRole('link').map((l) => l.textContent)).toEqual(['LEM-1002'])
  })

  it('O04 · o período recorta o que terminou e deixa os pedidos em andamento aparecerem sempre', async () => {
    await abrir(`${URL}?periodo=hoje`)
    const tabela = screen.getByRole('table')
    const codigos = within(tabela).getAllByRole('link').map((l) => l.textContent)
    expect(codigos).toContain('PNZ-1001')
    expect(codigos).toContain('LEM-1003') // separado desde 18/11: continua na tela
    expect(codigos).not.toContain('PNZ-1035') // concluído em 21/11
    expect(codigos).not.toContain('PNZ-1017') // cancelado em 21/11
  })

  it('O04 · a linha leva ao pedido aberto (O05) e leva o filtro junto para voltar igual', async () => {
    await abrir(`${URL}?loja=pnz&situacao=ativos`)
    expect(screen.getByRole('link', { name: 'PNZ-1001' })).toHaveAttribute('href', '/loja/donos/pedidos/p-1001?loja=pnz&situacao=ativos')
  })

  it('O04 · mostra 20 por vez e "Carregar mais pedidos" traz o resto', async () => {
    const muitos: PedidoSite[] = Array.from({ length: 25 }, (_, i) => ({
      ...PEDIDOS_EXEMPLO[0],
      id: `m-${i}`,
      codigo: `PNZ-${2000 + i}`,
      criado_em: `2026-11-29T${String(8 + (i % 12)).padStart(2, '0')}:${String(i).padStart(2, '0')}:00-03:00`,
    }))
    rpc.pedidos.mockImplementation(async (a) => filtrarPedidos(muitos, a))
    await abrir()
    expect(screen.getByText('Mostrando 20 de 25 pedidos')).toBeInTheDocument()
    expect(within(screen.getByRole('table')).getAllByRole('link')).toHaveLength(20)
    fireEvent.click(screen.getByRole('button', { name: 'Carregar mais pedidos' }))
    expect(screen.getByText('Mostrando 25 de 25 pedidos')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Carregar mais pedidos' })).not.toBeInTheDocument()
  })

  it('O04 · sem resultado: "Nenhum pedido com esses filtros."', async () => {
    rpc.pedidos.mockImplementation(async () => [])
    montarDonos(<Pedidos />, { url: URL })
    expect(await screen.findByText('Nenhum pedido com esses filtros.')).toBeInTheDocument()
  })

  it('O04 · pedido novo ou mudança de situação (tempo real) recarrega a lista', async () => {
    await abrir()
    const antes = rpc.pedidos.mock.calls.length
    act(() => avisarMudanca('pedidos'))
    await waitFor(() => expect(rpc.pedidos.mock.calls.length).toBeGreaterThan(antes))
  })

  it('O04 · erro do banco: avisa e "Tentar de novo" lê outra vez', async () => {
    rpc.pedidos.mockRejectedValueOnce(new ErroRpc('sem_permissao', 'Você não tem permissão para esta função'))
    montarDonos(<Pedidos />, { url: URL })
    expect((await screen.findAllByRole('alert'))[0]).toHaveTextContent('Você não tem permissão para esta função')
    fireEvent.click(screen.getAllByRole('button', { name: 'Tentar de novo' })[0])
    expect(await screen.findByRole('table')).toBeInTheDocument()
  })

  it('O04 · quem só tem loja.pedidos entra, vê só a aba Pedidos e não chama o financeiro', async () => {
    rpc.financeiro.mockClear()
    montarDonos(<Pedidos />, { url: URL, permissoes: ['loja.pedidos'] })
    await screen.findByRole('table')
    const abas = screen.getAllByRole('navigation', { name: 'Painel dos donos' })[0]
    expect(within(abas).getAllByRole('link').map((l) => l.textContent?.replace(/\d+$/, ''))).toEqual(['Pedidos'])
    expect(rpc.financeiro).not.toHaveBeenCalled()
  })

  it('O04 · sem loja.pedidos nem loja.painel: "Sem acesso" e nada é consultado', async () => {
    montarDonos(<Pedidos />, { url: URL, permissoes: ['loja.equipe'] })
    expect(await screen.findByRole('heading', { name: 'Sem acesso a esta tela' })).toBeInTheDocument()
    expect(rpc.pedidos).not.toHaveBeenCalled()
  })

  it('O04 · no celular vira lista de cartões, sem tabela', async () => {
    // @ts-expect-error matchMedia que nunca casa: celular
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
    montarDonos(<Pedidos />, { url: URL })
    const link = await screen.findByRole('link', { name: 'Abrir o pedido PNZ-1001, Mariana Lima' })
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(link).toHaveTextContent('hoje, 09:24 · Site · Carla')
    expect(link).toHaveTextContent('R$ 212,00')
    expect(screen.getByRole('link', { name: /LEM-1002/ })).toHaveTextContent('Sem atendente')
  })
})

describe('O04 · recorte por período', () => {
  const base = PEDIDOS_EXEMPLO[0]
  const p = (situacao: PedidoSite['situacao'], criado_em: string): PedidoSite => ({ ...base, situacao, criado_em })

  it('O04 · hoje, 7 dias, mês e ano pela data do servidor (fuso da loja)', () => {
    const hoje = '2026-11-30'
    expect(noPeriodo(p('concluido', '2026-11-30T23:30:00-03:00'), 'hoje', hoje)).toBe(true)
    expect(noPeriodo(p('concluido', '2026-12-01T01:30:00Z'), 'hoje', hoje)).toBe(true) // 22:30 em Recife ainda é dia 30
    expect(noPeriodo(p('concluido', '2026-11-29T10:00:00-03:00'), 'hoje', hoje)).toBe(false)
    expect(noPeriodo(p('concluido', '2026-11-24T10:00:00-03:00'), 'semana', hoje)).toBe(true)
    expect(noPeriodo(p('concluido', '2026-11-23T10:00:00-03:00'), 'semana', hoje)).toBe(false)
    expect(noPeriodo(p('concluido', '2026-11-01T00:10:00-03:00'), 'mes', hoje)).toBe(true)
    expect(noPeriodo(p('concluido', '2026-10-31T23:50:00-03:00'), 'mes', hoje)).toBe(false)
    expect(noPeriodo(p('cancelado', '2026-01-01T10:00:00-03:00'), 'ano', hoje)).toBe(true)
    expect(noPeriodo(p('cancelado', '2025-12-31T10:00:00-03:00'), 'ano', hoje)).toBe(false)
  })

  it('O04 · pedido em andamento aparece em qualquer período; sem a hora do servidor nada é recortado', () => {
    expect(noPeriodo(p('novo', '2026-01-02T10:00:00-03:00'), 'hoje', '2026-11-30')).toBe(true)
    expect(noPeriodo(p('a_caminho', '2025-01-02T10:00:00-03:00'), 'mes', '2026-11-30')).toBe(true)
    expect(noPeriodo(p('concluido', '2020-01-01T10:00:00-03:00'), 'hoje', null)).toBe(true)
  })

  it('O04 · colaborador: todos, um deles ou sem atendente', () => {
    const lista = [{ ...p('novo', '2026-11-30T09:00:00-03:00'), colaborador_id: 'a' }, { ...p('novo', '2026-11-30T09:00:00-03:00'), colaborador_id: null }]
    expect(filtrarNaTela(lista, 'mes', '2026-11-30', '')).toHaveLength(2)
    expect(filtrarNaTela(lista, 'mes', '2026-11-30', 'a')).toHaveLength(1)
    expect(filtrarNaTela(lista, 'mes', '2026-11-30', '-')).toHaveLength(1)
  })
})
