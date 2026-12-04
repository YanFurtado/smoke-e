import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => ({ financeiro: vi.fn(), pagar: vi.fn(), salvar: vi.fn(), pedidos: vi.fn(), contas: vi.fn() }))
vi.mock('@/lib/rpc', async (original) => {
  const ex = (await import('../_comum/exemplos-rpc')).rpcDonosExemplo()
  rpc.financeiro.mockImplementation(ex.donosFinanceiro)
  rpc.pedidos.mockImplementation(ex.donosPedidos)
  return {
    ...(await original<object>()),
    donosFinanceiro: rpc.financeiro,
    donosPedidos: rpc.pedidos,
    pagarConta: rpc.pagar,
    salvarContaPagar: rpc.salvar,
  }
})
vi.mock('../_comum/dados', async (original) => ({ ...(await original<object>()), contasDaLoja: rpc.contas }))
vi.mock('../_comum/tempoReal', () => ({ assinarPedidos: () => () => undefined }))
vi.mock('../_comum/useAgora', () => ({ useAgora: () => '2026-11-30T10:00:00-03:00' }))

import { ErroRpc } from '@/lib/rpc'
import { CONTAS_EXEMPLO, financeiroExemplo, rpcDonosExemplo } from '../_comum/exemplos-rpc'
import { montarDonos } from '../_comum/testes'
import { lerDinheiro, montarDemonstrativo } from './demonstrativo'
import Financeiro from './Tela'
import rota from './rota'

const URL = '/loja/donos/financeiro'

async function abrir(url = URL, o: Partial<Parameters<typeof montarDonos>[1]> = {}) {
  const r = montarDonos(<Financeiro />, { url, ...o })
  await screen.findByRole('heading', { level: 1, name: 'Financeiro' })
  await screen.findByRole('region', { name: 'Contas a pagar' })
  return r
}

beforeEach(() => {
  const ex = rpcDonosExemplo()
  rpc.financeiro.mockReset().mockImplementation(ex.donosFinanceiro)
  rpc.pedidos.mockReset().mockImplementation(ex.donosPedidos)
  rpc.pagar.mockReset().mockResolvedValue(undefined)
  rpc.salvar.mockReset().mockResolvedValue('cp-novo')
  rpc.contas.mockReset().mockImplementation(async (lojaId: string) => CONTAS_EXEMPLO.filter((c) => c.loja_id === lojaId).sort((a, b) => a.nome.localeCompare(b.nome)))
})

