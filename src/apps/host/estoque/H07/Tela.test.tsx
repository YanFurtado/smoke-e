import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import * as rpc from '@/lib/rpc'
import { TRANSF_EXEMPLO } from './exemplo'
import * as dados from './dados'
import Tela from './Tela'

vi.mock('./dados', async (orig) => ({ ...(await orig<typeof import('./dados')>()), listarParaTransferir: vi.fn(), transferir: vi.fn() }))
vi.mock('@/lib/rpc', async (orig) => ({ ...(await orig<typeof import('@/lib/rpc')>()), autorizadores: vi.fn(), autorizar: vi.fn() }))
vi.mock('./stub-rpc', () => ({ RPC_ACEITA_UUID_LOCAL: true }))
vi.mock('@/app/roteador', () => ({ listarTelas: () => [{ codigo: 'H06', app: 'host', caminho: 'estoque' }] }))

const m = vi.mocked(dados)
const r = vi.mocked(rpc)

function abrir(busca = '?origem=fundo', historico: string[] = []) {
  return renderComRoteador(<Tela />, {
    url: [...historico, `/host/estoque/transferir${busca}`],
    caminho: '/host/estoque/transferir',
    rotas: [{ path: '/host/estoque', element: <p>Lista do estoque</p> }],
  })
}
const acrescentar = (nome: string) => fireEvent.click(screen.getByRole('button', { name: `Acrescentar ${nome}` }))

beforeEach(() => {
  definirSessaoTeste({ perfil: 'gerente', permissoes: ['host.acessar', 'estoque.ver', 'estoque.transferir'] })
  m.listarParaTransferir.mockResolvedValue(structuredClone(TRANSF_EXEMPLO))
  m.transferir.mockResolvedValue('transf-1')
  r.autorizadores.mockResolvedValue([{ id: 'u-ger', nome: 'Carla', perfil: 'Gerente' }])
  r.autorizar.mockResolvedValue('token-1')
})
afterEach(() => vi.clearAllMocks())

