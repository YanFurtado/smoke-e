import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { JanelaMovimento, type JanelaMovimentoProps } from './JanelaMovimento'
import { esquecerOperacoesPendentes } from './operacao'
import rota from './rota'

const AGORA = '2026-11-24T17:45:00-03:00'
const CAIXA = { id: 'cx-1', aberto_em: '2026-11-24T07:58:00-03:00', usuario_id: 'u-arthur', usuario_nome: 'Arthur', fundo_troco: 200 }
const INFO = { terminal: { id: TERMINAL_01.id, numero: 1, nome: 'Terminal 01', serie_nfce: 1, ativo: true }, loja: { id: 'loja-pnz' } }

const m = vi.hoisted(() => ({
  situacao: { situacao: 'aberto' as string, caixa: null as unknown, info: null as unknown },
  lerCaixa: vi.fn(),
  lancarMovimento: vi.fn(),
  listarAutorizadores: vi.fn(),
  pedirToken: vi.fn(),
}))

vi.mock('@/apps/caixa/movimentos/D01', () => ({
  useSituacaoCaixa: () => ({ ...m.situacao, ultimoFechado: null, erro: null, recarregar: async () => {} }),
}))
vi.mock('./banco', () => ({
  lerCaixa: m.lerCaixa,
  lancarMovimento: m.lancarMovimento,
  listarAutorizadores: m.listarAutorizadores,
  pedirToken: m.pedirToken,
}))

