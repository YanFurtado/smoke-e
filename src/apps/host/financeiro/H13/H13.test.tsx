import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const rpc = vi.hoisted(() => ({
  agora: vi.fn(),
  contasReceberQuadros: vi.fn(),
  contasReceberLista: vi.fn(),
}))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), ...rpc }))

import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, LOJA_PNZ } from '@/lib/sessao/testes'
import { renderTela } from '@testes/unit/utilitarios/render'
import { AGORA_EXEMPLO, QUADROS_EXEMPLO, respostaLista } from './exemplo'
import { dataCurta, hojeNaLoja, lerLinha, lerQuadros, situacaoDoCliente, tomDoUso, type LinhaReceber } from './regras'
import rota from './rota'

const ficha = { path: '/host/financeiro/receber/:clienteId', element: <h1>Ficha aberta</h1> }
const abrir = () => renderTela(rota, { rotas: [ficha] })

beforeEach(() => {
  definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ })
  rpc.agora.mockResolvedValue(AGORA_EXEMPLO)
  // o PostgREST manda numeric do jsonb como número, mas pode mandar como texto: a tela aceita os dois
  rpc.contasReceberQuadros.mockResolvedValue({ ...QUADROS_EXEMPLO, em_aberto: '8426.30' })
  rpc.contasReceberLista.mockImplementation(async (a: unknown) => respostaLista(a))
})

