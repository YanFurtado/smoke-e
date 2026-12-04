import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { JanelaMovimento } from '../D20/JanelaMovimento'
import type { ContaAPagar } from './banco'

const AGORA = '2026-11-24T17:45:00-03:00'
const CAIXA = { id: 'cx-1', aberto_em: '2026-11-24T07:58:00-03:00', usuario_id: 'u-arthur', usuario_nome: 'Arthur', fundo_troco: 200 }
const INFO = { terminal: { id: TERMINAL_01.id, numero: 1, nome: 'Terminal 01', serie_nfce: 1, ativo: true }, loja: { id: 'loja-pnz' } }

const conta = (mudar: Partial<ContaAPagar>): ContaAPagar => ({
  id: 'cp-1',
  fornecedor: 'Distribuidora Sertão Tabacaria',
  descricao: 'Compra de seda',
  documento: 'NF-e 001.245',
  valor: 380,
  pagoValor: 0,
  falta: 380,
  vencimento: '2026-11-26',
  vencida: false,
  ...mudar,
})
const CONTAS: ContaAPagar[] = [
  conta({}),
  conta({ id: 'cp-2', fornecedor: 'Zomo Brasil Comércio', documento: 'NF-e 88.412', valor: 1240, falta: 1240, vencimento: '2026-12-02' }),
  conta({ id: 'cp-3', fornecedor: 'Papelito Indústria', documento: 'NF-e 5.310', valor: 615.5, falta: 615.5, vencimento: '2026-12-10' }),
]

const m = vi.hoisted(() => ({
  situacao: { situacao: 'aberto' as string, caixa: null as unknown, info: null as unknown },
  lerCaixa: vi.fn(),
  lancarMovimento: vi.fn(),
  listarAutorizadores: vi.fn(),
  pedirToken: vi.fn(),
  listarContasAPagar: vi.fn(),
  lancarSangriaFornecedor: vi.fn(),
}))

vi.mock('@/apps/caixa/movimentos/D01', () => ({
  useSituacaoCaixa: () => ({ ...m.situacao, ultimoFechado: null, erro: null, recarregar: async () => {} }),
}))
vi.mock('../D20/banco', () => ({
  lerCaixa: m.lerCaixa,
  lancarMovimento: m.lancarMovimento,
  listarAutorizadores: m.listarAutorizadores,
  pedirToken: m.pedirToken,
}))
vi.mock('./banco', () => ({
  listarContasAPagar: m.listarContasAPagar,
  lancarSangriaFornecedor: m.lancarSangriaFornecedor,
}))

function montar() {
  const aoFechar = vi.fn()
  const aoConcluir = vi.fn()
  render(
    <MemoryRouter initialEntries={['/caixa']}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date(AGORA))} monotonico={() => Date.now()} />}>
          <Route index element={<JanelaMovimento tipo="sangria" aberta aoFechar={aoFechar} aoConcluir={aoConcluir} />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
  return { aoFechar, aoConcluir }
}

/** Abre a janela e passa para "Pagamento a fornecedor". */
async function abrirFornecedor() {
  const props = montar()
  const j = await screen.findByRole('dialog', { name: 'Sangria' })
  await within(j).findByText('R$ 1.559,50')
  fireEvent.click(within(j).getByRole('radio', { name: 'Pagamento a fornecedor' }))
  return { ...props, j }
}

const linhaDa = (j: HTMLElement, nome: string) => within(j).getByRole('row', { name: new RegExp(nome) })
const escolher = async (j: HTMLElement, nome: string) => {
  await within(j).findByText(nome)
  fireEvent.click(linhaDa(j, nome))
}
const justificar = (j: HTMLElement, texto = 'Entregador da Distribuidora Sertão, nota 001.245') =>
  fireEvent.change(within(j).getByRole('textbox', { name: 'Justificativa' }), { target: { value: texto } })
const confirmar = (j: HTMLElement) => fireEvent.click(within(j).getByRole('button', { name: /Confirmar sangria/ }))