function montar(props: Partial<JanelaMovimentoProps> = {}) {
  const aoFechar = vi.fn()
  const aoConcluir = vi.fn()
  render(
    <MemoryRouter initialEntries={['/caixa']}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date(AGORA))} monotonico={() => Date.now()} />}>
          <Route index element={<JanelaMovimento tipo="sangria" aberta aoFechar={aoFechar} aoConcluir={aoConcluir} {...props} />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
  return { aoFechar, aoConcluir }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const janela = (nome = 'Sangria') => screen.findByRole('dialog', { name: nome })

beforeEach(() => {
  esquecerOperacoesPendentes()
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', terminal: TERMINAL_01, permissoes: ['caixa.sangria', 'caixa.suprimento'] })
  m.situacao = { situacao: 'aberto', caixa: CAIXA, info: INFO }
  m.lerCaixa.mockReset().mockResolvedValue({ gaveta: 1559.5 })
  m.lancarMovimento.mockReset().mockResolvedValue('mov-1')
  m.listarAutorizadores.mockReset().mockResolvedValue([
    { id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' },
    { id: 'u-lucas', nome: 'Lucas', perfil: 'Administrador' },
  ])
  m.pedirToken.mockReset().mockResolvedValue('tok-1')
})
afterEach(() => reiniciarSessaoTeste())

describe('D20 · Sangria e suprimento', () => {
  it('rota de teste: /caixa/movimento, código D20', () => {
    expect(rota).toMatchObject({ codigo: 'D20', app: 'caixa', caminho: 'movimento' })
  })

  it('CX-02 · mostra o caixa, o operador, a data do servidor e o dinheiro na gaveta', async () => {
    montar()
    const j = await janela()
    expect(within(j).getByText('Caixa de Arthur · Terminal 01')).toBeInTheDocument()
    expect(within(j).getByText('Arthur')).toBeInTheDocument()
    expect(await within(j).findByText('24/11/2026 17:45')).toBeInTheDocument()
    expect(await within(j).findByText('R$ 1.559,50')).toBeInTheDocument()
    // sangria: o destino é escolhido (Conta do banco já marcada); a D20b põe o pagamento a fornecedor
    expect(within(j).getByRole('radio', { name: 'Conta do banco' })).toBeChecked()
    expect(within(j).getByRole('radio', { name: 'Pagamento a fornecedor' })).not.toBeChecked()
    expect(m.lerCaixa).toHaveBeenCalledWith('cx-1')
  })

  it('CX-02 · sangria: valor + justificativa vão ao banco no caixa aberto e a janela fecha', async () => {
    const { aoFechar, aoConcluir } = montar()
    const j = await janela()
    const valor = within(j).getByRole('textbox', { name: 'Valor' })
    await waitFor(() => expect(valor).toHaveFocus())
    fireEvent.change(valor, { target: { value: '800' } })
    fireEvent.change(within(j).getByRole('textbox', { name: 'Justificativa' }), { target: { value: '  Depósito no banco ' } })
    fireEvent.click(within(j).getByRole('button', { name: /Confirmar/ }))
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.lancarMovimento).toHaveBeenCalledWith('sangria', 'cx-1', 800, 'Depósito no banco', null, expect.stringMatching(UUID))
    expect(aoConcluir).toHaveBeenCalledWith('mov-1', 800)
  })

  it('CX-02 · suprimento: sem destino; Enter na justificativa confirma', async () => {
    const { aoFechar } = montar({ tipo: 'suprimento' })
    const j = await janela('Suprimento')
    expect(within(j).queryByRole('radiogroup', { name: 'Destino' })).not.toBeInTheDocument()
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: '100,00' } })
    const just = within(j).getByRole('textbox', { name: 'Justificativa' })
    fireEvent.change(just, { target: { value: 'Troco em moedas' } })
    fireEvent.keyDown(just, { key: 'Enter' })
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.lancarMovimento).toHaveBeenCalledWith('suprimento', 'cx-1', 100, 'Troco em moedas', null, expect.stringMatching(UUID))
  })

  it('CX-02 · valor e justificativa obrigatórios', async () => {
    montar()
    const j = await janela()
    fireEvent.click(within(j).getByRole('button', { name: /Confirmar/ }))
    expect(await within(j).findByText('Informe um valor maior que zero')).toBeInTheDocument()
    expect(within(j).getByText('Informe a justificativa')).toBeInTheDocument()
    expect(m.lancarMovimento).not.toHaveBeenCalled()
  })

  it('CX-02 · sangria maior que a gaveta: avisa na tela e o banco recusa', async () => {
    m.lancarMovimento.mockRejectedValue(new ErroRpc('sangria_maior_que_gaveta', 'A sangria não pode passar do dinheiro na gaveta (R$ 1.559,50)'))
    montar()
    const j = await janela()
    await within(j).findByText('R$ 1.559,50')
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: '2000' } })
    expect(within(j).getByText('Passa do dinheiro na gaveta (R$ 1.559,50)')).toBeInTheDocument()
    fireEvent.change(within(j).getByRole('textbox', { name: 'Justificativa' }), { target: { value: 'Depósito' } })
    fireEvent.click(within(j).getByRole('button', { name: /Confirmar/ }))
    expect(await within(j).findByText('A sangria não pode passar do dinheiro na gaveta (R$ 1.559,50)')).toBeInTheDocument()
  })

  it('CX-02 · sem permissão: senha do supervisor (autorizadores + autorizar) e repete com o token', async () => {
    m.lancarMovimento.mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Esta função pede a senha do supervisor', 'caixa.sangria')).mockResolvedValueOnce('mov-2')
    const { aoFechar } = montar()
    const j = await janela()
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: '800' } })
    fireEvent.change(within(j).getByRole('textbox', { name: 'Justificativa' }), { target: { value: 'Depósito no banco' } })
    fireEvent.click(within(j).getByRole('button', { name: /Confirmar/ }))
    const senha = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    expect(m.listarAutorizadores).toHaveBeenCalledWith('caixa.sangria')
    expect(within(senha).getByText('Sangria de R$ 800,00')).toBeInTheDocument()
    expect(within(senha).getByText('Carla')).toBeInTheDocument()
    fireEvent.change(within(senha).getByLabelText('Senha de Carla'), { target: { value: '4321' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.pedirToken).toHaveBeenCalledWith('caixa.sangria', 'u-carla', '4321', 'Sangria de R$ 800,00 · Depósito no banco')
    expect(m.lancarMovimento).toHaveBeenLastCalledWith('sangria', 'cx-1', 800, 'Depósito no banco', 'tok-1', expect.stringMatching(UUID))
  })

  it('CX-02 · senha errada do supervisor fica na janela da senha', async () => {
    m.lancarMovimento.mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Esta função pede a senha do supervisor'))
    m.pedirToken.mockRejectedValue(new ErroRpc('senha_incorreta', 'Senha incorreta'))
    montar({ tipo: 'suprimento' })
    const j = await janela('Suprimento')
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: '50' } })
    fireEvent.change(within(j).getByRole('textbox', { name: 'Justificativa' }), { target: { value: 'Troco' } })
    fireEvent.click(within(j).getByRole('button', { name: /Confirmar/ }))
    const senha = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    expect(m.listarAutorizadores).toHaveBeenCalledWith('caixa.suprimento')
    fireEvent.change(within(senha).getByLabelText('Senha de Carla'), { target: { value: '1' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    expect(await within(senha).findByText('Senha incorreta')).toBeInTheDocument()
    expect(m.lancarMovimento).toHaveBeenCalledTimes(1)
  })

  it('CX-01 · caixa fechado: não deixa fazer sangria nem suprimento', async () => {
    m.situacao = { situacao: 'fechado', caixa: null, info: INFO }
    montar()
    const j = await janela()
    expect(within(j).getByText('Caixa fechado')).toBeInTheDocument()
    expect(within(j).getByRole('button', { name: /Confirmar/ })).toBeDisabled()
    expect(within(j).getByRole('textbox', { name: 'Valor' })).toBeDisabled()
  })

  it('CX-02 · caixa fechado entre abrir a janela e confirmar: a recusa do banco aparece', async () => {
    m.lancarMovimento.mockRejectedValue(new ErroRpc('caixa_fechado', 'Caixa fechado'))
    montar()
    const j = await janela()
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: '10' } })
    fireEvent.change(within(j).getByRole('textbox', { name: 'Justificativa' }), { target: { value: 'x' } })
    fireEvent.click(within(j).getByRole('button', { name: /Confirmar/ }))
    expect(await within(j).findByRole('alert')).toHaveTextContent('Caixa fechado')
  })

  it('Esc fecha e volta', async () => {
    const { aoFechar } = montar()
    await janela()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(aoFechar).toHaveBeenCalled()
  })
})

