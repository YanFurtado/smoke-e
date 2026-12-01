import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ErroRpc } from '@/lib/rpc'
import { IdentificarCliente, type IdentificarClienteProps } from './index'
import { buscaFalsa, CPF_MARIANA, fichaDe } from './dados-teste'
import { avisoAniversario, cpfValido, telefoneFormatado, tipoDigitado } from './formato'
import rota from './rota'

const rpc = vi.hoisted(() => ({
  buscarClientes: vi.fn(),
  fichaCliente: vi.fn(),
}))

vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  return { ...real, buscarClientes: rpc.buscarClientes, fichaCliente: rpc.fichaCliente }
})

function abrir(props: Partial<IdentificarClienteProps> = {}) {
  const funcoes = {
    aoEscolher: vi.fn(),
    aoFechar: vi.fn(),
    aoCadastrar: vi.fn(),
    aoVerHistorico: vi.fn(),
  }
  const r = render(<IdentificarCliente aberta {...funcoes} {...props} />)
  return { ...funcoes, unmount: r.unmount }
}

const busca = () => screen.getByRole('searchbox', { name: 'Buscar cliente' })
const digitar = (texto: string) => fireEvent.change(busca(), { target: { value: texto } })
const tecla = (key: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key })
const opcoes = () => screen.getAllByRole('option')

beforeEach(() => {
  rpc.buscarClientes.mockImplementation(async ({ p_texto }: { p_texto: string }) => buscaFalsa(p_texto))
  rpc.fichaCliente.mockImplementation(async ({ p_cliente_id }: { p_cliente_id: string }) => fichaDe(p_cliente_id))
})
afterEach(() => vi.clearAllMocks())

