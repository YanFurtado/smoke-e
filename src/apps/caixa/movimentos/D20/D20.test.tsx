import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { JanelaMovimento, type JanelaMovimentoProps } from './JanelaMovimento'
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

const janela = (nome = 'Sangria') => screen.findByRole('dialog', { name: nome })

beforeEach(() => {
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', terminal: TERMINAL_01, permissoes: ['caixa.sangria', 'caixa.suprimento'] })
  m.situacao = { situacao: 'aberto', caixa: CAIXA, info: INFO }
  m.lerCaixa.mockReset().mockResolvedValue({ gaveta: 1559.5, movimentos: [] })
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
    expect(m.lancarMovimento).toHaveBeenCalledWith('sangria', 'cx-1', 800, 'Depósito no banco', null)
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
    expect(m.lancarMovimento).toHaveBeenCalledWith('suprimento', 'cx-1', 100, 'Troco em moedas', null)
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
    expect(m.lancarMovimento).toHaveBeenLastCalledWith('sangria', 'cx-1', 800, 'Depósito no banco', 'tok-1')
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

describe('D20 · envio sem p_uuid_local: trava e conferência no banco', () => {
  const MOV_ANTIGO = { id: 'm-antigo', tipo: 'sangria', valor: 800, justificativa: 'Depósito no banco', destino: 'conta_banco' }
  const MOV_NOVO = { ...MOV_ANTIGO, id: 'm-novo' }

  async function preencher(tipo: 'sangria' | 'suprimento' = 'sangria', valor = '800', justificativa = 'Depósito no banco') {
    const props = montar({ tipo })
    const j = await janela(tipo === 'sangria' ? 'Sangria' : 'Suprimento')
    await within(j).findByText('R$ 1.559,50')
    fireEvent.change(within(j).getByRole('textbox', { name: 'Valor' }), { target: { value: valor } })
    fireEvent.change(within(j).getByRole('textbox', { name: 'Justificativa' }), { target: { value: justificativa } })
    return { ...props, j }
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

  it('CX-02 · resposta perdida: não repete o envio, relê o caixa e conclui porque o movimento está lá', async () => {
    m.lerCaixa.mockReset().mockResolvedValueOnce({ gaveta: 1559.5, movimentos: [MOV_ANTIGO] }).mockResolvedValue({ gaveta: 759.5, movimentos: [MOV_ANTIGO, MOV_NOVO] })
    m.lancarMovimento.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    const { aoFechar, aoConcluir, j } = await preencher()
    fireEvent.click(within(j).getByRole('button', { name: /Confirmar/ }))
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.lancarMovimento).toHaveBeenCalledTimes(1)
    // um movimento igual que já existia não conta: o achado é o novo
    expect(aoConcluir).toHaveBeenCalledWith('m-novo', 800)
  })

  it('CX-02 · resposta perdida e o movimento não está no banco: avisa que não gravou e deixa confirmar de novo', async () => {
    m.lerCaixa.mockReset().mockResolvedValue({ gaveta: 1559.5, movimentos: [MOV_ANTIGO] })
    m.lancarMovimento.mockRejectedValueOnce(new ErroRpc('erro_servidor', 'Erro no servidor. Tente de novo')).mockResolvedValueOnce('mov-9')
    const { aoFechar, j } = await preencher()
    fireEvent.click(within(j).getByRole('button', { name: /Confirmar/ }))
    expect(await within(j).findByText('O servidor não respondeu e a sangria não foi gravada. Pode confirmar de novo')).toBeInTheDocument()
    expect(aoFechar).not.toHaveBeenCalled()
    expect(within(j).getByRole('button', { name: /Confirmar/ })).toBeEnabled()
    fireEvent.click(within(j).getByRole('button', { name: /Confirmar/ }))
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.lancarMovimento).toHaveBeenCalledTimes(2)
  })

  it('CX-02 · resposta perdida e a leitura também falha: segue travado até conferir', async () => {
    m.lerCaixa
      .mockReset()
      .mockResolvedValueOnce({ gaveta: 1559.5, movimentos: [MOV_ANTIGO] })
      .mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
      .mockResolvedValue({ gaveta: 759.5, movimentos: [MOV_ANTIGO, MOV_NOVO] })
    m.lancarMovimento.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    const { aoFechar, aoConcluir, j } = await preencher()
    fireEvent.click(within(j).getByRole('button', { name: /Confirmar/ }))
    expect(await within(j).findByText('Não deu para conferir se a sangria foi gravada')).toBeInTheDocument()
    expect(within(j).getByRole('button', { name: /Confirmar/ })).toBeDisabled()
    expect(within(j).getByRole('textbox', { name: 'Valor' })).toBeDisabled()
    // Enter com a janela travada não envia
    fireEvent.keyDown(within(j).getByRole('textbox', { name: 'Justificativa' }), { key: 'Enter' })
    expect(m.lancarMovimento).toHaveBeenCalledTimes(1)
    fireEvent.click(within(j).getByRole('button', { name: 'Conferir de novo' }))
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(aoConcluir).toHaveBeenCalledWith('m-novo', 800)
    expect(m.lancarMovimento).toHaveBeenCalledTimes(1)
  })

  it('CX-02 · suprimento com resposta perdida também confere o banco (tipo, valor e justificativa iguais)', async () => {
    const sup = { id: 's-1', tipo: 'suprimento', valor: 100, justificativa: 'Troco em moedas', destino: null }
    m.lerCaixa.mockReset().mockResolvedValueOnce({ gaveta: 1559.5, movimentos: [] }).mockResolvedValue({ gaveta: 1659.5, movimentos: [sup] })
    m.lancarMovimento.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    const { aoConcluir, aoFechar, j } = await preencher('suprimento', '100', 'Troco em moedas')
    fireEvent.click(within(j).getByRole('button', { name: /Confirmar/ }))
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(aoConcluir).toHaveBeenCalledWith('s-1', 100)
    expect(m.lancarMovimento).toHaveBeenCalledTimes(1)
  })

  it('CX-02 · movimento de outro valor ou justificativa não é tomado por este envio', async () => {
    const outro = { id: 'm-x', tipo: 'sangria', valor: 700, justificativa: 'Depósito no banco', destino: 'conta_banco' }
    m.lerCaixa.mockReset().mockResolvedValueOnce({ gaveta: 1559.5, movimentos: [] }).mockResolvedValue({ gaveta: 859.5, movimentos: [outro] })
    m.lancarMovimento.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    const { aoFechar, j } = await preencher()
    fireEvent.click(within(j).getByRole('button', { name: /Confirmar/ }))
    expect(await within(j).findByText(/não foi gravada/)).toBeInTheDocument()
    expect(aoFechar).not.toHaveBeenCalled()
  })

  it('CX-02 · recusa do banco é resposta certa: não relê o caixa para conferir', async () => {
    m.lancarMovimento.mockRejectedValue(new ErroRpc('valor_invalido', 'Informe um valor maior que zero'))
    const { j } = await preencher()
    fireEvent.click(within(j).getByRole('button', { name: /Confirmar/ }))
    expect(await within(j).findByText('Informe um valor maior que zero')).toBeInTheDocument()
    expect(m.lerCaixa).toHaveBeenCalledTimes(1) // só a leitura de quando a janela abriu
  })
})
