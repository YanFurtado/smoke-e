import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { esquecerOperacoesPendentes } from '@/apps/caixa/movimentos/D20/operacao'
import { JanelaCreditoCliente, type JanelaCreditoClienteProps } from './JanelaCreditoCliente'
import rota from './rota'

const AGORA = '2026-11-24T17:45:00-03:00'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const MARIANA = { id: 'c-mariana', nome: 'Mariana Albuquerque', telefone: '(87) 99999-0000' }

const m = vi.hoisted(() => ({
  situacao: { situacao: 'aberto' as string, caixa: { id: 'cx-1', usuario_nome: 'Arthur' } as unknown },
  lerSaldo: vi.fn(),
  lerFormas: vi.fn(),
  listarAdministradores: vi.fn(),
  pedirToken: vi.fn(),
  lancar: vi.fn(),
}))

vi.mock('@/apps/caixa/movimentos/D01', () => ({
  useSituacaoCaixa: () => ({ ...m.situacao, info: null, ultimoFechado: null, erro: null, recarregar: async () => {} }),
}))
vi.mock('./banco', () => ({
  PERMISSAO: 'caixa.credito_cliente',
  lerSaldo: m.lerSaldo,
  lerFormas: m.lerFormas,
  listarAdministradores: m.listarAdministradores,
  pedirToken: m.pedirToken,
  lancar: m.lancar,
}))
// O D13 e o D14 têm testes próprios: aqui ficam no lugar só para escolher o cliente.
vi.mock('@/apps/caixa/clientes/D13', () => ({
  IdentificarCliente: (p: { aberta: boolean; aoEscolher: (c: unknown) => void; aoCadastrar: (t: string) => void; aoFechar: () => void }) =>
    p.aberta ? (
      <div role="dialog" aria-label="Identificar cliente">
        <button onClick={() => p.aoEscolher(MARIANA)}>Usar Mariana</button>
        <button onClick={() => p.aoCadastrar('Ana')}>Novo cadastro</button>
      </div>
    ) : null,
}))
vi.mock('@/apps/caixa/clientes/D14', () => ({
  CadastroRapido: (p: { aberta: boolean; textoInicial: string; aoSalvar: (c: unknown) => void }) =>
    p.aberta ? (
      <div role="dialog" aria-label="Cadastro rápido">
        <button onClick={() => p.aoSalvar({ id: 'c-ana', nome: `${p.textoInicial} Souza`, telefone: null })}>Salvar cadastro</button>
      </div>
    ) : null,
}))

function montar(props: Partial<JanelaCreditoClienteProps> = {}) {
  const aoFechar = vi.fn()
  const aoConcluir = vi.fn()
  render(
    <MemoryRouter initialEntries={['/caixa']}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date(AGORA))} monotonico={() => Date.now()} />}>
          <Route index element={<JanelaCreditoCliente aberta aoFechar={aoFechar} aoConcluir={aoConcluir} {...props} />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
  return { aoFechar, aoConcluir }
}

const janela = () => screen.findByRole('dialog', { name: 'Crédito do cliente' })

async function preencher(j: HTMLElement, valor = '50') {
  fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: valor } })
  fireEvent.change(within(j).getByRole('textbox', { name: 'Observação (opcional)' }), { target: { value: 'Adiantamento da encomenda do Zippo' } })
}

beforeEach(() => {
  esquecerOperacoesPendentes()
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
  m.situacao = { situacao: 'aberto', caixa: { id: 'cx-1', usuario_nome: 'Arthur' } }
  m.lerSaldo.mockReset().mockResolvedValue(12)
  m.lerFormas.mockReset().mockResolvedValue([
    { id: 'f-din', nome: 'Dinheiro', tipo: 'dinheiro' },
    { id: 'f-pix', nome: 'Pix', tipo: 'pix' },
    { id: 'f-deb', nome: 'Débito', tipo: 'debito' },
    { id: 'f-cre', nome: 'Crédito', tipo: 'credito' },
  ])
  m.listarAdministradores.mockReset().mockResolvedValue([{ id: 'u-lucas', nome: 'Lucas', perfil: 'Administrador' }])
  m.pedirToken.mockReset().mockResolvedValue('tok-1')
  m.lancar.mockReset().mockResolvedValue('mov-1')
})
afterEach(() => reiniciarSessaoTeste())

