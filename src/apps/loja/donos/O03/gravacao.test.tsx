// O03 · gravar com cuidado: pagar_conta e salvar_conta_pagar não têm p_uuid_local. Trava contra duplo envio e, com a
// resposta perdida, a tela relê o banco antes de afirmar. E erro de leitura nunca vira zero.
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
import { conferirLancamento, conferirPagamento, LIMITE_A_PAGAR } from './conferencia'
import { validarFinanceiro } from './demonstrativo'
import Financeiro from './Tela'

const URL = '/loja/donos/financeiro'
type APagar = ReturnType<typeof financeiroExemplo>['a_pagar']
const SEM_CONEXAO = new ErroRpc('sem_conexao', 'Sem conexão com o servidor')

async function abrir() {
  montarDonos(<Financeiro />, { url: URL })
  await screen.findByRole('heading', { level: 1, name: 'Financeiro' })
  await screen.findByRole('region', { name: 'Contas a pagar' })
}

beforeEach(() => {
  const ex = rpcDonosExemplo()
  rpc.financeiro.mockReset().mockImplementation(ex.donosFinanceiro)
  rpc.pedidos.mockReset().mockImplementation(ex.donosPedidos)
  rpc.pagar.mockReset().mockResolvedValue(undefined)
  rpc.salvar.mockReset().mockResolvedValue('cp-novo')
  rpc.contas.mockReset().mockImplementation(async (lojaId: string) => CONTAS_EXEMPLO.filter((c) => c.loja_id === lojaId).sort((a, b) => a.nome.localeCompare(b.nome)))
})

async function abrirPagar(nome: RegExp, contaDeSaida: string) {
  await abrir()
  fireEvent.click(screen.getByRole('button', { name: nome }))
  const j = await screen.findByRole('dialog', { name: 'Pagar conta' })
  await within(j).findAllByRole('option', { name: /Banco|Caixa/ })
  fireEvent.change(within(j).getByRole('combobox', { name: 'Sai de qual conta' }), { target: { value: contaDeSaida } })
  return j
}

/** O banco depois da gravação: a lista de contas a pagar muda como o teste quer (só depois que a RPC de escrita foi chamada). */
function bancoDepois(alterar: (lista: APagar) => APagar) {
  rpc.financeiro.mockImplementation(async () => {
    const f = financeiroExemplo()
    return rpc.pagar.mock.calls.length || rpc.salvar.mock.calls.length ? { ...f, a_pagar: alterar(f.a_pagar) } : f
  })
}

