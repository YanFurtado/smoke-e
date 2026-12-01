import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
  lerGaveta: vi.fn(),
  lancarMovimento: vi.fn(),
  listarAutorizadores: vi.fn(),
  pedirToken: vi.fn(),
}))

vi.mock('@/apps/caixa/movimentos/D01', () => ({
  useSituacaoCaixa: () => ({ ...m.situacao, ultimoFechado: null, erro: null, recarregar: async () => {} }),
}))
vi.mock('./banco', () => ({
  lerGaveta: m.lerGaveta,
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
  m.lerGaveta.mockReset().mockResolvedValue(1559.5)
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
    expect(within(j).getByRole('textbox', { name: 'Destino' })).toHaveValue('Conta do banco')
    expect(m.lerGaveta).toHaveBeenCalledWith('cx-1')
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
    expect(within(j).queryByRole('textbox', { name: 'Destino' })).not.toBeInTheDocument()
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