describe('D13 · Identificar cliente (F1)', () => {
  it('rota de desenvolvimento: código D13, permissão clientes.ver', () => {
    expect(rota).toMatchObject({ codigo: 'D13', app: 'caixa', permissao: 'clientes.ver' })
  })

  it('CL-01 · sem nada digitado, lista os últimos atendidos', async () => {
    abrir()
    expect(await screen.findByText('Últimos atendidos')).toBeInTheDocument()
    expect(rpc.buscarClientes).toHaveBeenCalledWith({ p_texto: '', p_limite: 20 })
    expect(opcoes()[0]).toHaveTextContent('Mariana Albuquerque')
    expect(screen.queryByTestId('tipo-busca')).not.toBeInTheDocument()
    expect(busca()).toHaveFocus()
  })

  it.each([
    ['123.456.789-09', 'CPF'],
    ['12345678909', 'CPF'],
    ['12.345.678/0001-95', 'CNPJ'],
    ['87 9910', 'Telefone'],
    ['(87) 99102-7754', 'Telefone'],
    ['mari', 'Nome'],
    ['MÁRIO', 'Nome'],
  ])('CL-01 · "%s" mostra a etiqueta %s', async (texto, rotulo) => {
    abrir()
    await screen.findByText('Últimos atendidos')
    digitar(texto)
    await waitFor(() => expect(screen.getByTestId('tipo-busca')).toHaveTextContent(rotulo))
  })

  it('CL-01 · tipo digitado segue a regra do banco (pontuação, dígitos do CPF)', () => {
    expect(tipoDigitado('')).toBe('recentes')
    expect(tipoDigitado('123.456.789-09')).toBe('cpf')
    expect(tipoDigitado('123.456.789-00')).toBe('telefone') // CPF inválido conta como telefone, igual ao banco
    expect(tipoDigitado('12345678000195')).toBe('cnpj')
    expect(tipoDigitado('87 99102')).toBe('telefone')
    expect(tipoDigitado('Mariana 2')).toBe('nome')
    expect(cpfValido('111.111.111-11')).toBe(false)
    expect(telefoneFormatado('87988412207')).toBe('(87) 98841-2207')
    expect(telefoneFormatado('8738611234')).toBe('(87) 3861-1234')
  })

  it('CL-01 · nome sem acento acha com acento e telefone sem pontuação acha o cliente', async () => {
    abrir()
    await screen.findByText('Últimos atendidos')
    digitar('mario')
    await waitFor(() => expect(opcoes()).toHaveLength(1))
    expect(opcoes()[0]).toHaveTextContent('Mário Sérgio Pacheco')
    digitar('879910')
    await waitFor(() => expect(opcoes()).toHaveLength(2))
    expect(rpc.buscarClientes).toHaveBeenLastCalledWith({ p_texto: '879910', p_limite: 20 })
  })

  it('CL-01 · busca por CPF mostra só "documento confere", nunca o número', async () => {
    abrir()
    await screen.findByText('Últimos atendidos')
    digitar('123.456.789-09')
    await screen.findByText('documento confere')
    expect(opcoes()).toHaveLength(1)
    expect(opcoes()[0]).toHaveTextContent(/Mariana Albuquerque.*documento confere/)
    await screen.findByRole('region', { name: 'Ficha de Mariana Albuquerque' })
    const dialogo = screen.getByRole('dialog')
    // o que está na tela, fora o campo de busca (onde o próprio operador digitou)
    expect(dialogo.textContent).not.toMatch(/123\.?456\.?789-?09/)
    expect(dialogo.textContent).not.toContain(CPF_MARIANA)
  })

  it('CL-01 · só nome e telefone: e-mail, cidade e nascimento da ficha não aparecem', async () => {
    abrir()
    const ficha = await screen.findByRole('region', { name: 'Ficha de Mariana Albuquerque' })
    const texto = screen.getByRole('dialog').textContent ?? ''
    expect(within(ficha).getAllByText('(87) 98841-2207').length).toBeGreaterThan(0)
    for (const proibido of ['mariana.alb@exemplo.com', 'Petrolina', '03/12/1997', '1997', 'PE', CPF_MARIANA]) {
      expect(texto).not.toContain(proibido)
    }
  })

  it('CL-01 · bolinho na lista e aviso "Aniversário em 3 dias" na ficha', async () => {
    abrir()
    const linha = await screen.findByRole('option', { name: /Mariana Albuquerque/ })
    expect(within(linha).getByRole('img', { name: 'Aniversário perto' })).toBeInTheDocument()
    const ficha = await screen.findByRole('region', { name: 'Ficha de Mariana Albuquerque' })
    expect(within(ficha).getByText('Aniversário em 3 dias')).toBeInTheDocument()
    expect(within(ficha).getByText('Completa 29 anos')).toBeInTheDocument()
    // quem não faz aniversário na semana não tem bolinho
    expect(within(screen.getByRole('option', { name: /Marina Gonçalves/ })).queryByRole('img')).not.toBeInTheDocument()
  })

  it('CL-01 · aniversário hoje: "Hoje é aniversário de Mariana"; mais de 7 dias, sem aviso', () => {
    expect(avisoAniversario('Mariana Albuquerque', { dias: 0, completa: 29 })).toEqual({ titulo: 'Hoje é aniversário de Mariana', texto: 'Completa 29 anos' })
    expect(avisoAniversario('Mariana Albuquerque', { dias: 7, completa: 29 })?.titulo).toBe('Aniversário em 7 dias')
    expect(avisoAniversario('Mariana Albuquerque', { dias: 8, completa: 29 })).toBeNull()
    expect(avisoAniversario('Mariana Albuquerque', null)).toBeNull()
  })

  it('CL-01 · ficha: etiquetas, cliente desde, compras, total, ticket médio, últimas 5, top 5, observação, crédito e prazo', async () => {
    abrir()
    const ficha = await screen.findByRole('region', { name: 'Ficha de Mariana Albuquerque' })
    const f = within(ficha)
    expect(f.getByRole('list', { name: 'Etiquetas' })).toHaveTextContent('AniversárioRecorrente')
    expect(f.getByText('Cliente desde').nextSibling).toHaveTextContent('12/03/2024')
    expect(f.getByText('Compras').nextSibling).toHaveTextContent('46')
    expect(f.getByText('Total gasto').nextSibling).toHaveTextContent('R$ 3.482,40')
    expect(f.getByText('Ticket médio').nextSibling).toHaveTextContent('R$ 75,70')
    expect(f.getByText('Saldo de crédito').nextSibling).toHaveTextContent('R$ 12,00')
    expect(f.getByText('A prazo: limite · disponível').nextSibling).toHaveTextContent('R$ 500,00 · R$ 338,00')
    expect(f.getByText('21/11')).toBeInTheDocument()
    expect(f.getByText('001431')).toBeInTheDocument()
    expect(f.getByText('118,40')).toBeInTheDocument()
    expect(f.getByText('Seda Zomo King Size Brown')).toBeInTheDocument()
    expect(f.getByText('Isqueiro Clipper Largo')).toBeInTheDocument()
    expect(f.getByText('Prefere seda brown. Avisar quando chegar a Zomo Love 66')).toBeInTheDocument()
  })

  it('CL-01 · bloqueado: "Vendas bloqueadas, fale com o gerente", Enter não usa e o botão fica apagado', async () => {
    const { aoEscolher } = abrir()
    await screen.findByText('Últimos atendidos')
    digitar('rafael')
    const linha = await screen.findByRole('option', { name: /Rafael Coelho Nunes/ })
    expect(within(linha).getByText('Bloqueado')).toBeInTheDocument()
    const ficha = await screen.findByRole('region', { name: 'Ficha de Rafael Coelho Nunes' })
    expect(within(ficha).getByText('Vendas bloqueadas, fale com o gerente')).toBeInTheDocument()
    expect(within(ficha).getByText('Parcela vencida')).toBeInTheDocument()
    expect(within(ficha).getByText('A prazo: limite · disponível').nextSibling).toHaveTextContent('R$ 300,00 · R$ 0,00')
    expect(screen.getByRole('button', { name: /Usar na venda/ })).toBeDisabled()
    tecla('Enter')
    fireEvent.doubleClick(linha)
    expect(aoEscolher).not.toHaveBeenCalled()
  })

  it('CL-01 · ↑ ↓ escolhe e Enter usa na venda', async () => {
    const { aoEscolher } = abrir()
    await screen.findByText('Últimos atendidos')
    expect(opcoes()[0]).toHaveAttribute('aria-selected', 'true')
    tecla('ArrowDown')
    tecla('ArrowDown')
    expect(opcoes()[2]).toHaveAttribute('aria-selected', 'true')
    tecla('ArrowUp')
    expect(opcoes()[1]).toHaveAttribute('aria-selected', 'true') // Rafael, bloqueado
    tecla('ArrowDown')
    await screen.findByRole('region', { name: 'Ficha de Marina Gonçalves Lima' })
    tecla('Enter')
    expect(aoEscolher).toHaveBeenCalledWith({ id: 'c-marina', nome: 'Marina Gonçalves Lima', telefone: '77998120034' })
  })

  it('CL-01 · toque: escolhe na lista e "Usar na venda"; dois cliques também usam', async () => {
    const { aoEscolher } = abrir()
    await screen.findByText('Últimos atendidos')
    fireEvent.click(screen.getByRole('option', { name: /Mário Sérgio/ }))
    expect(screen.getByRole('option', { name: /Mário Sérgio/ })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('button', { name: /Usar na venda/ }))
    await waitFor(() => expect(aoEscolher).toHaveBeenCalledWith(expect.objectContaining({ id: 'c-mario' })))
    fireEvent.doubleClick(screen.getByRole('option', { name: /Marina Gonçalves/ }))
    await waitFor(() => expect(aoEscolher).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'c-marina' })))
  })

  it('CL-01 · Esc fecha sem escolher; F2 abre o cadastro com o que foi digitado; F4 o histórico', async () => {
    const f = abrir()
    await screen.findByText('Últimos atendidos')
    digitar('87 99812')
    tecla('F2')
    expect(f.aoCadastrar).toHaveBeenCalledWith('87 99812')
    digitar('')
    await screen.findByText('Últimos atendidos')
    tecla('F4')
    expect(f.aoVerHistorico).toHaveBeenCalledWith(expect.objectContaining({ id: 'c-mariana' }))
    tecla('Escape')
    expect(f.aoFechar).toHaveBeenCalledTimes(1)
    expect(f.aoEscolher).not.toHaveBeenCalled()
  })

  it('CL-01 · "Vender sem cliente" sem cliente na venda; "Tirar cliente da venda" quando já tem', async () => {
    const primeira = abrir()
    await screen.findByText('Últimos atendidos')
    fireEvent.click(screen.getByRole('button', { name: 'Vender sem cliente' }))
    await waitFor(() => expect(primeira.aoEscolher).toHaveBeenCalledWith(null))
    primeira.unmount()
    abrir({ clienteAtual: { id: 'c-mariana', nome: 'Mariana Albuquerque' } })
    expect(screen.getByRole('button', { name: 'Tirar cliente da venda' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Vender sem cliente' })).not.toBeInTheDocument()
  })

  it('CL-01 · recusa do banco ao usar na venda aparece na janela, que continua aberta', async () => {
    const aoEscolher = vi.fn(async () => {
      throw new ErroRpc('cliente_bloqueado', 'Vendas bloqueadas, fale com o gerente')
    })
    abrir({ aoEscolher })
    await screen.findByRole('region', { name: 'Ficha de Mariana Albuquerque' })
    await act(async () => tecla('Enter'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Vendas bloqueadas, fale com o gerente')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('CL-01 · nada encontrado: aviso e Novo cadastro com o texto da busca', async () => {
    const { aoCadastrar } = abrir()
    await screen.findByText('Últimos atendidos')
    digitar('Zé Ninguém')
    expect(await screen.findByText('Nenhum cliente encontrado')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: /Novo cadastro/ })[0])
    expect(aoCadastrar).toHaveBeenCalledWith('Zé Ninguém')
  })

  it('CL-01 · sem conexão: mostra o erro do servidor na lista', async () => {
    rpc.buscarClientes.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    abrir()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem conexão com o servidor')
  })

  it('CL-01 · fechada não renderiza nada', () => {
    render(<IdentificarCliente aberta={false} aoEscolher={vi.fn()} aoFechar={vi.fn()} aoCadastrar={vi.fn()} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(rpc.buscarClientes).not.toHaveBeenCalled()
  })
})