describe('O03 · pagar com cuidado', () => {
  it('O03 · dois cliques seguidos em Pagar mandam uma RPC só', async () => {
    let solta: () => void = () => undefined
    rpc.pagar.mockImplementation(() => new Promise<void>((r) => (solta = r)))
    const j = await abrirPagar(/Pagar Energia, loja PNZ/, 'conta-pnz-caixa')
    const botao = within(j).getByRole('button', { name: 'Pagar' })
    fireEvent.click(botao)
    fireEvent.click(botao)
    fireEvent.submit(j.querySelector('form')!)
    await waitFor(() => expect(rpc.pagar).toHaveBeenCalledTimes(1))
    solta()
    await screen.findByText(/Energia \(Loja PNZ\): R\$\s640,00 pagos/)
    expect(rpc.pagar).toHaveBeenCalledTimes(1)
  })

  it('O03 · resposta perdida: a conta saiu da lista, então o banco diz que foi paga', async () => {
    rpc.pagar.mockRejectedValue(SEM_CONEXAO)
    const j = await abrirPagar(/Pagar Energia, loja PNZ/, 'conta-pnz-caixa')
    bancoDepois((l) => l.filter((c) => c.id !== 'cp-5'))
    fireEvent.click(within(j).getByRole('button', { name: 'Pagar' }))
    expect(await screen.findByText('Energia (Loja PNZ): conta paga (conferido no banco)')).toBeInTheDocument()
    expect(rpc.pagar).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Pagar conta' })).not.toBeInTheDocument())
  })

  it('O03 · resposta perdida com pagamento parcial gravado: diz quanto falta', async () => {
    rpc.pagar.mockRejectedValue(new ErroRpc('erro_servidor', 'Erro no servidor. Tente de novo'))
    const j = await abrirPagar(/Pagar Energia, loja PNZ/, 'conta-pnz-caixa')
    bancoDepois((l) => l.map((c) => (c.id === 'cp-5' ? { ...c, valor: 140 } : c)))
    fireEvent.change(within(j).getByLabelText('Valor a pagar (R$)'), { target: { value: '500' } })
    fireEvent.click(within(j).getByRole('button', { name: 'Pagar' }))
    expect(await screen.findByText(/Energia \(Loja PNZ\): pagamento gravado \(conferido no banco\)\. Faltam R\$\s140,00/)).toBeInTheDocument()
  })

  it('O03 · resposta perdida e conta igual no banco: não gravou, pode tentar de novo', async () => {
    rpc.pagar.mockRejectedValueOnce(SEM_CONEXAO).mockResolvedValue(undefined)
    const j = await abrirPagar(/Pagar Energia, loja PNZ/, 'conta-pnz-caixa')
    fireEvent.click(within(j).getByRole('button', { name: 'Pagar' }))
    expect(await within(j).findByText(/não foi gravado\. Pode tentar de novo/)).toBeInTheDocument()
    fireEvent.click(within(j).getByRole('button', { name: 'Pagar' }))
    await waitFor(() => expect(rpc.pagar).toHaveBeenCalledTimes(2))
    expect(await screen.findByText(/Energia \(Loja PNZ\): R\$\s640,00 pagos/)).toBeInTheDocument()
  })

  it('O03 · resposta perdida sem conseguir ler o banco: não deixa pagar de novo às cegas', async () => {
    rpc.pagar.mockRejectedValue(SEM_CONEXAO)
    const j = await abrirPagar(/Pagar Energia, loja PNZ/, 'conta-pnz-caixa')
    rpc.financeiro.mockRejectedValue(SEM_CONEXAO)
    fireEvent.click(within(j).getByRole('button', { name: 'Pagar' }))
    expect(await within(j).findByText(/Não foi possível confirmar se foi gravado/)).toBeInTheDocument()
    expect(within(j).queryByRole('button', { name: 'Pagar' })).not.toBeInTheDocument()
    expect(within(j).getByLabelText('Valor a pagar (R$)')).toBeDisabled()
    // voltou a rede e a conta saiu da lista: foi paga
    bancoDepois((l) => l.filter((c) => c.id !== 'cp-5'))
    fireEvent.click(within(j).getByRole('button', { name: 'Conferir de novo' }))
    expect(await screen.findByText('Energia (Loja PNZ): conta paga (conferido no banco)')).toBeInTheDocument()
    expect(rpc.pagar).toHaveBeenCalledTimes(1)
  })

  it('O03 · recusa de regra não dispara conferência: o texto do banco aparece e dá para corrigir', async () => {
    rpc.pagar.mockRejectedValue(new ErroRpc('valor_invalido', 'Valor maior que o que falta pagar'))
    const j = await abrirPagar(/Pagar Energia, loja PNZ/, 'conta-pnz-caixa')
    const leituras = rpc.financeiro.mock.calls.length
    fireEvent.click(within(j).getByRole('button', { name: 'Pagar' }))
    expect(await within(j).findByText('Valor maior que o que falta pagar')).toBeInTheDocument()
    expect(rpc.financeiro.mock.calls.length).toBe(leituras)
  })
})