describe('FI-01 · H13 Contas a receber', () => {
  test('FI-01 · quadros Em aberto, Vencido, Vence em 7 dias e Recebido em 30 dias vêm do banco, com a data do servidor', async () => {
    abrir()
    const resumo = await screen.findByRole('region', { name: 'Resumo' })
    await waitFor(() => expect(resumo).toHaveTextContent('R$ 8.426,30'))
    expect(resumo).toHaveTextContent('R$ 1.912,40')
    expect(resumo).toHaveTextContent('R$ 1.164,80')
    expect(resumo).toHaveTextContent('R$ 5.380,15')
    expect(screen.getByText('Clientes a prazo · Loja PNZ · hoje, 24/11/2026')).toBeInTheDocument()
    expect(rpc.contasReceberQuadros).toHaveBeenCalledWith({ p_loja_id: LOJA_PNZ.id })
  })

  test('FI-01 · filtros Todos, Em atraso, Vence esta semana e Bloqueados com a contagem de cada lista do banco', async () => {
    abrir()
    const grupo = await screen.findByRole('radiogroup', { name: 'Filtrar clientes' })
    await waitFor(() => expect(within(grupo).getByRole('radio', { name: /Todos/ })).toHaveTextContent('10'))
    expect(within(grupo).getByRole('radio', { name: /Em atraso/ })).toHaveTextContent('3')
    expect(within(grupo).getByRole('radio', { name: /Vence esta semana/ })).toHaveTextContent('5')
    expect(within(grupo).getByRole('radio', { name: /Bloqueados/ })).toHaveTextContent('2')
    const filtros = rpc.contasReceberLista.mock.calls.map(([a]) => (a as { p_filtro: string }).p_filtro)
    expect(new Set(filtros)).toEqual(new Set(['todos', 'em_atraso', 'vence_semana', 'bloqueados']))

    fireEvent.click(within(grupo).getByRole('radio', { name: /Bloqueados/ }))
    const tabela = screen.getByRole('grid', { name: 'Clientes a prazo' })
    await waitFor(() => expect(within(tabela).getAllByRole('row')).toHaveLength(3)) // cabeçalho + 2
    expect(within(tabela).getByText('Pedro Henrique Brandão')).toBeInTheDocument()
    expect(within(tabela).queryByText('Mariana Albuquerque')).toBeNull()
  })

  test('FI-01 · colunas cliente, limite, em aberto, vencido, próximo vencimento, uso do limite e situação', async () => {
    abrir()
    const tabela = await screen.findByRole('grid', { name: 'Clientes a prazo' })
    const titulos = within(tabela).getAllByRole('columnheader').map((c) => c.textContent)
    expect(titulos).toEqual(['Cliente', 'Limite', 'Em aberto', 'Vencido', 'Próximo vencimento', 'Uso do limite', 'Situação'])
    const rafael = within(tabela).getByRole('row', { name: /Rafael Coelho Nunes/ })
    expect(rafael).toHaveTextContent('1.000,00')
    expect(rafael).toHaveTextContent('694,80')
    expect(rafael).toHaveTextContent('310,00')
    expect(rafael).toHaveTextContent('06/11/2026')
    expect(rafael).toHaveTextContent('70%')
    expect(rafael).toHaveTextContent('Em atraso')
    expect(within(tabela).getByRole('row', { name: /Mariana Albuquerque/ })).toHaveTextContent('Vence esta semana')
    expect(within(tabela).getByRole('row', { name: /João Victor Sampaio/ })).toHaveTextContent('Em dia')
  })

  test('FI-01 · busca por nome, CPF, CNPJ ou telefone vai ao banco (p_busca)', async () => {
    abrir()
    await screen.findByRole('grid', { name: 'Clientes a prazo' })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar cliente' }), { target: { value: 'tabacaria' } })
    const tabela = screen.getByRole('grid', { name: 'Clientes a prazo' })
    await waitFor(() => expect(within(tabela).queryByText('Rafael Coelho Nunes')).toBeNull())
    expect(within(tabela).getByText('Tabacaria do Porto Ltda')).toBeInTheDocument()
    expect(rpc.contasReceberLista).toHaveBeenCalledWith({ p_loja_id: LOJA_PNZ.id, p_filtro: 'todos', p_busca: 'tabacaria' })
  })

  test('FI-01 · digitar e apagar a busca: a resposta atrasada da busca antiga não volta com a caixa vazia', async () => {
    // a busca "tabacaria" fica pendurada até a gente liberar
    let liberar: () => void = () => {}
    const atrasada = new Promise<void>((r) => (liberar = r))
    rpc.contasReceberLista.mockImplementation(async (a: unknown) => {
      if ((a as { p_busca?: string }).p_busca === 'tabacaria') await atrasada
      return respostaLista(a)
    })
    const { rotaAtual } = abrir()
    const tabela = await screen.findByRole('grid', { name: 'Clientes a prazo' })
    await waitFor(() => expect(within(tabela).getAllByRole('row')).toHaveLength(11)) // cabeçalho + 10
    const caixa = screen.getByRole('searchbox', { name: 'Buscar cliente' })

    fireEvent.change(caixa, { target: { value: 'tabacaria' } })
    await waitFor(() => expect(rpc.contasReceberLista).toHaveBeenCalledWith({ p_loja_id: LOJA_PNZ.id, p_filtro: 'todos', p_busca: 'tabacaria' }))
    expect(rotaAtual()).toContain('q=tabacaria')
    fireEvent.change(caixa, { target: { value: '' } })
    // a espera da busca passa e a busca vazia vira a lista completa (sem ir ao banco) ...
    await waitFor(() => expect(rotaAtual()).not.toContain('q='))

    // ... e a resposta que chega depois não pode sobrescrevê-la
    await act(async () => {
      liberar()
      await atrasada
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(caixa).toHaveValue('')
    expect(within(screen.getByRole('grid', { name: 'Clientes a prazo' })).getAllByRole('row')).toHaveLength(11)
    expect(within(screen.getByRole('grid', { name: 'Clientes a prazo' })).getByText('Rafael Coelho Nunes')).toBeInTheDocument()
  })

  test('FI-01 · ↑ ↓ escolhe o cliente e Enter abre a ficha', async () => {
    const { rotaAtual } = abrir()
    const tabela = await screen.findByRole('grid', { name: 'Clientes a prazo' })
    // a primeira linha (maior vencido) já vem escolhida
    expect(within(tabela).getByRole('row', { name: /Tabacaria do Porto Ltda/ })).toHaveAttribute('aria-selected', 'true')
    act(() => tabela.focus())
    fireEvent.keyDown(tabela, { key: 'ArrowDown' })
    fireEvent.keyDown(tabela, { key: 'ArrowDown' })
    fireEvent.keyDown(tabela, { key: 'ArrowUp' })
    expect(within(tabela).getByRole('row', { name: /Pedro Henrique Brandão/ })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(tabela, { key: 'Enter' })
    expect(await screen.findByRole('heading', { name: 'Ficha aberta' })).toBeInTheDocument()
    expect(rotaAtual()).toBe('/host/financeiro/receber/00000000-0000-4000-8000-000000000106')
  })

  test('FI-01 · sem conexão mostra o aviso e Tentar de novo carrega', async () => {
    rpc.contasReceberQuadros.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    abrir()
    expect(await screen.findByText('Não foi possível carregar as contas a receber')).toBeInTheDocument()
    expect(screen.getByText('Sem conexão com o servidor')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() => expect(screen.getByRole('region', { name: 'Resumo' })).toHaveTextContent('R$ 8.426,30'))
    expect(screen.queryByText('Não foi possível carregar as contas a receber')).toBeNull()
  })
})

describe('FI-01 · regras de apresentação da H13', () => {
  const base = lerLinha(respostaLista({})[0])
  const linha = (o: Partial<LinhaReceber>): LinhaReceber => ({ ...base, ...o })

  test('FI-01 · situação: bloqueado vence tudo; vencido = Em atraso; parcela nos 7 dias = Vence esta semana', () => {
    const semana = new Set([base.cliente_id])
    expect(situacaoDoCliente(linha({ situacao: 'bloqueado', vencido: 10 }), semana).rotulo).toBe('Bloqueado')
    expect(situacaoDoCliente(linha({ situacao: 'em_atraso' }), semana).rotulo).toBe('Em atraso')
    expect(situacaoDoCliente(linha({ situacao: 'em_dia', em_aberto: 50 }), semana).rotulo).toBe('Vence esta semana')
    expect(situacaoDoCliente(linha({ situacao: 'em_dia', em_aberto: 50 }), new Set()).rotulo).toBe('Em dia')
    expect(situacaoDoCliente(linha({ situacao: 'em_dia', em_aberto: 0 }), new Set()).rotulo).toBe('Nada em aberto')
  })

  test('FI-01 · data de hoje no fuso da loja: 21:00 e 23:59 de Recife ainda são o mesmo dia', () => {
    expect(hojeNaLoja('2026-12-01T21:00:00-03:00')).toBe('01/12/2026')
    expect(hojeNaLoja('2026-12-01T23:59:00-03:00')).toBe('01/12/2026')
    expect(hojeNaLoja('2026-12-02T00:00:00-03:00')).toBe('02/12/2026')
    expect(hojeNaLoja('2026-12-02T02:59:00Z')).toBe('01/12/2026')
    expect(dataCurta('2026-11-06')).toBe('06/11/2026')
    expect(dataCurta(null)).toBe('—')
  })

  test('FI-01 · quadros aceitam numeric como texto; uso do limite: 90% aviso, acima de 100% erro', () => {
    expect(lerQuadros({ em_aberto: '10.5', vencido: null })).toEqual({ em_aberto: 10.5, vencido: 0, vence_7_dias: 0, recebido_30_dias: 0 })
    expect(tomDoUso(89.9)).toBe('normal')
    expect(tomDoUso(96.5)).toBe('aviso')
    expect(tomDoUso(120)).toBe('erro')
    expect(tomDoUso(null)).toBe('normal')
  })
})