beforeEach(() => {
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', terminal: TERMINAL_01, permissoes: ['caixa.sangria', 'caixa.suprimento'] })
  m.situacao = { situacao: 'aberto', caixa: CAIXA, info: INFO }
  m.lerCaixa.mockReset().mockResolvedValue({ gaveta: 1559.5, movimentos: [] })
  m.lancarMovimento.mockReset().mockResolvedValue('mov-banco')
  m.lancarSangriaFornecedor.mockReset().mockResolvedValue('mov-forn')
  m.listarContasAPagar.mockReset().mockResolvedValue(CONTAS)
  m.listarAutorizadores.mockReset().mockResolvedValue([{ id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' }])
  m.pedirToken.mockReset().mockResolvedValue('tok-1')
})
afterEach(() => reiniciarSessaoTeste())

describe('D20b · Sangria para pagar fornecedor (P9)', () => {
  it('CX-02 · a sangria escolhe o destino: Conta do banco já marcada; Pagamento a fornecedor mostra as contas a pagar em aberto', async () => {
    const { j } = await abrirFornecedor()
    expect(within(j).getByRole('radio', { name: 'Pagamento a fornecedor' })).toBeChecked()
    expect(m.listarContasAPagar).toHaveBeenCalledWith('loja-pnz')
    const tabela = await within(j).findByRole('grid', { name: 'Contas a pagar em aberto' })
    for (const t of ['Fornecedor', 'Documento', 'Vencimento', 'Valor']) expect(within(tabela).getByRole('columnheader', { name: t })).toBeInTheDocument()
    const primeira = linhaDa(j, 'Distribuidora Sertão Tabacaria')
    expect(primeira).toHaveTextContent('NF-e 001.245')
    expect(primeira).toHaveTextContent('26/11/2026')
    expect(primeira).toHaveTextContent('380,00')
    expect(linhaDa(j, 'Zomo Brasil Comércio')).toHaveTextContent('1.240,00')
    expect(within(j).getByRole('button', { name: /Confirmar sangria/ })).toBeInTheDocument()
  })

  it('FI-04 · escolher a conta preenche o valor com o que falta e mostra a gaveta depois', async () => {
    const { j } = await abrirFornecedor()
    await escolher(j, 'Distribuidora Sertão Tabacaria')
    expect(within(j).getByRole('textbox', { name: 'Valor' })).toHaveValue('380,00')
    expect(within(j).getByText('Gaveta depois')).toBeInTheDocument()
    expect(within(j).getByText('R$ 1.179,50')).toBeInTheDocument()
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: '100' } })
    expect(within(j).getByText('R$ 1.459,50')).toBeInTheDocument()
  })

  it('FI-04 · a sangria vai pela RPC com o destino de fornecedor e a conta; a baixa é do banco, na mesma transação', async () => {
    const { j, aoFechar, aoConcluir } = await abrirFornecedor()
    await escolher(j, 'Distribuidora Sertão Tabacaria')
    justificar(j)
    confirmar(j)
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.lancarSangriaFornecedor).toHaveBeenCalledWith('cx-1', 'cp-1', 380, 'Entregador da Distribuidora Sertão, nota 001.245', null)
    expect(m.lancarMovimento).not.toHaveBeenCalled()
    expect(aoConcluir).toHaveBeenCalledWith('mov-forn', 380)
  })

  it('FI-04 · pagamento parcial: o valor pode ser menor que a conta e a conta mostra o que falta', async () => {
    m.listarContasAPagar.mockResolvedValue([conta({ pagoValor: 740, falta: 500, valor: 1240, fornecedor: 'Zomo Brasil Comércio', id: 'cp-9' })])
    const { j, aoFechar } = await abrirFornecedor()
    expect(await within(j).findByText('Já pago R$ 740,00 · falta R$ 500,00')).toBeInTheDocument()
    fireEvent.click(linhaDa(j, 'Zomo Brasil Comércio'))
    expect(within(j).getByRole('textbox', { name: 'Valor' })).toHaveValue('500,00')
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: '200' } })
    justificar(j, 'Parcela do pedido')
    confirmar(j)
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.lancarSangriaFornecedor).toHaveBeenCalledWith('cx-1', 'cp-9', 200, 'Parcela do pedido', null)
  })

  it('FI-04 · sem escolher a conta não envia: pede a conta a pagar', async () => {
    const { j } = await abrirFornecedor()
    await within(j).findByText('Zomo Brasil Comércio')
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: '50' } })
    justificar(j)
    confirmar(j)
    expect(await within(j).findByText('Escolha a conta a pagar')).toBeInTheDocument()
    expect(m.lancarSangriaFornecedor).not.toHaveBeenCalled()
  })

  it('FI-04 · valor acima do que falta pagar: avisa antes de enviar', async () => {
    const { j } = await abrirFornecedor()
    await escolher(j, 'Distribuidora Sertão Tabacaria')
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: '400' } })
    justificar(j)
    confirmar(j)
    expect(await within(j).findByText('O valor passa do que falta pagar da conta (R$ 380,00)')).toBeInTheDocument()
    expect(m.lancarSangriaFornecedor).not.toHaveBeenCalled()
  })

  it('FI-04 · conta que o banco diz não estar mais em aberto: tira a escolha e relê as contas', async () => {
    m.lancarSangriaFornecedor.mockRejectedValue(new ErroRpc('conta_invalida', 'Escolha a conta a pagar em aberto'))
    const { j, aoFechar } = await abrirFornecedor()
    await escolher(j, 'Distribuidora Sertão Tabacaria')
    justificar(j)
    confirmar(j)
    expect(await within(j).findByText('Escolha a conta a pagar em aberto')).toBeInTheDocument()
    expect(aoFechar).not.toHaveBeenCalled()
    await waitFor(() => expect(m.listarContasAPagar).toHaveBeenCalledTimes(2))
    expect(linhaDa(j, 'Distribuidora Sertão Tabacaria')).not.toHaveAttribute('aria-selected', 'true')
  })

  it('FI-04 · sem conta em aberto: diz que não há e não deixa enviar', async () => {
    m.listarContasAPagar.mockResolvedValue([])
    const { j } = await abrirFornecedor()
    expect(await within(j).findByText('Nenhuma conta a pagar em aberto')).toBeInTheDocument()
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: '50' } })
    justificar(j)
    confirmar(j)
    expect(await within(j).findByText('Escolha a conta a pagar')).toBeInTheDocument()
    expect(m.lancarSangriaFornecedor).not.toHaveBeenCalled()
  })

  it('FI-04 · falha ao ler as contas: aviso com Tentar de novo', async () => {
    m.listarContasAPagar.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor')).mockResolvedValue(CONTAS)
    const { j } = await abrirFornecedor()
    expect(await within(j).findByText('Não foi possível carregar as contas a pagar')).toBeInTheDocument()
    fireEvent.click(within(j).getByRole('button', { name: 'Tentar de novo' }))
    expect(await within(j).findByText('Zomo Brasil Comércio')).toBeInTheDocument()
    expect(m.listarContasAPagar).toHaveBeenCalledTimes(2)
  })

  it('FI-04 · vencida aparece em vermelho; com muitas contas aparece a busca por fornecedor ou nota, sem acento', async () => {
    const muitas = Array.from({ length: 8 }, (_, i) => conta({ id: `cp-${i}`, fornecedor: i === 5 ? 'Comércio São João' : `Fornecedor ${i}`, documento: `NF-e ${i}00`, vencida: i === 0 }))
    m.listarContasAPagar.mockResolvedValue(muitas)
    const { j } = await abrirFornecedor()
    await within(j).findByText('Fornecedor 0')
    expect(within(linhaDa(j, 'Fornecedor 0')).getByText('26/11/2026')).toHaveClass('text-erro')
    fireEvent.change(within(j).getByRole('textbox', { name: 'Buscar conta a pagar' }), { target: { value: 'sao joao' } })
    expect(within(j).getByText('Comércio São João')).toBeInTheDocument()
    expect(within(j).queryByText('Fornecedor 0')).toBeNull()
  })

  it('FI-04 · sem a permissão: senha do supervisor com o fornecedor no motivo e repete com o token', async () => {
    m.lancarSangriaFornecedor.mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Esta função pede a senha do supervisor', 'caixa.sangria')).mockResolvedValueOnce('mov-forn')
    const { j, aoFechar } = await abrirFornecedor()
    await escolher(j, 'Distribuidora Sertão Tabacaria')
    justificar(j, 'Nota 001.245')
    confirmar(j)
    const senha = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    expect(within(senha).getByText('Sangria de R$ 380,00 a Distribuidora Sertão Tabacaria')).toBeInTheDocument()
    fireEvent.change(within(senha).getByLabelText('Senha de Carla'), { target: { value: '4321' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.pedirToken).toHaveBeenCalledWith('caixa.sangria', 'u-carla', '4321', 'Sangria de R$ 380,00 a Distribuidora Sertão Tabacaria · Nota 001.245')
    expect(m.lancarSangriaFornecedor).toHaveBeenLastCalledWith('cx-1', 'cp-1', 380, 'Nota 001.245', 'tok-1')
  })

  it('FI-04 · voltar para Conta do banco: grava como sangria comum, sem conta a pagar', async () => {
    const { j, aoFechar } = await abrirFornecedor()
    await escolher(j, 'Distribuidora Sertão Tabacaria')
    fireEvent.click(within(j).getByRole('radio', { name: 'Conta do banco' }))
    expect(within(j).queryByRole('grid', { name: 'Contas a pagar em aberto' })).toBeNull()
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: '300' } })
    justificar(j, 'Depósito')
    fireEvent.click(within(j).getByRole('button', { name: /Confirmar/ }))
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.lancarMovimento).toHaveBeenCalledWith('sangria', 'cx-1', 300, 'Depósito', null)
    expect(m.lancarSangriaFornecedor).not.toHaveBeenCalled()
  })
})