describe('O03 · lançar despesa com cuidado', () => {
  const preencher = (form: HTMLElement, loja = 'loja-pnz') => {
    fireEvent.change(within(form).getByLabelText('Descrição'), { target: { value: 'Conta de energia' } })
    fireEvent.change(within(form).getByLabelText('Loja'), { target: { value: loja } })
    fireEvent.change(within(form).getByLabelText('Valor (R$)'), { target: { value: '640,00' } })
  }
  const contaNova = { id: 'cp-nova', descricao: 'Conta de energia', categoria: 'Energia', loja: 'PNZ', valor: 640, vencimento: '2026-11-30' }
  const formulario = async () => {
    await abrir()
    const form = screen.getByRole('form', { name: 'Lançar despesa' })
    preencher(form)
    return form
  }

  it('O03 · dois envios seguidos gravam uma despesa só', async () => {
    let solta: (id: string) => void = () => undefined
    rpc.salvar.mockImplementation(() => new Promise<string>((r) => (solta = r)))
    const form = await formulario()
    const botao = within(form).getByRole('button', { name: 'Lançar' })
    fireEvent.click(botao)
    fireEvent.click(botao)
    fireEvent.submit(form)
    await waitFor(() => expect(rpc.salvar).toHaveBeenCalledTimes(1))
    solta('cp-novo')
    await screen.findByText('Conta de energia: lançada em contas a pagar')
    expect(rpc.salvar).toHaveBeenCalledTimes(1)
  })

  it('O03 · resposta perdida e a conta nova está no banco: gravou', async () => {
    rpc.salvar.mockRejectedValue(SEM_CONEXAO)
    const form = await formulario()
    bancoDepois((l) => [...l, contaNova])
    fireEvent.click(within(form).getByRole('button', { name: 'Lançar' }))
    expect(await screen.findByText('Conta de energia: lançada em contas a pagar (conferido no banco)')).toBeInTheDocument()
    expect(rpc.salvar).toHaveBeenCalledTimes(1)
    expect(within(form).getByLabelText('Descrição')).toHaveValue('')
  })

  it('O03 · resposta perdida e nada novo no banco: não gravou, o formulário continua preenchido', async () => {
    rpc.salvar.mockRejectedValueOnce(SEM_CONEXAO).mockResolvedValue('cp-novo')
    const form = await formulario()
    fireEvent.click(within(form).getByRole('button', { name: 'Lançar' }))
    expect(await within(form).findByText(/a despesa não foi gravada\. Pode lançar de novo/)).toBeInTheDocument()
    expect(within(form).getByLabelText('Descrição')).toHaveValue('Conta de energia')
    fireEvent.click(within(form).getByRole('button', { name: 'Lançar' }))
    await waitFor(() => expect(rpc.salvar).toHaveBeenCalledTimes(2))
  })

  it('O03 · resposta perdida sem conseguir ler o banco: só deixa conferir', async () => {
    rpc.salvar.mockRejectedValue(SEM_CONEXAO)
    const form = await formulario()
    let leituras = 0
    rpc.financeiro.mockImplementation(async () => {
      if (rpc.salvar.mock.calls.length && ++leituras === 1) throw SEM_CONEXAO
      const f = financeiroExemplo()
      return rpc.salvar.mock.calls.length ? { ...f, a_pagar: [...f.a_pagar, contaNova] } : f
    })
    fireEvent.click(within(form).getByRole('button', { name: 'Lançar' }))
    expect(await within(form).findByText(/Não foi possível confirmar se foi gravado/)).toBeInTheDocument()
    expect(within(form).getByLabelText('Descrição')).toBeDisabled()
    fireEvent.click(within(form).getByRole('button', { name: 'Conferir de novo' }))
    expect(await screen.findByText('Conta de energia: lançada em contas a pagar (conferido no banco)')).toBeInTheDocument()
    expect(rpc.salvar).toHaveBeenCalledTimes(1)
  })

  it('O03 · sem conseguir ler as contas antes de enviar, não envia nada', async () => {
    const form = await formulario()
    rpc.financeiro.mockRejectedValue(SEM_CONEXAO)
    fireEvent.click(within(form).getByRole('button', { name: 'Lançar' }))
    expect(await within(form).findByText(/Nada foi lançado/)).toBeInTheDocument()
    expect(rpc.salvar).not.toHaveBeenCalled()
  })
})

