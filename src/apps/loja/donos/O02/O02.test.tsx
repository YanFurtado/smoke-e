import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => ({ visao: vi.fn(), financeiro: vi.fn(), pedidos: vi.fn() }))
vi.mock('@/lib/rpc', async (original) => {
  const { rpcDonosExemplo } = await import('../_comum/exemplos-rpc')
  const ex = rpcDonosExemplo()
  rpc.visao.mockImplementation(ex.donosVisaoGeral)
  rpc.financeiro.mockImplementation(ex.donosFinanceiro)
  rpc.pedidos.mockImplementation(ex.donosPedidos)
  return { ...(await original<object>()), donosVisaoGeral: rpc.visao, donosFinanceiro: rpc.financeiro, donosPedidos: rpc.pedidos }
})
vi.mock('../_comum/tempoReal', () => ({ assinarPedidos: () => () => undefined }))
vi.mock('../_comum/useAgora', () => ({ useAgora: () => '2026-11-30T10:00:00-03:00' }))

import { ErroRpc } from '@/lib/rpc'
import { visaoGeralExemplo } from '../_comum/exemplos-rpc'
import { montarDonos } from '../_comum/testes'
import VisaoGeral from './Tela'
import rota from './rota'
import { montarSerie } from './serie'

const URL = '/loja/donos/visao-geral'

async function abrir(url = URL, o: Parameters<typeof montarDonos>[1] extends infer T ? Partial<T> : never = {}) {
  const r = montarDonos(<VisaoGeral />, { url, ...o })
  await screen.findByRole('heading', { level: 1, name: /Visão geral/ })
  return r
}

beforeEach(() => {
  rpc.visao.mockClear()
  rpc.financeiro.mockClear()
  rpc.pedidos.mockClear()
})