describe('H07 · Transferir', () => {
  test('ES-04 · Fundo → Frente pela origem da URL; Frente → Fundo ao inverter', async () => {
    abrir()
    expect(await screen.findByTestId('h07-rota')).toHaveTextContent('Fundo de loja → Frente de loja')
    await screen.findByText('Seda Zomo King Size Brown')
    expect(m.listarParaTransferir).toHaveBeenCalledWith('loja-pnz', 'fundo', 'frente', '')
    fireEvent.click(screen.getByRole('button', { name: /Inverter/ }))
    await waitFor(() => expect(screen.getByTestId('h07-rota')).toHaveTextContent('Frente de loja → Fundo de loja'))
    await waitFor(() => expect(m.listarParaTransferir).toHaveBeenLastCalledWith('loja-pnz', 'frente', 'fundo', ''))
  })

  test('ES-04 · filtro "O destino precisa" mostra só quem está no mínimo ou abaixo na frente', async () => {
    abrir()
    await screen.findByText('Seda Zomo King Size Brown')
    const filtro = screen.getByRole('switch', { name: /O destino precisa/ })
    expect(filtro).toHaveTextContent('3')
    fireEvent.click(filtro)
    expect(screen.queryByText('Seda Zomo King Size Brown')).toBeNull()
    expect(screen.getByText('Seda Zomo King Size Rosa')).toBeInTheDocument()
    expect(screen.getByText('Essência Zomo Strong Mint 50 g')).toBeInTheDocument()
    // sem saldo na origem não aparece
    expect(screen.queryByText('Papelito Marrom c/ Piteira + Bandeja')).toBeNull()
  })

  test('ES-04 · acrescentar sugere o que falta para o destino passar do mínimo, sem passar da origem', async () => {
    abrir()
    await screen.findByText('Seda Zomo King Size Brown')
    acrescentar('OCB King Size Slim Ultimate')
    expect(screen.getByLabelText('Quantidade de OCB King Size Slim Ultimate')).toHaveValue('12')
    acrescentar('Essência Zomo Strong Mint 50 g')
    expect(screen.getByLabelText('Quantidade de Essência Zomo Strong Mint 50 g')).toHaveValue('11')
    expect(screen.getByTestId('h07-total')).toHaveTextContent('2 produtos · 23 un.')
  })

  test('ES-04 · quantidade acima da origem bloqueia Transferir', async () => {
    abrir()
    await screen.findByText('Seda Zomo King Size Brown')
    acrescentar('Essência Zomo Strong Mint 50 g')
    fireEvent.change(screen.getByLabelText('Quantidade de Essência Zomo Strong Mint 50 g'), { target: { value: '13' } })
    expect(screen.getByText('Há 12 no Fundo de loja')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Transferir/ })[0]).toBeDisabled()
  })

  test('ES-04 · só no fim transfere; muda na hora e sem aprovação', async () => {
    abrir()
    await screen.findByText('Seda Zomo King Size Brown')
    acrescentar('Seda Zomo King Size Rosa')
    acrescentar('OCB King Size Slim Ultimate')
    fireEvent.change(screen.getByLabelText('Quantidade de Seda Zomo King Size Rosa'), { target: { value: '10' } })
    expect(m.transferir).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: /^Transferir/ })[0])
    const janela = await screen.findByRole('dialog', { name: 'Confirmar transferência' })
    expect(within(janela).getByText('Transferir do Fundo de loja para a Frente de loja?')).toBeInTheDocument()
    fireEvent.click(within(janela).getByRole('button', { name: /Transferir/ }))
    expect(await screen.findByText(/Transferido: 2 produtos, 22 un\. do Fundo de loja para a Frente de loja/)).toBeInTheDocument()
    expect(m.transferir).toHaveBeenCalledWith(
      'loja-pnz',
      'fundo',
      'frente',
      [
        { produto_id: 'prod-6265', quantidade: 10 },
        { produto_id: 'prod-3302', quantidade: 12 },
      ],
      '',
      null,
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    )
    expect(m.transferir).toHaveBeenCalledTimes(1)
  })

  test('ES-04 · sem a permissão, pede a senha do supervisor e repete com o token', async () => {
    m.transferir.mockRejectedValueOnce(new rpc.ErroRpc('senha_supervisor', 'Senha do supervisor', 'estoque.transferir'))
    abrir()
    await screen.findByText('Seda Zomo King Size Brown')
    acrescentar('Seda Zomo King Size Rosa')
    fireEvent.click(screen.getAllByRole('button', { name: /^Transferir/ })[0])
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Transferir/ }))
    const senha = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    fireEvent.change(within(senha).getByLabelText(/Senha/), { target: { value: '1234' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    expect(await screen.findByText(/Transferido: 1 produto/)).toBeInTheDocument()
    expect(r.autorizar).toHaveBeenCalledWith(expect.objectContaining({ p_acao: 'estoque.transferir', p_autorizador_id: 'u-ger', p_senha: '1234' }))
    expect(m.transferir).toHaveBeenLastCalledWith('loja-pnz', 'fundo', 'frente', [{ produto_id: 'prod-6265', quantidade: 3 }], '', 'token-1', expect.any(String))
  })

  test('ES-04 · Esc com produtos na lista pergunta antes de descartar', async () => {
    abrir('?origem=fundo', ['/host/estoque'])
    await screen.findByText('Seda Zomo King Size Brown')
    acrescentar('Seda Zomo King Size Rosa')
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }))
    expect(await screen.findByText('Descartar a lista?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))
    await waitFor(() => expect(screen.queryByText('Descartar a lista?')).toBeNull())
    expect(screen.getByLabelText('Quantidade de Seda Zomo King Size Rosa')).toBeInTheDocument()
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }))
    fireEvent.click(await screen.findByRole('button', { name: /Descartar/ }))
    expect(await screen.findByText('Lista do estoque')).toBeInTheDocument()
  })

  test('ES-04 · Esc sem lista volta direto', async () => {
    abrir('?origem=fundo', ['/host/estoque'])
    await screen.findByText('Seda Zomo King Size Brown')
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }))
    expect(await screen.findByText('Lista do estoque')).toBeInTheDocument()
  })

  const transferirLista = async () => {
    fireEvent.click(screen.getAllByRole('button', { name: /^Transferir/ })[0])
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Confirmar transferência' })).getByRole('button', { name: /Transferir/ }))
  }

  test('ES-04 · resposta perdida e novo toque: a mesma lista vai com o mesmo uuid', async () => {
    m.transferir.mockRejectedValueOnce(new rpc.ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    abrir()
    await screen.findByText('Seda Zomo King Size Brown')
    acrescentar('Seda Zomo King Size Rosa')
    await transferirLista()
    expect(await screen.findByText('Sem conexão com o servidor')).toBeInTheDocument()
    await transferirLista()
    expect(await screen.findByText(/Transferido: 1 produto/)).toBeInTheDocument()
    expect(m.transferir).toHaveBeenCalledTimes(2)
    const [a, b] = m.transferir.mock.calls.map((c) => c[6])
    expect(a).toMatch(/^[0-9a-f-]{36}$/)
    expect(b).toBe(a)
  })

  test('ES-04 · com senha do supervisor o uuid é o mesmo na chamada sem token e na com token', async () => {
    m.transferir.mockRejectedValueOnce(new rpc.ErroRpc('senha_supervisor', 'Senha do supervisor', 'estoque.transferir'))
    abrir()
    await screen.findByText('Seda Zomo King Size Brown')
    acrescentar('Seda Zomo King Size Rosa')
    await transferirLista()
    const senha = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    fireEvent.change(within(senha).getByLabelText(/Senha/), { target: { value: '1234' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    await screen.findByText(/Transferido: 1 produto/)
    expect(m.transferir.mock.calls[0][6]).toBe(m.transferir.mock.calls[1][6])
  })

  test('ES-04 · mudar só a observação depois de falhar mantém o uuid (a observação não identifica a lista)', async () => {
    m.transferir.mockRejectedValueOnce(new rpc.ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    abrir()
    await screen.findByText('Seda Zomo King Size Brown')
    acrescentar('Seda Zomo King Size Rosa')
    await transferirLista()
    await screen.findByText('Sem conexão com o servidor')
    fireEvent.change(screen.getByLabelText('Observação'), { target: { value: 'Reposição da gôndola' } })
    await transferirLista()
    await screen.findByText(/Transferido: 1 produto/)
    expect(m.transferir).toHaveBeenCalledTimes(2)
    expect(m.transferir.mock.calls[1][4]).toBe('Reposição da gôndola')
    expect(m.transferir.mock.calls[1][6]).toBe(m.transferir.mock.calls[0][6])
  })

  test('ES-04 · reenvio com o mesmo uuid e outra observação: avisa que pode valer a do envio anterior', async () => {
    m.transferir.mockRejectedValueOnce(new rpc.ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    abrir()
    await screen.findByText('Seda Zomo King Size Brown')
    acrescentar('Seda Zomo King Size Rosa')
    fireEvent.change(screen.getByLabelText('Observação'), { target: { value: 'Reposição da gôndola' } })
    await transferirLista()
    await screen.findByText('Sem conexão com o servidor')
    fireEvent.change(screen.getByLabelText('Observação'), { target: { value: 'Reposição do sábado' } })
    await transferirLista()
    await screen.findByText(/Transferido: 1 produto/)
    const aviso = screen.getByText('A observação pode ser a do envio anterior')
    expect(aviso.parentElement).toHaveTextContent('com a observação "Reposição da gôndola"')
    expect(aviso.parentElement).toHaveTextContent('Se aquele envio chegou ao banco, vale a observação dele')
    // o uuid é o mesmo e a observação mandada agora é a nova (quem decide é o banco)
    expect(m.transferir.mock.calls[1][4]).toBe('Reposição do sábado')
    expect(m.transferir.mock.calls[1][6]).toBe(m.transferir.mock.calls[0][6])
  })

  test('ES-04 · reenvio com a mesma observação, ou primeiro envio, não avisa nada', async () => {
    m.transferir.mockRejectedValueOnce(new rpc.ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    abrir()
    await screen.findByText('Seda Zomo King Size Brown')
    acrescentar('Seda Zomo King Size Rosa')
    fireEvent.change(screen.getByLabelText('Observação'), { target: { value: ' Reposição ' } })
    await transferirLista()
    await screen.findByText('Sem conexão com o servidor')
    fireEvent.change(screen.getByLabelText('Observação'), { target: { value: 'Reposição' } })
    await transferirLista()
    await screen.findByText(/Transferido: 1 produto/)
    expect(screen.queryByText('A observação pode ser a do envio anterior')).toBeNull()
    acrescentar('OCB King Size Slim Ultimate')
    await transferirLista()
    await waitFor(() => expect(m.transferir).toHaveBeenCalledTimes(3))
    expect(screen.queryByText('A observação pode ser a do envio anterior')).toBeNull()
  })

  test('ES-04 · lista alterada ou nova depois de transferir usa uuid novo', async () => {
    m.transferir.mockRejectedValueOnce(new rpc.ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    abrir()
    await screen.findByText('Seda Zomo King Size Brown')
    acrescentar('Seda Zomo King Size Rosa')
    await transferirLista()
    await screen.findByText('Sem conexão com o servidor')
    fireEvent.change(screen.getByLabelText('Quantidade de Seda Zomo King Size Rosa'), { target: { value: '5' } })
    await transferirLista()
    await screen.findByText(/Transferido: 1 produto/)
    acrescentar('OCB King Size Slim Ultimate')
    await transferirLista()
    await waitFor(() => expect(m.transferir).toHaveBeenCalledTimes(3))
    const [a, b, c] = m.transferir.mock.calls.map((x) => x[6])
    expect(new Set([a, b, c]).size).toBe(3)
  })

  test('ES-04 · saindo da Frente, a quantidade máxima é o disponível (frente menos o reservado)', async () => {
    const lista = structuredClone(TRANSF_EXEMPLO)
    lista[1] = { ...lista[1], origem: 8, reservado: 3 } // Seda Rosa: 11 na Frente, 3 em venda aberta
    m.listarParaTransferir.mockResolvedValue(lista)
    abrir('?origem=frente')
    await screen.findByText('Seda Zomo King Size Brown')
    expect(screen.getByText(/frente 8 \(\+3 reservados\)/)).toBeInTheDocument()
    acrescentar('Seda Zomo King Size Rosa')
    fireEvent.change(screen.getByLabelText('Quantidade de Seda Zomo King Size Rosa'), { target: { value: '9' } })
    expect(screen.getByText('Há 8 na Frente de loja (3 em venda aberta)')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Transferir/ })[0]).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Quantidade de Seda Zomo King Size Rosa'), { target: { value: '8' } })
    expect(screen.getAllByRole('button', { name: /^Transferir/ })[0]).toBeEnabled()
  })
})