describe('D20 · envio com p_uuid_local (migração 1010): trava e repetição segura', () => {
  const uuidsEnviados = () => m.lancarMovimento.mock.calls.map((c) => c[5] as string)

  /**
   * O banco da 1010 em miniatura: grava uma vez por uuid; a repetição devolve o movimento já feito ANTES de olhar o token
   * (o token é de uso único e a primeira tentativa já o gastou); o mesmo uuid com outros dados é recusado.
   * `perder` = números das chamadas (1, 2...) que gravam mas cuja resposta se perde.
   */
  function bancoQueGrava(perder: number[] = []) {
    const gravados = new Map<string, { id: string; dados: string }>()
    const tokens = new Set<string>()
    let chamadas = 0
    m.lancarMovimento.mockImplementation(async (tipo: string, caixa: string, valor: number, justificativa: string, token: string | null, uuid: string) => {
      chamadas++
      const dados = JSON.stringify([tipo, caixa, valor, justificativa])
      const ja = gravados.get(uuid)
      if (ja) {
        if (ja.dados !== dados) throw new ErroRpc('uuid_local_em_uso', 'Esta sangria já foi registrada com outros dados')
        if (perder.includes(chamadas)) throw new ErroRpc('sem_conexao', 'Sem conexão com o servidor')
        return ja.id
      }
      if (token && tokens.has(token)) throw new ErroRpc('token_usado', 'Esta autorização já foi usada. Peça a senha de novo')
      if (token) tokens.add(token)
      const id = `mov-${gravados.size + 1}`
      gravados.set(uuid, { id, dados })
      if (perder.includes(chamadas)) throw new ErroRpc('sem_conexao', 'Sem conexão com o servidor')
      return id
    })
    return gravados
  }

  async function preencher(tipo: 'sangria' | 'suprimento' = 'sangria', valor = '800', justificativa = 'Depósito no banco') {
    const props = montar({ tipo })
    const j = await janela(tipo === 'sangria' ? 'Sangria' : 'Suprimento')
    await within(j).findByText('R$ 1.559,50')
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: valor } })
    fireEvent.change(within(j).getByRole('textbox', { name: 'Justificativa' }), { target: { value: justificativa } })
    return { ...props, j }
  }
  const confirmar = (j: HTMLElement) => fireEvent.click(within(j).getByRole('button', { name: /Confirmar/ }))
  const autorizar = async () => {
    const senha = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    fireEvent.change(within(senha).getByLabelText('Senha de Carla'), { target: { value: '4321' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    return senha
  }

  it('CX-02 · dois Enter no mesmo instante gravam uma vez só (trava síncrona, antes do React atualizar)', async () => {
    let liberar!: (id: string) => void
    m.lancarMovimento.mockReturnValue(new Promise<string>((r) => (liberar = r)))
    const { aoFechar, j } = await preencher()
    const just = within(j).getByRole('textbox', { name: 'Justificativa' })
    act(() => {
      fireEvent.keyDown(just, { key: 'Enter' })
      fireEvent.keyDown(just, { key: 'Enter' })
    })
    expect(m.lancarMovimento).toHaveBeenCalledTimes(1)
    await act(async () => liberar('mov-1'))
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.lancarMovimento).toHaveBeenCalledTimes(1)
  })

  it('CX-02 · resposta perdida + repetição = um lançamento só: avisa, não conclui, e confirmar de novo manda o MESMO uuid', async () => {
    const gravados = bancoQueGrava([1])
    const { aoFechar, aoConcluir, j } = await preencher()
    confirmar(j)
    expect(await within(j).findByText('Sem resposta do servidor')).toBeInTheDocument()
    expect(within(j).getByText('A sangria pode já ter sido gravada. Confirme de novo: o banco não lança duas vezes')).toBeInTheDocument()
    expect(aoFechar).not.toHaveBeenCalled()
    expect(within(j).getByRole('button', { name: /Confirmar/ })).toBeEnabled()
    // nada de reler o caixa para adivinhar: só a leitura da gaveta de quando a janela abriu
    expect(m.lerCaixa).toHaveBeenCalledTimes(1)
    confirmar(j)
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(gravados.size).toBe(1)
    expect(uuidsEnviados()).toHaveLength(2)
    expect(uuidsEnviados()[0]).toMatch(UUID)
    expect(uuidsEnviados()[1]).toBe(uuidsEnviados()[0])
    expect(aoConcluir).toHaveBeenCalledWith('mov-1', 800)
  })

  it('CX-02 · a resposta perdida duas vezes seguidas segue com o mesmo uuid e o aviso até o banco responder', async () => {
    const gravados = bancoQueGrava([1, 2])
    const { aoFechar, j } = await preencher()
    confirmar(j)
    await within(j).findByText('Sem resposta do servidor')
    confirmar(j)
    await waitFor(() => expect(m.lancarMovimento).toHaveBeenCalledTimes(2))
    expect(await within(j).findByText('Sem resposta do servidor')).toBeInTheDocument()
    confirmar(j)
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(new Set(uuidsEnviados()).size).toBe(1)
    expect(gravados.size).toBe(1)
  })

  it('CX-02 · suprimento com resposta perdida: mesma regra (um lançamento só)', async () => {
    const gravados = bancoQueGrava([1])
    const { aoConcluir, aoFechar, j } = await preencher('suprimento', '100', 'Troco em moedas')
    confirmar(j)
    expect(await within(j).findByText('O suprimento pode já ter sido gravado. Confirme de novo: o banco não lança duas vezes')).toBeInTheDocument()
    confirmar(j)
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(gravados.size).toBe(1)
    expect(aoConcluir).toHaveBeenCalledWith('mov-1', 100)
    expect(new Set(uuidsEnviados()).size).toBe(1)
  })

  it('CX-02 · erro do servidor (500) também é resposta perdida', async () => {
    const gravados = bancoQueGrava()
    m.lancarMovimento.mockRejectedValueOnce(new ErroRpc('erro_servidor', 'Erro no servidor. Tente de novo'))
    const { aoFechar, j } = await preencher()
    confirmar(j)
    expect(await within(j).findByText('Sem resposta do servidor')).toBeInTheDocument()
    confirmar(j)
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(gravados.size).toBe(1) // a primeira chamada não chegou a gravar; a repetição gravou
    expect(new Set(uuidsEnviados()).size).toBe(1)
  })

  it('CX-02 · senha do supervisor no meio: o uuid é o mesmo na chamada sem token e na chamada com token', async () => {
    m.lancarMovimento.mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Esta função pede a senha do supervisor', 'caixa.sangria')).mockResolvedValueOnce('mov-2')
    const { aoFechar, j } = await preencher()
    confirmar(j)
    await autorizar()
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.lancarMovimento).toHaveBeenCalledTimes(2)
    expect(uuidsEnviados()[1]).toBe(uuidsEnviados()[0])
    expect(m.lancarMovimento.mock.calls[0][4]).toBeNull()
    expect(m.lancarMovimento.mock.calls[1][4]).toBe('tok-1')
  })

  it('CX-02 · token de uso único: resposta perdida com token e a repetição devolve o movimento sem pedir a senha de novo', async () => {
    const gravados = bancoQueGrava([1])
    // 1ª sem token: o banco pede a senha; 2ª com tok-1: grava e a resposta se perde; 3ª: a repetição com o MESMO token, já gasto
    m.lancarMovimento.mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Esta função pede a senha do supervisor', 'caixa.sangria'))
    const { aoFechar, aoConcluir, j } = await preencher()
    confirmar(j)
    await autorizar()
    expect(await within(j).findByText('Sem resposta do servidor')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Senha do supervisor' })).not.toBeInTheDocument()
    confirmar(j)
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    // a senha foi pedida uma vez só; a repetição levou o mesmo token e o mesmo uuid
    expect(m.pedirToken).toHaveBeenCalledTimes(1)
    const chamadas = m.lancarMovimento.mock.calls
    expect(chamadas).toHaveLength(3)
    expect(chamadas[1][4]).toBe('tok-1')
    expect(chamadas[2][4]).toBe('tok-1')
    expect(new Set(uuidsEnviados()).size).toBe(1)
    expect(gravados.size).toBe(1)
    expect(aoConcluir).toHaveBeenCalledWith('mov-1', 800)
  })

  it('CX-02 · token que o banco não aceita mais (expirou antes de a primeira chegar): pede a senha de novo e mantém o uuid', async () => {
    m.lancarMovimento
      .mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Esta função pede a senha do supervisor', 'caixa.sangria'))
      .mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
      .mockRejectedValueOnce(new ErroRpc('token_expirado', 'A autorização expirou. Peça a senha de novo'))
      .mockResolvedValueOnce('mov-7')
    m.pedirToken.mockResolvedValueOnce('tok-1').mockResolvedValueOnce('tok-2')
    const { aoFechar, j } = await preencher()
    confirmar(j)
    await autorizar()
    await within(j).findByText('Sem resposta do servidor')
    confirmar(j) // repete com tok-1, que o banco recusa como expirado
    const senha = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    expect(within(senha).getByText('A autorização expirou. Peça a senha de novo')).toBeInTheDocument()
    await autorizar()
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.lancarMovimento.mock.calls.map((c) => c[4])).toEqual([null, 'tok-1', 'tok-1', 'tok-2'])
    expect(new Set(uuidsEnviados()).size).toBe(1)
  })

  it('CX-02 · recusa do banco: o mesmo valor volta com o mesmo uuid; mudou o valor, uuid novo', async () => {
    m.lancarMovimento
      .mockRejectedValueOnce(new ErroRpc('sangria_maior_que_gaveta', 'A sangria não pode passar do dinheiro na gaveta (R$ 1.559,50)'))
      .mockRejectedValueOnce(new ErroRpc('caixa_fechado', 'Caixa fechado'))
      .mockResolvedValueOnce('mov-3')
    const { aoFechar, j } = await preencher('sangria', '800')
    confirmar(j)
    expect(await within(j).findByText(/não pode passar do dinheiro na gaveta/)).toBeInTheDocument()
    expect(within(j).queryByText('Sem resposta do servidor')).not.toBeInTheDocument() // recusa é resposta certa
    confirmar(j)
    await within(j).findByRole('alert')
    await waitFor(() => expect(m.lancarMovimento).toHaveBeenCalledTimes(2))
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: '500' } })
    confirmar(j)
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    const [a, b, c] = uuidsEnviados()
    expect(b).toBe(a) // mesma operação, nova tentativa
    expect(c).not.toBe(a) // o operador mudou o valor
  })

  it('CX-02 · resposta perdida e o operador muda o valor: o uuid fica (o banco pode ter gravado o antigo) e a divergência vira aviso', async () => {
    const gravados = bancoQueGrava([1])
    const { aoFechar, j } = await preencher('sangria', '800')
    confirmar(j)
    await within(j).findByText('Sem resposta do servidor')
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: '700' } })
    confirmar(j)
    expect(await within(j).findByText('Esta sangria já foi registrada com outros dados. Confira os movimentos do caixa antes de lançar de novo')).toBeInTheDocument()
    expect(aoFechar).not.toHaveBeenCalled()
    expect(gravados.size).toBe(1) // nada de segunda sangria
    expect(uuidsEnviados()[1]).toBe(uuidsEnviados()[0])
    expect(within(j).queryByText('Sem resposta do servidor')).not.toBeInTheDocument()
    // o banco resolveu a dúvida: agora é outra operação, com uuid novo
    confirmar(j)
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(uuidsEnviados()[2]).not.toBe(uuidsEnviados()[0])
    expect(gravados.size).toBe(2)
  })

  it('CX-02 · resposta perdida, a janela é fechada e aberta de novo com os mesmos dados: o mesmo uuid (nada de lançar em dobro)', async () => {
    const gravados = bancoQueGrava([1])
    const primeira = await preencher()
    confirmar(primeira.j)
    await within(primeira.j).findByText('Sem resposta do servidor')
    cleanup()
    const segunda = await preencher()
    confirmar(segunda.j)
    await waitFor(() => expect(segunda.aoFechar).toHaveBeenCalled())
    expect(gravados.size).toBe(1)
    expect(uuidsEnviados()[1]).toBe(uuidsEnviados()[0])
  })

  it('CX-02 · depois de gravar, a operação seguinte com os mesmos dados é outra (uuid novo)', async () => {
    const gravados = bancoQueGrava()
    const primeira = await preencher()
    confirmar(primeira.j)
    await waitFor(() => expect(primeira.aoFechar).toHaveBeenCalled())
    cleanup()
    const segunda = await preencher()
    confirmar(segunda.j)
    await waitFor(() => expect(segunda.aoFechar).toHaveBeenCalled())
    expect(gravados.size).toBe(2)
    expect(uuidsEnviados()[1]).not.toBe(uuidsEnviados()[0])
  })

  it('CX-02 · sessão expirada na repetição não prova que a primeira não gravou: o uuid segue pendente', async () => {
    bancoQueGrava()
    m.lancarMovimento.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor')).mockRejectedValueOnce(new ErroRpc('sessao_expirada', 'Sessão expirada. Entre de novo'))
    const primeira = await preencher()
    confirmar(primeira.j)
    await within(primeira.j).findByText('Sem resposta do servidor')
    confirmar(primeira.j)
    expect(await within(primeira.j).findByText('Sessão expirada. Entre de novo')).toBeInTheDocument()
    cleanup()
    const segunda = await preencher()
    confirmar(segunda.j)
    await waitFor(() => expect(segunda.aoFechar).toHaveBeenCalled())
    expect(new Set(uuidsEnviados()).size).toBe(1)
  })
})