describe('O02 · Visão geral', () => {
  it('O02 · rota /loja/donos/visao-geral pede loja.painel', () => {
    expect(rota).toMatchObject({ codigo: 'O02', app: 'loja', caminho: 'donos/visao-geral', permissao: 'loja.painel' })
  })

  it('O02 · mostra faturamento, vendas, ticket médio, pedidos em andamento e comissões a pagar do banco', async () => {
    await abrir()
    expect(await screen.findByText('R$ 6.426,30')).toBeInTheDocument()
    expect(screen.getByText('51')).toBeInTheDocument()
    expect(screen.getByText('R$ 126,01')).toBeInTheDocument()
    expect(screen.getByText('9')).toBeInTheDocument()
    expect(screen.getByText('3 novos sem confirmação')).toBeInTheDocument()
    expect(screen.getAllByText('R$ 96,28').length).toBeGreaterThan(0)
    expect(rpc.visao).toHaveBeenCalledWith({ p_loja: 'ALL', p_periodo: 'mes' })
  })

  it('O02 · o gráfico separa Loja PNZ e Loja LEM e o comparativo mostra a fatia de cada uma', async () => {
    await abrir()
    const grafico = await screen.findByRole('img', { name: /Faturamento por dia/ })
    expect(grafico).toHaveAccessibleName(/Loja PNZ R\$\s4\.384,15, Loja LEM R\$\s2\.042,15/)
    const comparativo = screen.getByRole('region', { name: 'Comparativo das lojas' })
    expect(within(comparativo).getByText('R$ 4.384,15')).toBeInTheDocument()
    expect(within(comparativo).getByText('R$ 2.042,15')).toBeInTheDocument()
    expect(within(comparativo).getByText('68% do total')).toBeInTheDocument()
    expect(within(comparativo).getByText('32% do total')).toBeInTheDocument()
    expect(within(comparativo).getByText('34 vendas · ticket R$ 128,95')).toBeInTheDocument()
  })

  it('O02 · canal de venda, mais vendidos e próximos compromissos', async () => {
    await abrir()
    const canal = await screen.findByRole('region', { name: 'Canal de venda' })
    expect(within(canal).getByText('R$ 4.412,40')).toBeInTheDocument()
    expect(within(canal).getByText('69%')).toBeInTheDocument()
    expect(within(canal).getByText('R$ 2.013,90')).toBeInTheDocument()
    const top = screen.getByRole('region', { name: 'Mais vendidos no período' })
    expect(within(top).getByText('Caixa c/50 Seda Zomo KS Brown')).toBeInTheDocument()
    expect(within(top).getByText('R$ 1.080,00')).toBeInTheDocument()
    const agenda = screen.getByRole('region', { name: 'Próximos compromissos' })
    expect(within(agenda).getByText('Black Friday (se aprovada)')).toBeInTheDocument()
    expect(within(agenda).getByText('08:00')).toBeInTheDocument()
    expect(within(agenda).getByText(/sex\., 04\/12/)).toBeInTheDocument()
    expect(within(agenda).getByRole('link', { name: 'Abrir agenda' })).toHaveAttribute('href', '/loja/donos/agenda')
  })

  it('O02 · filtro de loja e de período vão para o banco e para a URL', async () => {
    const r = await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'PNZ' }))
    await waitFor(() => expect(rpc.visao).toHaveBeenLastCalledWith({ p_loja: 'PNZ', p_periodo: 'mes' }))
    expect(r.rotaAtual()).toBe(`${URL}?loja=pnz`)
    expect(screen.queryByRole('region', { name: 'Comparativo das lojas' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '7 dias' }))
    await waitFor(() => expect(rpc.visao).toHaveBeenLastCalledWith({ p_loja: 'PNZ', p_periodo: 'semana' }))
    expect(r.rotaAtual()).toBe(`${URL}?loja=pnz&periodo=semana`)
    expect(screen.getByRole('button', { name: '7 dias' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('O02 · abre direto num filtro da URL (link compartilhado)', async () => {
    await abrir(`${URL}?loja=lem&periodo=ano`)
    await waitFor(() => expect(rpc.visao).toHaveBeenCalledWith({ p_loja: 'LEM', p_periodo: 'ano' }))
    expect(screen.getByRole('button', { name: 'LEM' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Este ano' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('O02 · "Hoje" não desenha o gráfico por dia (um dia só)', async () => {
    rpc.visao.mockImplementationOnce(async () => ({ ...visaoGeralExemplo(), de: '2026-11-30', ate: '2026-11-30', por_dia: [] }))
    await abrir(`${URL}?periodo=hoje`)
    await screen.findByText('R$ 6.426,30')
    expect(screen.queryByRole('img', { name: /Faturamento por/ })).not.toBeInTheDocument()
  })

  it('O02 · erro do banco: mostra o texto e "Tentar de novo" lê outra vez', async () => {
    rpc.visao.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    await abrir()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem conexão com o servidor')
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('R$ 6.426,30')).toBeInTheDocument()
  })

  it('O02 · sem login vai para a entrada dos donos com o "volta"', async () => {
    const r = montarDonos(<VisaoGeral />, { url: `${URL}?loja=pnz`, logado: false })
    expect(await screen.findByText('tela de entrar')).toBeInTheDocument()
    expect(r.rotaAtual()).toBe('/loja/donos?volta=%2Floja%2Fdonos%2Fvisao-geral%3Floja%3Dpnz')
  })

  it('O02 · sem loja.painel mostra "Sem acesso" e não consulta o faturamento', async () => {
    montarDonos(<VisaoGeral />, { url: URL, permissoes: ['loja.pedidos'] })
    expect(await screen.findByRole('heading', { name: 'Sem acesso a esta tela' })).toBeInTheDocument()
    expect(rpc.visao).not.toHaveBeenCalled()
  })

  it('O02 · o topo mostra quem entrou, as abas e o selo de pedidos novos', async () => {
    await abrir()
    const abas = screen.getAllByRole('navigation', { name: 'Painel dos donos' })[0]
    expect(within(abas).getByRole('link', { name: 'Visão geral' })).toHaveAttribute('aria-current', 'page')
    for (const nome of ['Financeiro', 'Equipe', 'Agenda', 'Ajustes']) expect(within(abas).getByRole('link', { name: nome })).toBeInTheDocument()
    expect(await within(abas).findByRole('status', { name: '3 pedidos novos' })).toBeInTheDocument()
    expect(screen.getByText('Lucas')).toBeInTheDocument()
    expect(await screen.findByText('Comissões a pagar: R$ 96,28')).toBeInTheDocument()
  })
})

describe('O02 · série do gráfico', () => {
  it('O02 · um ponto por dia, com 0 nos dias sem venda', () => {
    const s = montarSerie('2026-11-28', '2026-11-30', [{ dia: '2026-11-29', loja: 'PNZ', total: 10.5 }], ['PNZ', 'LEM'])
    expect(s.unidade).toBe('dia')
    expect(s.rotulos).toEqual(['28/11', '29/11', '30/11'])
    expect(s.series.find((x) => x.nome === 'Loja PNZ')?.valores).toEqual([0, 10.5, 0])
    expect(s.series.find((x) => x.nome === 'Loja LEM')?.valores).toEqual([0, 0, 0])
  })

  it('O02 · períodos longos viram meses', () => {
    const s = montarSerie(
      '2026-01-01',
      '2026-11-30',
      [
        { dia: '2026-01-10', loja: 'PNZ', total: 100 },
        { dia: '2026-01-20', loja: 'PNZ', total: 50 },
        { dia: '2026-11-02', loja: 'PNZ', total: 7 },
      ],
      ['PNZ'],
    )
    expect(s.unidade).toBe('mes')
    expect(s.rotulos).toHaveLength(11)
    expect(s.rotulos[0]).toBe('jan/26')
    expect(s.series[0].valores[0]).toBe(150)
    expect(s.series[0].valores[10]).toBe(7)
  })
})
