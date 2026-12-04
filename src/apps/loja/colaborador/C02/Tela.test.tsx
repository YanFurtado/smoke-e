import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { renderTela } from '@testes/unit/utilitarios/render'
import { ErroRpc } from '@/lib/rpc'
import { caminhoColaborador } from '../_comum/caminhos'
import { limparCache } from '../_comum/dados'
import { comissoesExemplo, ESTOQUE_EXEMPLO, inicioExemplo, PEDIDO_SEM_DONO, PEDIDOS_EXEMPLO, TOKEN_EXEMPLO } from '../_comum/exemplos'
import { zerarRelogio } from '../_comum/formato'
import { CHAVE_AVISO, gravarSessao, lerSessao } from '../_comum/sessao'
import rota from './rota'
import { concluidosDoMes, escalaDoEixo, ticketMedio, vendasPorDia } from './resumo'

const rpc = vi.hoisted(() => ({
  colaboradorInicio: vi.fn(),
  colaboradorPedidos: vi.fn(),
  colaboradorEstoque: vi.fn(),
  colaboradorComissoes: vi.fn(),
  colaboradorTarefa: vi.fn(),
  colaboradorSair: vi.fn(),
}))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<Record<string, unknown>>()), ...rpc }))

const sessao = () =>
  gravarSessao({ token: TOKEN_EXEMPLO, expiraEm: new Date(Date.now() + 12 * 3600_000).toISOString(), id: 'c1', nome: 'Carla', slug: 'carla', sigla: 'pnz' })

function responder(sobrescrever: { inicio?: ReturnType<typeof inicioExemplo>; semDono?: typeof PEDIDOS_EXEMPLO } = {}) {
  rpc.colaboradorInicio.mockResolvedValue(sobrescrever.inicio ?? inicioExemplo())
  rpc.colaboradorPedidos.mockImplementation(async ({ p_filtro }: { p_filtro: string }) => (p_filtro === 'sem_dono' ? (sobrescrever.semDono ?? []) : PEDIDOS_EXEMPLO))
  rpc.colaboradorEstoque.mockResolvedValue(ESTOQUE_EXEMPLO)
  rpc.colaboradorComissoes.mockResolvedValue(comissoesExemplo())
  rpc.colaboradorTarefa.mockResolvedValue(undefined)
  rpc.colaboradorSair.mockResolvedValue(undefined)
}

async function abrir() {
  const r = renderTela(rota)
  await screen.findByRole('heading', { level: 1 })
  return r
}

const normal = (t: string | null) => (t ?? "").replace(/\u00a0/g, " ")
const kpi = (rotulo: string) => screen.getByText(rotulo).parentElement as HTMLElement

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  limparCache()
  zerarRelogio()
  Object.values(rpc).forEach((f) => f.mockReset())
  sessao()
  responder()
})