describe('D20b · sem p_uuid_local: trava e conferência no banco', () => {
  const NOVO = { id: 'm-forn', tipo: 'sangria', valor: 380, justificativa: 'Nota 001.245', destino: 'pagamento_fornecedor' }

  it('FI-04 · dois Enter no mesmo instante pagam a conta uma vez só', async () => {
    let liberar!: (id: string) => void
    m.lancarSangriaFornecedor.mockReturnValue(new Promise<string>((r) => (liberar = r)))
    const { j, aoFechar } = await abrirFornecedor()
    await escolher(j, 'Distribuidora Sertão Tabacaria')
    justificar(j, 'Nota 001.245')
    const just = within(j).getByRole('textbox', { name: 'Justificativa' })
    act(() => {
      fireEvent.keyDown(just, { key: 'Enter' })
      fireEvent.keyDown(just, { key: 'Enter' })
    })
    expect(m.lancarSangriaFornecedor).toHaveBeenCalledTimes(1)
    await act(async () => liberar('mov-forn'))
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.lancarSangriaFornecedor).toHaveBeenCalledTimes(1)
  })

  it('FI-04 · resposta perdida: não paga de novo; relê o caixa e conclui porque a sangria a fornecedor está lá', async () => {
    m.lerCaixa.mockReset().mockResolvedValueOnce({ gaveta: 1559.5, movimentos: [] }).mockResolvedValue({ gaveta: 1179.5, movimentos: [NOVO] })
    m.lancarSangriaFornecedor.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    const { j, aoFechar, aoConcluir } = await abrirFornecedor()
    await escolher(j, 'Distribuidora Sertão Tabacaria')
    justificar(j, 'Nota 001.245')
    confirmar(j)
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.lancarSangriaFornecedor).toHaveBeenCalledTimes(1)
    expect(aoConcluir).toHaveBeenCalledWith('m-forn', 380)
  })

  it('FI-04 · sangria igual, mas para a conta do banco, não é tomada pelo pagamento a fornecedor', async () => {
    const banco = { ...NOVO, id: 'm-banco', destino: 'conta_banco' }
    m.lerCaixa.mockReset().mockResolvedValueOnce({ gaveta: 1559.5, movimentos: [] }).mockResolvedValue({ gaveta: 1179.5, movimentos: [banco] })
    m.lancarSangriaFornecedor.mockRejectedValue(new ErroRpc('erro_servidor', 'Erro no servidor. Tente de novo'))
    const { j, aoFechar } = await abrirFornecedor()
    await escolher(j, 'Distribuidora Sertão Tabacaria')
    justificar(j, 'Nota 001.245')
    confirmar(j)
    expect(await within(j).findByText('O servidor não respondeu e a sangria não foi gravada. Pode confirmar de novo')).toBeInTheDocument()
    expect(aoFechar).not.toHaveBeenCalled()
  })

  it('FI-04 · resposta perdida e leitura sem resposta: continua travado e o botão Conferir de novo resolve', async () => {
    m.lerCaixa
      .mockReset()
      .mockResolvedValueOnce({ gaveta: 1559.5, movimentos: [] })
      .mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
      .mockResolvedValue({ gaveta: 1179.5, movimentos: [NOVO] })
    m.lancarSangriaFornecedor.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    const { j, aoFechar } = await abrirFornecedor()
    await escolher(j, 'Distribuidora Sertão Tabacaria')
    justificar(j, 'Nota 001.245')
    confirmar(j)
    expect(await within(j).findByText('Não deu para conferir se a sangria foi gravada')).toBeInTheDocument()
    expect(within(j).getByRole('button', { name: /Confirmar sangria/ })).toBeDisabled()
    expect(within(j).getByRole('radio', { name: 'Conta do banco' })).toBeDisabled()
    fireEvent.click(within(j).getByRole('button', { name: 'Conferir de novo' }))
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.lancarSangriaFornecedor).toHaveBeenCalledTimes(1)
  })
})
