// D06 · Cancelar item: Sim/Não só com o item, S/Enter/N/Esc, sem senha por padrão e com a senha do supervisor
// quando a configuração liga (o banco recusa com senha_supervisor e a tela repete com o token de uso único).
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import { CancelarItem } from './index'

const rpc = vi.hoisted(() => ({
  cancelarItem: vi.fn(),
  autorizadores: vi.fn(),
  autorizar: vi.fn(),
}))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), ...rpc }))

const ITEM = { id: 'it-2', numero: 2, descricao: 'Papelito Marrom c/ Piteira + Bandeja', quantidade: 1, unitario: 15 }
const esperar = async (vezes = 4) => {
  for (let i = 0; i < vezes; i++) await act(async () => {})
}
const janela = () => screen.getByRole('dialog', { name: 'Cancelar o item' })
const pedeSenha = () => new ErroRpc('senha_supervisor', 'Esta função pede a senha do supervisor', 'venda.cancelar_item')

function montar(item = ITEM) {
  const aoConcluir = vi.fn()
  const { unmount } = render(<CancelarItem item={item} aoConcluir={aoConcluir} />)
  return Object.assign(aoConcluir, { desmontar: unmount })
}

describe('D06 · Cancelar item', () => {
  beforeEach(() => {
    rpc.cancelarItem.mockReset().mockResolvedValue(undefined)
    rpc.autorizadores.mockReset().mockResolvedValue([{ id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' }])
    rpc.autorizar.mockReset().mockImplementation(async (a: { p_senha: string }) => {
      if (a.p_senha !== '1234') throw new ErroRpc('senha_incorreta', 'Senha incorreta')
      return 'token-1'
    })
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
  })
  afterEach(() => reiniciarSessaoTeste())

  it('VE-03 · mostra só o item: número, nome e quantidade × preço = total', () => {
    montar({ ...ITEM, quantidade: 3, unitario: 4.5 })
    expect(janela()).toHaveTextContent('Cancelar o item?')
    const card = within(janela()).getByLabelText('Item a cancelar')
    expect(card).toHaveTextContent('Item 002')
    expect(card).toHaveTextContent('Papelito Marrom c/ Piteira + Bandeja')
    expect(card).toHaveTextContent('3 × R$ 4,50 = R$ 13,50')
    expect(screen.getByRole('button', { name: /^Sim/ })).toHaveFocus()
  })

  it('VE-03 · Sim cancela o item sem senha (só o item vai ao banco) e conclui com true', async () => {
    const aoConcluir = montar()
    fireEvent.click(screen.getByRole('button', { name: /^Sim/ }))
    await esperar()
    expect(rpc.cancelarItem).toHaveBeenCalledTimes(1)
    expect(rpc.cancelarItem).toHaveBeenCalledWith({ p_item_id: 'it-2' })
    expect(rpc.autorizar).not.toHaveBeenCalled()
    expect(aoConcluir).toHaveBeenCalledWith(true)
  })

  it('VE-03 · S e Enter confirmam; N e Esc voltam sem cancelar', async () => {
    for (const tecla of ['s', 'Enter']) {
      rpc.cancelarItem.mockClear()
      const aoConcluir = montar()
      fireEvent.keyDown(document.body, { key: tecla })
      await esperar()
      expect(rpc.cancelarItem).toHaveBeenCalledTimes(1)
      expect(aoConcluir).toHaveBeenCalledWith(true)
      aoConcluir.desmontar()
    }
    for (const tecla of ['n', 'Escape']) {
      rpc.cancelarItem.mockClear()
      const aoConcluir = montar()
      fireEvent.keyDown(document.body, { key: tecla })
      await esperar()
      expect(rpc.cancelarItem).not.toHaveBeenCalled()
      expect(aoConcluir).toHaveBeenCalledWith(false)
      aoConcluir.desmontar()
    }
  })

  it('VE-03 · S apertado duas vezes cancela uma vez só', async () => {
    let liberar = () => {}
    rpc.cancelarItem.mockReturnValue(new Promise<void>((r) => (liberar = r)))
    const aoConcluir = montar()
    fireEvent.keyDown(document.body, { key: 's' })
    fireEvent.keyDown(document.body, { key: 's' })
    await esperar()
    expect(rpc.cancelarItem).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /Cancelando/ })).toBeDisabled()
    // enquanto cancela, N e Esc não fecham a janela
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(aoConcluir).not.toHaveBeenCalled()
    liberar()
    await esperar()
    expect(aoConcluir).toHaveBeenCalledWith(true)
  })

  it('VE-03 · configuração liga a senha: o banco recusa, abre a senha do supervisor, errada fica na janela e a certa repete com o token', async () => {
    rpc.cancelarItem.mockImplementation(async (a: { p_token?: string }) => {
      if (a.p_token !== 'token-1') throw pedeSenha()
    })
    const aoConcluir = montar()
    fireEvent.click(screen.getByRole('button', { name: /^Sim/ }))
    await esperar(6)
    expect(rpc.cancelarItem).toHaveBeenNthCalledWith(1, { p_item_id: 'it-2' }) // 1ª vez sem token
    const senha = screen.getByRole('dialog', { name: 'Senha do supervisor' })
    expect(senha).toHaveTextContent('Cancelar o item 002')
    expect(rpc.autorizadores).toHaveBeenCalledWith({ p_acao: 'venda.cancelar_item', p_loja_id: LOJA_PNZ.id })
    await within(senha).findByText('Carla')
    expect(within(senha).getByLabelText('Senha de Carla')).toHaveFocus()

    fireEvent.change(within(senha).getByLabelText('Senha de Carla'), { target: { value: '0000' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    await esperar(6)
    expect(within(screen.getByRole('dialog', { name: 'Senha do supervisor' })).getByText('Senha incorreta')).toBeInTheDocument()
    expect(rpc.cancelarItem).toHaveBeenCalledTimes(1)
    expect(aoConcluir).not.toHaveBeenCalled()

    fireEvent.change(within(screen.getByRole('dialog', { name: 'Senha do supervisor' })).getByLabelText('Senha de Carla'), { target: { value: '1234' } })
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Senha do supervisor' })).getByRole('button', { name: /Autorizar/ }))
    await esperar(8)
    expect(rpc.autorizar).toHaveBeenLastCalledWith(expect.objectContaining({ p_acao: 'venda.cancelar_item', p_autorizador_id: 'u-carla', p_senha: '1234' }))
    expect(rpc.cancelarItem).toHaveBeenNthCalledWith(2, { p_item_id: 'it-2', p_token: 'token-1' })
    expect(aoConcluir).toHaveBeenCalledWith(true)
  })

  it('VE-03 · Esc na senha volta ao "Cancelar o item?" e nada é cancelado', async () => {
    rpc.cancelarItem.mockRejectedValue(pedeSenha())
    const aoConcluir = montar()
    fireEvent.keyDown(document.body, { key: 's' })
    await esperar(6)
    await within(screen.getByRole('dialog', { name: 'Senha do supervisor' })).findByText('Carla')
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await esperar(4)
    expect(screen.queryByRole('dialog', { name: 'Senha do supervisor' })).not.toBeInTheDocument()
    expect(janela()).toBeInTheDocument()
    expect(aoConcluir).not.toHaveBeenCalled()
    expect(rpc.cancelarItem).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /^Sim/ })).toBeEnabled()
  })

  it('VE-03 · erro do banco aparece na janela, não conclui e N fecha', async () => {
    rpc.cancelarItem.mockRejectedValue(new ErroRpc('item_cancelado', 'Este item já foi cancelado'))
    const aoConcluir = montar()
    fireEvent.keyDown(document.body, { key: 's' })
    await waitFor(() => expect(within(janela()).getByRole('alert')).toHaveTextContent('Este item já foi cancelado'))
    expect(aoConcluir).not.toHaveBeenCalled()
    fireEvent.keyDown(document.body, { key: 'n' })
    await esperar()
    expect(aoConcluir).toHaveBeenCalledWith(false)
  })
})