describe('C02 · Início', () => {
  test('C02 · rota /loja/colaborador/inicio com a guarda de sessão da Casca', () => {
    expect(rota.codigo).toBe('C02')
    expect(rota.caminho).toBe('colaborador/inicio')
    expect(caminhoColaborador.inicio).toBe('/loja/colaborador/inicio')
  })

  test('C02 · sem sessão volta para a C01 (e a C01 devolve depois do PIN)', async () => {
    localStorage.clear()
    const r = renderTela(rota)
    await waitFor(() => expect(r.rotaAtual()).toBe(caminhoColaborador.entrar))
    expect(rpc.colaboradorInicio).not.toHaveBeenCalled()
  })

  test('C02 · saudação pela hora do servidor (17:30 em Recife) e o mês', async () => {
    await abrir()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Boa tarde, Carla/)
    expect(screen.getByText('Seu resumo de novembro na loja PNZ')).toBeInTheDocument()
  })

  test('C02 · pede tudo ao banco com o token da sessão', async () => {
    await abrir()
    await screen.findByText('R$ 38,01')
    expect(rpc.colaboradorInicio).toHaveBeenCalledWith({ p_sessao: TOKEN_EXEMPLO })
    expect(rpc.colaboradorPedidos).toHaveBeenCalledWith({ p_sessao: TOKEN_EXEMPLO, p_filtro: 'todos' })
    expect(rpc.colaboradorEstoque).toHaveBeenCalledWith({ p_sessao: TOKEN_EXEMPLO })
    expect(rpc.colaboradorComissoes).toHaveBeenCalledWith({ p_sessao: TOKEN_EXEMPLO })
  })

  test('C02 · os quatro números: vendas R$ 1.208,90, comissão R$ 38,01, 3 em andamento e ticket R$ 120,89', async () => {
    await abrir()
    await screen.findByText('R$ 38,01')
    expect(within(kpi('Vendas no mês')).getByText('R$ 1.208,90')).toBeInTheDocument()
    expect(within(kpi('Vendas no mês')).getByText('10 pedidos concluídos')).toBeInTheDocument()
    expect(within(kpi('Comissão a receber')).getByText('R$ 38,01')).toBeInTheDocument()
    expect(within(kpi('Comissão a receber')).getByText('5% sobre pedidos concluídos')).toBeInTheDocument()
    expect(within(kpi('Pedidos em andamento')).getByText('3')).toBeInTheDocument()
    expect(within(kpi('Pedidos em andamento')).getByText('1 novo aguardando você')).toBeInTheDocument()
    expect(within(kpi('Ticket médio')).getByText('R$ 120,89')).toBeInTheDocument()
  })

  test('C02 · meta do mês: 48% de R$ 2.500,00, faltam R$ 1.291,10', async () => {
    await abrir()
    const barra = await screen.findByRole('progressbar', { name: 'Meta do mês' })
    expect(barra).toHaveAttribute('aria-valuenow', '48')
    expect(screen.getByText('Faltam R$ 1.291,10')).toBeInTheDocument()
  })

  test('C02 · meta batida troca o texto', async () => {
    responder({ inicio: inicioExemplo({ vendido_mes: 2600 }) })
    await abrir()
    expect(await screen.findByText('Meta batida!')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Meta do mês' })).toHaveAttribute('aria-valuenow', '100')
  })

  test('C02 · "Precisam de você" lista os pedidos em andamento, do mais novo para o mais antigo', async () => {
    await abrir()
    const painel = (await screen.findByRole('heading', { name: 'Precisam de você' })).closest('section') as HTMLElement
    const linhas = await within(painel).findAllByRole('link', { name: /PNZ-/ })
    expect(linhas.map((l) => normal(l.textContent))).toEqual([
      expect.stringContaining('PNZ-1048 · Mariana Alveshoje, 16:24 · Retirada · R$ 212,00'),
      expect.stringContaining('PNZ-1047 · Rafael Souzahoje, 09:52 · Entrega · R$ 57,00'),
      expect.stringContaining('PNZ-1039 · Juliana Costa23/11, 09:56 · Retirada · R$ 100,00'),
    ])
    expect(within(painel).getByText('Novo')).toBeInTheDocument()
    expect(within(painel).getByText('Confirmado')).toBeInTheDocument()
    expect(within(painel).getByText('Separado')).toBeInTheDocument()
    expect(linhas[0]).toHaveAttribute('href', '/loja/colaborador/pedidos?pedido=PNZ-1048')
  })

  test('C02 · pedidos da loja sem atendente aparecem no topo da lista, ligados ao filtro "Sem atendente"', async () => {
    responder({ inicio: inicioExemplo({ pedidos_sem_dono: 1 }), semDono: [PEDIDO_SEM_DONO] })
    await abrir()
    const link = await screen.findByRole('link', { name: /1 pedido da loja sem atendente/ })
    expect(link).toHaveAttribute('href', '/loja/colaborador/pedidos?filtro=sem')
    expect(link).toHaveTextContent('Assuma para atender e ganhar a comissão')
  })

  test('C02 · estoque baixo: esgotados primeiro (em ordem alfabética), depois os baixos; produto nunca estocado fica de fora', async () => {
    await abrir()
    const painel = (await screen.findByRole('heading', { name: 'Estoque baixo' })).closest('section') as HTMLElement
    await within(painel).findByText('Isqueiro Zippo Clássico')
    const itens = within(painel).getAllByRole('listitem').map((li) => normal(li.textContent))
    expect(itens).toEqual([
      expect.stringContaining('Isqueiro Zippo ClássicoIsqueirosEsgotado'),
      expect.stringContaining('Vinho branco suave 750 mlVinhosEsgotado'),
      expect.stringContaining('Vinho tinto seco 750 mlVinhosEsgotado'),
      expect.stringContaining('Bandeja Raw médiaAcessórios2 un.'),
      expect.stringContaining('Papelito Marrom c/ Piteira + BandejaSedas3 un.'),
    ])
    expect(within(painel).queryByText(/Fiat Lux/)).not.toBeInTheDocument()
  })

  test('C02 · números nas abas: 1 pedido novo e 5 itens de estoque pedindo atenção', async () => {
    await abrir()
    await screen.findByText('Isqueiro Zippo Clássico')
    const abas = screen.getAllByRole('navigation', { name: 'Seções da área do colaborador' })
    const topo = abas[0]
    expect(within(topo).getByRole('link', { name: /Pedidos/ })).toHaveTextContent('1')
    expect(within(topo).getByRole('link', { name: /Estoque/ })).toHaveTextContent('5')
    expect(within(topo).getByRole('link', { name: /Início/ })).toHaveAttribute('aria-current', 'page')
    expect(within(abas[1]).getAllByRole('link')).toHaveLength(5)
  })

  test('C02 · marcar tarefa chama colaborador_tarefa e atualiza na hora', async () => {
    await abrir()
    const caixa = await screen.findByRole('checkbox', { name: 'Conferir validade das pomadas Tattoo Supply' })
    expect(caixa).not.toBeChecked()
    fireEvent.click(caixa)
    expect(caixa).toBeChecked()
    await waitFor(() => expect(rpc.colaboradorTarefa).toHaveBeenCalledWith({ p_sessao: TOKEN_EXEMPLO, p_tarefa_id: '00000000-0000-4000-8000-0000000007a1', p_feita: true }))
  })

  test('C02 · se o banco recusar a tarefa, volta ao que estava e avisa', async () => {
    rpc.colaboradorTarefa.mockRejectedValue(new ErroRpc('tarefa_inexistente', 'Tarefa não encontrada'))
    await abrir()
    const caixa = await screen.findByRole('checkbox', { name: 'Repor vitrine de isqueiros' })
    expect(caixa).toBeChecked()
    fireEvent.click(caixa)
    await waitFor(() => expect(caixa).not.toBeChecked())
    expect(screen.getByRole('status')).toHaveTextContent('Tarefa não encontrada')
  })

  test('C02 · copiar o link: /loja/pnz/v/carla, com o endereço do site', async () => {
    const copiar = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: copiar }, configurable: true })
    await abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Copiar meu link' }))
    await waitFor(() => expect(copiar).toHaveBeenCalledWith(`${window.location.origin}/loja/pnz/v/carla`))
    expect(await screen.findByText('Link copiado')).toBeInTheDocument()
  })

  test('C02 · sessão expirada no servidor: apaga a sessão local e leva para a C01 com o aviso', async () => {
    rpc.colaboradorInicio.mockRejectedValue(new ErroRpc('sessao_expirada', 'Sessão expirada. Entre de novo com o seu PIN'))
    const r = renderTela(rota)
    await waitFor(() => expect(r.rotaAtual()).toBe(caminhoColaborador.entrar))
    expect(lerSessao()).toBeNull()
    expect(sessionStorage.getItem(CHAVE_AVISO)).toContain('Sessão expirada')
  })

  test('C02 · falha de rede: mostra o erro com "Tentar de novo", que busca outra vez', async () => {
    rpc.colaboradorComissoes.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    await abrir()
    const erro = await screen.findByRole('alert')
    expect(erro).toHaveTextContent('Sem conexão com o servidor')
    fireEvent.click(within(erro).getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('R$ 38,01')).toBeInTheDocument()
    expect(rpc.colaboradorComissoes).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  test('C02 · sair apaga a sessão no aparelho e avisa o banco', async () => {
    const r = await abrir()
    await screen.findByText('R$ 38,01')
    fireEvent.click(screen.getAllByRole('button', { name: 'Sair' })[0])
    await waitFor(() => expect(r.rotaAtual()).toBe(caminhoColaborador.entrar))
    expect(lerSessao()).toBeNull()
    expect(rpc.colaboradorSair).toHaveBeenCalledWith({ p_sessao: TOKEN_EXEMPLO })
  })
})