describe('O03 · Financeiro', () => {
  it('O03 · rota /loja/donos/financeiro pede loja.painel', () => {
    expect(rota).toMatchObject({ codigo: 'O03', app: 'loja', caminho: 'donos/financeiro', permissao: 'loja.painel' })
  })

  it('O03 · resultado, receita, despesas e comissões a pagar do banco', async () => {
    await abrir()
    expect(rpc.financeiro).toHaveBeenCalledWith({ p_loja: 'ALL', p_periodo: 'mes' })
    // 6.315,30 − 3.473,42 − 13.201,00 = −10.359,12
    expect(screen.getAllByText('-R$ 10.359,12').length).toBe(2) // no cartão e no demonstrativo
    expect(screen.getByText('depois do custo dos produtos e das despesas')).toBeInTheDocument()
    expect(screen.getAllByText('R$ 6.315,30').length).toBeGreaterThan(0)
    expect(screen.getAllByText('R$ 13.201,00').length).toBeGreaterThan(0)
    expect(screen.getAllByText('R$ 96,28').length).toBeGreaterThan(0)
  })

  it('O03 · demonstrativo do período com o custo real dos produtos', async () => {
    await abrir()
    const dre = screen.getByRole('table', { name: 'Demonstrativo do período' })
    const linha = (nome: string) => within(dre).getByText(nome, { exact: false }).closest('tr')!
    expect(linha('Vendas brutas')).toHaveTextContent('R$ 6.386,00')
    expect(linha('(−) Descontos')).toHaveTextContent('−R$ 70,70')
    expect(linha('Receita')).toHaveTextContent('R$ 6.315,30')
    expect(linha('(−) Custo dos produtos')).toHaveTextContent('−R$ 3.473,42')
    expect(linha('Lucro bruto')).toHaveTextContent('R$ 2.841,88')
    expect(linha('(−) Despesas')).toHaveTextContent('−R$ 13.201,00')
    expect(linha('Resultado')).toHaveTextContent('-R$ 10.359,12')
    expect(screen.getByText(/As comissões a pagar \(R\$\s96,28\) não entram no resultado/)).toBeInTheDocument()
  })

  it('O03 · despesas por categoria em barras', async () => {
    await abrir()
    const cat = screen.getByRole('region', { name: 'Despesas por categoria' })
    expect(within(cat).getByText('Aluguel')).toBeInTheDocument()
    expect(within(cat).getByText('R$ 6.700,00')).toBeInTheDocument()
    expect(within(cat).getAllByRole('listitem').map((l) => l.textContent?.split('R$')[0])).toEqual(['Aluguel', 'Fornecedor', 'Energia', 'Marketing', 'Internet', 'Manutenção'])
  })

  it('O03 · contas a pagar com atraso e vencimento pela data do servidor', async () => {
    await abrir()
    const lista = screen.getByRole('region', { name: 'Contas a pagar' })
    expect(within(lista).getByText('R$ 13.115,00 em 8 contas')).toBeInTheDocument()
    const aluguel = within(lista).getAllByText('Aluguel da loja')[0].closest('li')!
    expect(aluguel).toHaveTextContent('Aluguel · Loja PNZ · vence 10/11')
    expect(aluguel).toHaveTextContent('Atrasada há 20 dias')
    const hoje = within(lista).getByText('Tráfego pago (Meta Ads)').closest('li')!
    expect(hoje).toHaveTextContent('vence hoje')
    expect(hoje).not.toHaveTextContent('Atrasada')
  })

  it('O03 · filtros de loja e período vão para o banco', async () => {
    const r = await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'LEM' }))
    await waitFor(() => expect(rpc.financeiro).toHaveBeenLastCalledWith({ p_loja: 'LEM', p_periodo: 'mes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hoje' }))
    await waitFor(() => expect(rpc.financeiro).toHaveBeenLastCalledWith({ p_loja: 'LEM', p_periodo: 'hoje' }))
    expect(r.rotaAtual()).toBe(`${URL}?loja=lem&periodo=hoje`)
  })

  it('O03 · pagar: com duas contas na loja nada vem marcado, o valor vem inteiro e a RPC recebe os ids', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Pagar Reposição de sedas \(distribuidor\), loja PNZ/ }))
    const j = await screen.findByRole('dialog', { name: 'Pagar conta' })
    await waitFor(() => expect(rpc.contas).toHaveBeenCalledWith('loja-pnz'))
    const conta = await within(j).findByRole('combobox', { name: 'Sai de qual conta' })
    await within(j).findByRole('option', { name: 'Banco PNZ' })
    expect(conta).toHaveValue('')
    expect(within(conta).getAllByRole('option').map((o) => o.textContent)).toEqual(['Escolha a conta', 'Banco PNZ', 'Caixa PNZ'])
    expect(within(j).getByLabelText('Valor a pagar (R$)')).toHaveValue('2150,00')
    // sem escolher a conta de onde sai o dinheiro, não paga
    fireEvent.click(within(j).getByRole('button', { name: 'Pagar' }))
    expect(await within(j).findByText('Escolha de qual conta sai o dinheiro')).toBeInTheDocument()
    expect(rpc.pagar).not.toHaveBeenCalled()
    fireEvent.change(conta, { target: { value: 'conta-pnz-caixa' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Pagar' }))
    await waitFor(() => expect(rpc.pagar).toHaveBeenCalledWith({ p_conta_pagar_id: 'cp-3', p_conta_id: 'conta-pnz-caixa', p_valor: 2150 }))
    expect(await screen.findByText(/Reposição de sedas \(distribuidor\) \(Loja PNZ\): R\$\s2\.150,00 pagos/)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Pagar conta' })).not.toBeInTheDocument())
    expect(rpc.financeiro.mock.calls.filter((c) => c[0].p_periodo === 'mes')).toHaveLength(2) // lê de novo depois de pagar
  })

  it('O03 · pagar só uma parte', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Pagar Aluguel da loja, loja LEM/ }))
    const j = await screen.findByRole('dialog', { name: 'Pagar conta' })
    await waitFor(() => expect(rpc.contas).toHaveBeenCalledWith('loja-lem'))
    await within(j).findByRole('option', { name: 'Banco LEM' })
    fireEvent.change(within(j).getByRole('combobox', { name: 'Sai de qual conta' }), { target: { value: 'conta-lem-banco' } })
    fireEvent.change(within(j).getByLabelText('Valor a pagar (R$)'), { target: { value: '1.000,50' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Pagar' }))
    await waitFor(() => expect(rpc.pagar).toHaveBeenCalledWith({ p_conta_pagar_id: 'cp-2', p_conta_id: 'conta-lem-banco', p_valor: 1000.5 }))
  })

  it('O03 · valor zero, maior que o que falta ou vazio não chama a RPC', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Pagar Energia, loja PNZ/ }))
    const j = await screen.findByRole('dialog', { name: 'Pagar conta' })
    await within(j).findByRole('option', { name: 'Banco PNZ' })
    const campo = within(j).getByLabelText('Valor a pagar (R$)')
    fireEvent.change(campo, { target: { value: '0' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Pagar' }))
    expect(await within(j).findByText('Informe um valor maior que zero')).toBeInTheDocument()
    fireEvent.change(campo, { target: { value: '700,00' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Pagar' }))
    expect(await within(j).findByText(/O valor passa do que falta pagar \(R\$\s640,00\)/)).toBeInTheDocument()
    expect(rpc.pagar).not.toHaveBeenCalled()
  })

  it('O03 · recusa do banco ao pagar aparece na janela e a janela continua aberta', async () => {
    rpc.pagar.mockRejectedValue(new ErroRpc('conta_invalida', 'Conta não encontrada ou já paga'))
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Pagar Energia, loja PNZ/ }))
    const j = await screen.findByRole('dialog', { name: 'Pagar conta' })
    await within(j).findByRole('option', { name: 'Banco PNZ' })
    fireEvent.change(within(j).getByRole('combobox', { name: 'Sai de qual conta' }), { target: { value: 'conta-pnz-banco' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Pagar' }))
    expect(await within(j).findByText('Conta não encontrada ou já paga')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Pagar conta' })).toBeInTheDocument()
  })

  it('O03 · Esc fecha a janela de pagar sem gravar', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Pagar Energia, loja PNZ/ }))
    await screen.findByRole('dialog', { name: 'Pagar conta' })
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Pagar conta' })).not.toBeInTheDocument())
    expect(rpc.pagar).not.toHaveBeenCalled()
  })

  it('O03 · lançar despesa manda loja, categoria, valor e vencimento (hoje, do servidor) para salvar_conta_pagar', async () => {
    await abrir()
    const form = screen.getByRole('form', { name: 'Lançar despesa' })
    expect(within(form).getByLabelText('Vencimento')).toHaveValue('2026-11-30')
    fireEvent.change(within(form).getByLabelText('Descrição'), { target: { value: ' Conta de energia ' } })
    fireEvent.change(within(form).getByLabelText('Loja'), { target: { value: 'loja-lem' } })
    fireEvent.change(within(form).getByLabelText('Valor (R$)'), { target: { value: '1.234,56' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Lançar' }))
    await waitFor(() =>
      expect(rpc.salvar).toHaveBeenCalledWith({
        p_id: null,
        p_loja_id: 'loja-lem',
        p_dados: { descricao: 'Conta de energia', categoria: 'Energia', valor: 1234.56, vencimento: '2026-11-30' },
      }),
    )
    expect(await screen.findByText('Conta de energia: lançada em contas a pagar')).toBeInTheDocument()
    expect(within(form).getByLabelText('Descrição')).toHaveValue('')
  })

  it('O03 · lançar com campo faltando avisa e não chama a RPC; recusa do banco aparece no formulário', async () => {
    await abrir()
    const form = screen.getByRole('form', { name: 'Lançar despesa' })
    fireEvent.click(within(form).getByRole('button', { name: 'Lançar' }))
    expect(await within(form).findByText('Preencha descrição, valor e vencimento.')).toBeInTheDocument()
    expect(rpc.salvar).not.toHaveBeenCalled()
    rpc.salvar.mockRejectedValueOnce(new ErroRpc('sem_permissao', 'Você não tem permissão para esta função'))
    fireEvent.change(within(form).getByLabelText('Descrição'), { target: { value: 'Luz' } })
    fireEvent.change(within(form).getByLabelText('Valor (R$)'), { target: { value: '10' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Lançar' }))
    expect(await within(form).findByText('Você não tem permissão para esta função')).toBeInTheDocument()
  })

  it('O03 · no celular mostra 4 contas e "Ver as 8 contas" abre o resto', async () => {
    // @ts-expect-error matchMedia que nunca casa: celular
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
    try {
      await abrir()
      const lista = screen.getByRole('region', { name: 'Contas a pagar' })
      expect(within(lista).getAllByRole('listitem')).toHaveLength(4)
      fireEvent.click(within(lista).getByRole('button', { name: 'Ver as 8 contas' }))
      expect(within(lista).getAllByRole('listitem')).toHaveLength(8)
      expect(within(lista).getByRole('button', { name: 'Ver menos' })).toBeInTheDocument()
    } finally {
      // @ts-expect-error volta ao jsdom puro
      delete window.matchMedia
    }
  })

  it('O03 · sem contas em aberto e sem despesas', async () => {
    rpc.financeiro.mockImplementation(async () => ({ ...financeiroExemplo(), a_pagar: [], despesas_por_categoria: [], despesas: 0 }))
    montarDonos(<Financeiro />, { url: URL })
    expect(await screen.findByText('Nenhuma conta em aberto.')).toBeInTheDocument()
    expect(screen.getByText('Sem despesas no período.')).toBeInTheDocument()
  })

  it('O03 · erro do banco: mostra o texto e "Tentar de novo"', async () => {
    rpc.financeiro.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    montarDonos(<Financeiro />, { url: URL })
    expect((await screen.findAllByRole('alert'))[0]).toHaveTextContent('Sem conexão com o servidor')
    fireEvent.click(screen.getAllByRole('button', { name: 'Tentar de novo' })[0])
    expect(await screen.findByRole('region', { name: 'Contas a pagar' })).toBeInTheDocument()
  })

  it('O03 · sem loja.painel: "Sem acesso" e nada é consultado', async () => {
    montarDonos(<Financeiro />, { url: URL, permissoes: ['loja.pedidos'] })
    expect(await screen.findByRole('heading', { name: 'Sem acesso a esta tela' })).toBeInTheDocument()
    expect(rpc.financeiro).not.toHaveBeenCalled()
  })
})

describe('O03 · contas do demonstrativo', () => {
  it('O03 · resultado = receita − custo − despesas, em centavos', () => {
    const d = montarDemonstrativo({ ...financeiroExemplo(), receita: 0.3, custo_produtos: 0.1, despesas: 0.1 })
    expect(d.resultado).toBe(0.1)
    expect(d.lucroBruto).toBe(0.2)
  })

  it('O03 · lê dinheiro digitado: vírgula, ponto de milhar, R$ e lixo', () => {
    expect(lerDinheiro('10,5')).toBe(10.5)
    expect(lerDinheiro('1.234,56')).toBe(1234.56)
    expect(lerDinheiro('1234.56')).toBe(1234.56)
    expect(lerDinheiro('1.234')).toBe(1234)
    expect(lerDinheiro('R$ 2.150,00')).toBe(2150)
    expect(lerDinheiro('0')).toBeNull()
    expect(lerDinheiro('')).toBeNull()
    expect(lerDinheiro('abc')).toBeNull()
  })
})