describe('O03 · erro de leitura nunca vira zero', () => {
  it('O03 · valor que não é número no financeiro: mostra o erro, nenhum R$ 0,00', async () => {
    rpc.financeiro.mockImplementation(async () => ({ ...financeiroExemplo(), receita: null as unknown as number }))
    montarDonos(<Financeiro />, { url: URL })
    expect((await screen.findAllByRole('alert'))[0]).toHaveTextContent('O banco devolveu o financeiro incompleto')
    expect(screen.queryByText('R$ 0,00')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Contas a pagar' })).not.toBeInTheDocument()
  })

  it('O03 · erro ao trocar de loja não deixa os números da loja anterior na tela', async () => {
    await abrir()
    rpc.financeiro.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    fireEvent.click(screen.getByRole('button', { name: 'LEM' }))
    expect((await screen.findAllByRole('alert'))[0]).toHaveTextContent('Sem conexão com o servidor')
    expect(screen.queryByRole('region', { name: 'Contas a pagar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Demonstrativo do período' })).not.toBeInTheDocument()
  })

  it('O03 · link "Pagar na Equipe" só para quem tem loja.equipe', async () => {
    montarDonos(<Financeiro />, { url: URL, permissoes: ['loja.painel'] })
    await screen.findByRole('region', { name: 'Contas a pagar' })
    expect(screen.queryByRole('link', { name: 'Pagar na Equipe' })).not.toBeInTheDocument()
  })

  it('O03 · validarFinanceiro aceita o que o banco devolve e recusa o incompleto', () => {
    expect(validarFinanceiro(financeiroExemplo())).toEqual(financeiroExemplo())
    expect(() => validarFinanceiro(null)).toThrow()
    expect(() => validarFinanceiro({ ...financeiroExemplo(), a_pagar: undefined as never })).toThrow()
    expect(() => validarFinanceiro({ ...financeiroExemplo(), despesas: Number.NaN })).toThrow()
  })
})

describe('O03 · conferir pagamento e lançamento', () => {
  const antes = { id: 'a', descricao: 'Luz', categoria: 'Energia', loja: 'PNZ', valor: 100, vencimento: '2026-11-30' }

  it('O03 · conferirPagamento: paga, parcial, não gravou, indefinida', () => {
    expect(conferirPagamento(antes, [])).toEqual({ situacao: 'paga' })
    expect(conferirPagamento(antes, [{ ...antes, valor: 40 }])).toEqual({ situacao: 'parcial', falta: 40 })
    expect(conferirPagamento(antes, [antes])).toEqual({ situacao: 'nao_gravou' })
    expect(conferirPagamento(antes, null)).toEqual({ situacao: 'indefinida' })
  })

  it('O03 · conta que some de uma lista cheia (50) não prova que foi paga', () => {
    const cheia = Array.from({ length: LIMITE_A_PAGAR }, (_, i) => ({ ...antes, id: `x${i}` }))
    expect(conferirPagamento(antes, cheia)).toEqual({ situacao: 'indefinida' })
  })

  it('O03 · conferirLancamento compara quantas contas iguais havia antes e agora', () => {
    const dados = { descricao: 'Luz', categoria: 'Energia', loja: 'PNZ', valor: 100, vencimento: '2026-11-30' }
    expect(conferirLancamento(dados, [], [antes])).toBe('gravada')
    expect(conferirLancamento(dados, [antes], [antes])).toBe('nao_gravou') // já havia uma igual antes: nada novo
    expect(conferirLancamento(dados, [antes], [antes, { ...antes, id: 'b' }])).toBe('gravada')
    expect(conferirLancamento(dados, [], null)).toBe('indefinida')
    expect(conferirLancamento(dados, [], [{ ...antes, valor: 100.01 }])).toBe('nao_gravou')
  })
})