describe('C02 · contas do resumo', () => {
  const agora = new Date('2026-11-25T17:30:00-03:00')

  test('C02 · concluídos do mês: 10 pedidos, R$ 1.208,90 em 10 vendas → ticket R$ 120,89', () => {
    expect(concluidosDoMes(PEDIDOS_EXEMPLO, agora)).toHaveLength(10)
    expect(ticketMedio(PEDIDOS_EXEMPLO, agora)).toEqual({ qtd: 10, ticket: 120.89 })
  })

  test('C02 · sem vendas no mês o ticket é zero', () => {
    expect(ticketMedio([], agora)).toEqual({ qtd: 0, ticket: 0 })
  })

  test('C02 · conclusão no dia 1º às 00:30 de Recife é do mês novo (fuso da loja, não o UTC)', () => {
    const p = { ...PEDIDOS_EXEMPLO[4], concluido_em: '2026-12-01T00:30:00-03:00' }
    expect(concluidosDoMes([p], new Date('2026-12-01T10:00:00-03:00'))).toHaveLength(1)
    expect(concluidosDoMes([p], new Date('2026-11-30T23:00:00-03:00'))).toHaveLength(0)
  })

  test('C02 · gráfico: soma por dia concluído e zero nos dias sem venda', () => {
    const dias = ['2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22']
    expect(vendasPorDia(PEDIDOS_EXEMPLO, dias)).toEqual([
      { dia: '2026-11-19', valor: 209 },
      { dia: '2026-11-20', valor: 100 },
      { dia: '2026-11-21', valor: 90.25 },
      { dia: '2026-11-22', valor: 0 },
    ])
  })

  test('C02 · escala do eixo: degrau de 50, 100 ou 200 conforme o maior valor', () => {
    expect(escalaDoEixo([10])).toEqual({ topo: 50, degrau: 50 })
    expect(escalaDoEixo([209])).toEqual({ topo: 300, degrau: 100 })
    expect(escalaDoEixo([1200])).toEqual({ topo: 1200, degrau: 200 })
  })
})