describe('D21 · Crédito do cliente no caixa', () => {
  it('rota de teste: /caixa/credito, código D21', () => {
    expect(rota).toMatchObject({ codigo: 'D21', app: 'caixa', caminho: 'credito' })
  })

  it('CX-02 · sem cliente na venda, abre o Identificar cliente (D13); o escolhido aparece com o saldo', async () => {
    montar()
    fireEvent.click(await screen.findByRole('button', { name: 'Usar Mariana' }))
    const j = await janela()
    expect(within(j).getByText('Mariana Albuquerque')).toBeInTheDocument()
    expect(await within(j).findByText('saldo R$ 12,00')).toBeInTheDocument()
    expect(m.lerSaldo).toHaveBeenCalledWith('c-mariana')
  })

  it('CX-02 · cliente da venda vem preenchido; formas sem PRAZO e sem Crédito do cliente; saldo depois', async () => {
    montar({ clienteInicial: MARIANA })
    const j = await janela()
    expect(screen.queryByRole('dialog', { name: 'Identificar cliente' })).not.toBeInTheDocument()
    const formas = await within(j).findAllByRole('radio')
    expect(formas.map((f) => f.textContent)).toEqual(['Dinheiro', 'Pix', 'Débito', 'Crédito'])
    expect(formas[0]).toHaveAttribute('aria-checked', 'true')
    await within(j).findByText('saldo R$ 12,00')
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: '50' } })
    expect(within(j).getByText('R$ 62,00')).toBeInTheDocument()
  })

  it('CX-02 · pede a senha do administrador: autorizar com o administrador escolhido e lança com o token', async () => {
    const { aoFechar, aoConcluir } = montar({ clienteInicial: MARIANA })
    const j = await janela()
    await preencher(j)
    fireEvent.click(within(j).getByRole('radio', { name: 'Pix' }))
    expect(await within(j).findByRole('textbox', { name: 'Administrador' })).toHaveValue('Lucas')
    fireEvent.change(within(j).getByLabelText('Senha'), { target: { value: '1234' } })
    fireEvent.click(within(j).getByRole('button', { name: /Lançar crédito/ }))
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.pedirToken).toHaveBeenCalledWith('u-lucas', '1234', 'Crédito de R$ 50,00 para Mariana Albuquerque')
    expect(m.lancar).toHaveBeenCalledWith({ caixaId: 'cx-1', clienteId: 'c-mariana', valor: 50, formaId: 'f-pix', observacao: 'Adiantamento da encomenda do Zippo', token: 'tok-1', uuidLocal: expect.stringMatching(UUID) })
    expect(aoConcluir).toHaveBeenCalledWith('mov-1', MARIANA, 50)
  })

  it('CX-02 · senha do administrador errada não lança', async () => {
    m.pedirToken.mockRejectedValue(new ErroRpc('senha_incorreta', 'Senha do administrador incorreta'))
    montar({ clienteInicial: MARIANA })
    const j = await janela()
    await preencher(j)
    await within(j).findByRole('textbox', { name: 'Administrador' })
    fireEvent.change(within(j).getByLabelText('Senha'), { target: { value: '9' } })
    fireEvent.click(within(j).getByRole('button', { name: /Lançar crédito/ }))
    expect(await within(j).findByText('Senha do administrador incorreta')).toBeInTheDocument()
    expect(m.lancar).not.toHaveBeenCalled()
  })

  it('CX-02 · o administrador (com a permissão) lança direto, sem senha', async () => {
    definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', terminal: TERMINAL_01, permissoes: ['caixa.vender', 'caixa.credito_cliente'] })
    const { aoFechar } = montar({ clienteInicial: MARIANA })
    const j = await janela()
    expect(within(j).queryByLabelText('Senha')).not.toBeInTheDocument()
    await within(j).findAllByRole('radio')
    await preencher(j)
    fireEvent.click(within(j).getByRole('button', { name: /Lançar crédito/ }))
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.pedirToken).not.toHaveBeenCalled()
    expect(m.lancar).toHaveBeenCalledWith(expect.objectContaining({ token: null, formaId: 'f-din' }))
  })

  it('CX-02 · se o banco pedir a senha mesmo assim, a seção aparece', async () => {
    definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', terminal: TERMINAL_01, permissoes: ['caixa.credito_cliente'] })
    m.lancar.mockRejectedValueOnce(new ErroRpc('senha_administrador', 'Esta função pede a senha do administrador'))
    montar({ clienteInicial: MARIANA })
    const j = await janela()
    await within(j).findAllByRole('radio')
    await preencher(j)
    fireEvent.click(within(j).getByRole('button', { name: /Lançar crédito/ }))
    expect(await within(j).findByText('Esta função pede a senha do administrador')).toBeInTheDocument()
    expect(within(j).getByLabelText('Senha')).toBeInTheDocument()
  })

  it('CX-02 · cliente, valor e senha obrigatórios', async () => {
    montar()
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Identificar cliente' })).getByRole('button', { name: 'Usar Mariana' }))
    const j = await janela()
    fireEvent.click(within(j).getByRole('button', { name: /Lançar crédito/ }))
    expect(await within(j).findByText('Informe um valor maior que zero')).toBeInTheDocument()
    expect(within(j).getByText('Informe a senha do administrador')).toBeInTheDocument()
    expect(m.lancar).not.toHaveBeenCalled()
  })

  it('CX-02 · F2 no Identificar cliente cadastra (D14) e usa o cliente novo', async () => {
    montar()
    fireEvent.click(await screen.findByRole('button', { name: 'Novo cadastro' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar cadastro' }))
    const j = await janela()
    expect(await within(j).findByText('Ana Souza')).toBeInTheDocument()
  })

  it('CX-01 · caixa fechado: não deixa lançar crédito', async () => {
    m.situacao = { situacao: 'fechado', caixa: null }
    montar({ clienteInicial: MARIANA })
    const j = await janela()
    expect(within(j).getByText('Caixa fechado')).toBeInTheDocument()
    expect(within(j).getByRole('button', { name: /Lançar crédito/ })).toBeDisabled()
  })

  it('erro do banco aparece na janela', async () => {
    definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', terminal: TERMINAL_01, permissoes: ['caixa.credito_cliente'] })
    m.lancar.mockRejectedValue(new ErroRpc('caixa_fechado', 'Caixa fechado'))
    montar({ clienteInicial: MARIANA })
    const j = await janela()
    await within(j).findAllByRole('radio')
    await preencher(j)
    fireEvent.click(within(j).getByRole('button', { name: /Lançar crédito/ }))
    expect(await within(j).findByRole('alert')).toHaveTextContent('Caixa fechado')
  })
})

describe('D21 · envio com p_uuid_local (migração 1010): o crédito entra uma vez só', () => {
  const uuidsEnviados = () => m.lancar.mock.calls.map((c) => (c[0] as { uuidLocal: string }).uuidLocal)

  /** O banco da 1010 em miniatura: um crédito por uuid; a repetição devolve o lançamento que já existe (antes do token). */
  function bancoQueGrava(perder: number[] = []) {
    const gravados = new Map<string, { id: string; dados: string }>()
    const saldo = { valor: 12 }
    let chamadas = 0
    m.lancar.mockImplementation(async (d: { caixaId: string; clienteId: string; valor: number; formaId: string; observacao?: string; uuidLocal: string }) => {
      chamadas++
      const dados = JSON.stringify([d.caixaId, d.clienteId, d.valor, d.formaId, d.observacao ?? null])
      let ja = gravados.get(d.uuidLocal)
      if (ja && ja.dados !== dados) throw new ErroRpc('uuid_local_em_uso', 'Este crédito já foi lançado com outros dados')
      if (!ja) {
        ja = { id: `mov-${gravados.size + 1}`, dados }
        gravados.set(d.uuidLocal, ja)
        saldo.valor += d.valor
      }
      if (perder.includes(chamadas)) throw new ErroRpc('sem_conexao', 'Sem conexão com o servidor')
      return ja.id
    })
    return { gravados, saldo }
  }

  async function abrir(administrador = false) {
    if (administrador) definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', terminal: TERMINAL_01, permissoes: ['caixa.vender', 'caixa.credito_cliente'] })
    const props = montar({ clienteInicial: MARIANA })
    const j = await janela()
    await within(j).findAllByRole('radio')
    await preencher(j)
    if (!administrador) {
      await within(j).findByRole('textbox', { name: 'Administrador' })
      fireEvent.change(within(j).getByLabelText('Senha'), { target: { value: '1234' } })
    }
    return { ...props, j }
  }
  const lancar = (j: HTMLElement) => fireEvent.click(within(j).getByRole('button', { name: /Lançar crédito/ }))

  it('CX-02 · dois Enter no mesmo instante lançam o crédito uma vez só (trava síncrona)', async () => {
    let liberar!: (id: string) => void
    m.lancar.mockReturnValue(new Promise<string>((r) => (liberar = r)))
    const { j, aoFechar } = await abrir(true)
    const obs = within(j).getByRole('textbox', { name: 'Observação (opcional)' })
    act(() => {
      fireEvent.keyDown(obs, { key: 'Enter' })
      fireEvent.keyDown(obs, { key: 'Enter' })
    })
    expect(m.lancar).toHaveBeenCalledTimes(1)
    await act(async () => liberar('mov-1'))
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.lancar).toHaveBeenCalledTimes(1)
  })

  it('CX-02 · resposta perdida + repetição = um crédito só: avisa, não conclui e confirmar de novo manda o MESMO uuid', async () => {
    const { gravados, saldo } = bancoQueGrava([1])
    const { j, aoFechar, aoConcluir } = await abrir()
    lancar(j)
    expect(await within(j).findByText('Sem resposta do servidor')).toBeInTheDocument()
    expect(within(j).getByText('O crédito pode já ter sido lançado. Confirme de novo: o banco não credita duas vezes')).toBeInTheDocument()
    expect(aoFechar).not.toHaveBeenCalled()
    expect(within(j).getByRole('button', { name: /Lançar crédito/ })).toBeEnabled()
    lancar(j)
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(gravados.size).toBe(1)
    expect(saldo.valor).toBe(62) // 12 + 50, uma vez só
    expect(uuidsEnviados()).toHaveLength(2)
    expect(uuidsEnviados()[0]).toMatch(UUID)
    expect(uuidsEnviados()[1]).toBe(uuidsEnviados()[0])
    expect(aoConcluir).toHaveBeenCalledWith('mov-1', MARIANA, 50)
  })

  it('CX-02 · com a senha do administrador: cada tentativa pede um token novo e o uuid é o mesmo (o token da primeira já foi gasto)', async () => {
    const { gravados } = bancoQueGrava([1])
    m.pedirToken.mockResolvedValueOnce('tok-1').mockResolvedValueOnce('tok-2')
    const { j, aoFechar } = await abrir()
    lancar(j)
    await within(j).findByText('Sem resposta do servidor')
    lancar(j)
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.pedirToken).toHaveBeenCalledTimes(2)
    expect(m.lancar.mock.calls.map((c) => (c[0] as { token: string }).token)).toEqual(['tok-1', 'tok-2'])
    expect(new Set(uuidsEnviados()).size).toBe(1)
    expect(gravados.size).toBe(1)
  })

  it('CX-02 · token recusado pelo banco: pede a senha de novo, sem perder o uuid', async () => {
    m.lancar.mockRejectedValueOnce(new ErroRpc('token_expirado', 'A autorização expirou. Peça a senha de novo')).mockResolvedValueOnce('mov-9')
    const { j, aoFechar } = await abrir()
    lancar(j)
    expect(await within(j).findByText('A autorização expirou. Peça a senha de novo')).toBeInTheDocument()
    expect(within(j).getByLabelText('Senha')).toHaveValue('')
    fireEvent.change(within(j).getByLabelText('Senha'), { target: { value: '1234' } })
    lancar(j)
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(uuidsEnviados()[1]).toBe(uuidsEnviados()[0])
  })

  it('CX-02 · recusa do banco: mesmo valor, mesmo uuid; mudou o valor, uuid novo; a recusa não vira "sem resposta"', async () => {
    m.lancar.mockRejectedValueOnce(new ErroRpc('cliente_inexistente', 'Cliente não encontrado')).mockRejectedValueOnce(new ErroRpc('caixa_fechado', 'Caixa fechado')).mockResolvedValueOnce('mov-3')
    const { j, aoFechar } = await abrir(true)
    lancar(j)
    expect(await within(j).findByText('Cliente não encontrado')).toBeInTheDocument()
    expect(within(j).queryByText('Sem resposta do servidor')).not.toBeInTheDocument()
    lancar(j)
    await within(j).findByRole('alert')
    await waitFor(() => expect(m.lancar).toHaveBeenCalledTimes(2))
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: '70' } })
    lancar(j)
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    const [a, b, c] = uuidsEnviados()
    expect(b).toBe(a)
    expect(c).not.toBe(a)
  })

  it('CX-02 · resposta perdida e o operador muda o valor: o uuid fica; o banco diz que já creditou o antigo e ninguém é creditado em dobro', async () => {
    const { gravados, saldo } = bancoQueGrava([1])
    const { j, aoFechar } = await abrir(true)
    lancar(j)
    await within(j).findByText('Sem resposta do servidor')
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: '70' } })
    lancar(j)
    expect(await within(j).findByText('Este crédito já foi lançado com outros dados. Confira o saldo do cliente antes de lançar de novo')).toBeInTheDocument()
    expect(aoFechar).not.toHaveBeenCalled()
    expect(gravados.size).toBe(1)
    expect(saldo.valor).toBe(62)
    expect(uuidsEnviados()[1]).toBe(uuidsEnviados()[0])
  })

  it('CX-02 · resposta perdida, janela fechada e aberta de novo com os mesmos dados: o mesmo uuid', async () => {
    const { gravados } = bancoQueGrava([1])
    const primeira = await abrir(true)
    lancar(primeira.j)
    await within(primeira.j).findByText('Sem resposta do servidor')
    cleanup()
    const segunda = await abrir(true)
    lancar(segunda.j)
    await waitFor(() => expect(segunda.aoFechar).toHaveBeenCalled())
    expect(gravados.size).toBe(1)
    expect(uuidsEnviados()[1]).toBe(uuidsEnviados()[0])
  })

  it('CX-02 · depois de lançar, o próximo crédito com os mesmos dados é outro (uuid novo)', async () => {
    const { gravados } = bancoQueGrava()
    const primeira = await abrir(true)
    lancar(primeira.j)
    await waitFor(() => expect(primeira.aoFechar).toHaveBeenCalled())
    cleanup()
    const segunda = await abrir(true)
    lancar(segunda.j)
    await waitFor(() => expect(segunda.aoFechar).toHaveBeenCalled())
    expect(gravados.size).toBe(2)
    expect(uuidsEnviados()[1]).not.toBe(uuidsEnviados()[0])
  })
})
