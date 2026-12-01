import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import { ErroRpc } from '@/lib/rpc'
import { BUSCA_MOV, PRODUTO_MOV } from './exemplo'
import * as dados from './dados'
import { MOTIVOS } from './regras'
import Tela from './Tela'

vi.mock('./dados', () => ({ buscar: vi.fn(), carregar: vi.fn(), lancar: vi.fn(), listarAutorizadores: vi.fn(), pedirToken: vi.fn() }))
vi.mock('@/app/roteador', () => ({ listarTelas: () => [{ codigo: 'H06', app: 'host', caminho: 'estoque' }] }))

const m = vi.mocked(dados)

function abrir(busca = '?tipo=entrada&local=fundo&produto=prod-2210', historico: string[] = []) {
  return renderComRoteador(<Tela />, {
    url: [...historico, `/host/estoque/movimento${busca}`],
    caminho: '/host/estoque/movimento',
    rotas: [{ path: '/host/estoque', element: <p>Lista do estoque</p> }],
  })
}
const campo = (r: string) => screen.getByLabelText(r) as HTMLInputElement
const lancarBotao = () => screen.getAllByRole('button', { name: /^Lançar (entrada|saída)$/ })[0]

beforeEach(() => {
  definirSessaoTeste({ perfil: 'gerente', permissoes: ['host.acessar', 'estoque.ver', 'estoque.entrada', 'estoque.saida'] })
  let saldo = { ...PRODUTO_MOV }
  m.carregar.mockImplementation(async () => ({ ...saldo }))
  m.buscar.mockResolvedValue(structuredClone(BUSCA_MOV))
  m.lancar.mockImplementation(async (tipo, l) => {
    const d = tipo === 'entrada' ? l.quantidade : -l.quantidade
    saldo = { ...saldo, [l.local]: saldo[l.local] + d }
    return 'mov-1'
  })
  m.listarAutorizadores.mockResolvedValue([{ id: 'u-ger', nome: 'Carla', perfil: 'Gerente' }])
  m.pedirToken.mockResolvedValue('token-1')
})
afterEach(() => vi.clearAllMocks())

describe('H09 · Entrada e saída manual', () => {
  test('ES-03 · motivos de entrada da especificação', async () => {
    abrir()
    await screen.findByTestId('h09-produto')
    const opcoes = within(campo('Motivo') as unknown as HTMLElement).getAllByRole('option').map((o) => o.textContent)
    expect(opcoes).toEqual(['Escolher', 'Compra sem nota fiscal', 'Devolução de cliente', 'Bonificação do fornecedor', 'Ajuste de inventário', 'Transferência de outra loja', 'Outro'])
  })

  test('ES-03 · motivos de saída da especificação', async () => {
    abrir('?tipo=saida&local=frente&produto=prod-2210')
    await screen.findByTestId('h09-produto')
    const opcoes = within(campo('Motivo') as unknown as HTMLElement).getAllByRole('option').map((o) => o.textContent)
    expect(opcoes.slice(1)).toEqual(MOTIVOS.saida.map(([, n]) => n))
    expect(opcoes).toContain('Furto ou extravio')
  })

  test('ES-03 · "Outro" exige observação', async () => {
    abrir()
    await screen.findByTestId('h09-produto')
    fireEvent.change(campo('Quantidade'), { target: { value: '3' } })
    fireEvent.change(campo('Motivo'), { target: { value: 'outro' } })
    fireEvent.click(lancarBotao())
    expect(await screen.findByText('Descreva o motivo em Observação')).toBeInTheDocument()
    expect(screen.queryByText(/Lançar entrada no/)).toBeNull()
  })

  test('ES-03 · saída não passa do saldo do local (Frente 22)', async () => {
    abrir('?tipo=saida&local=frente&produto=prod-2210')
    await screen.findByTestId('h09-produto')
    fireEvent.change(campo('Quantidade'), { target: { value: '23' } })
    fireEvent.change(campo('Motivo'), { target: { value: 'perda_avaria' } })
    fireEvent.click(lancarBotao())
    expect(await screen.findByText('A saída não pode ser maior que o estoque de Frente de loja (há 22)')).toBeInTheDocument()
    expect(m.lancar).not.toHaveBeenCalled()
  })

  test('ES-03 · mostra o estoque antes → depois (Fundo 48 → 60)', async () => {
    abrir()
    await screen.findByTestId('h09-produto')
    fireEvent.change(campo('Quantidade'), { target: { value: '12' } })
    const caixa = screen.getByTestId('h09-antes-depois')
    expect(caixa).toHaveTextContent('Fundo de loja agora48')
    expect(caixa).toHaveTextContent('Depois60')
  })

  test('ES-03 · confirmação mostra o nome do estoque; Voltar mantém o formulário', async () => {
    abrir()
    await screen.findByTestId('h09-produto')
    fireEvent.change(campo('Quantidade'), { target: { value: '12' } })
    fireEvent.change(campo('Motivo'), { target: { value: 'bonificacao' } })
    fireEvent.click(lancarBotao())
    const janela = await screen.findByRole('dialog', { name: 'Confirmar entrada' })
    expect(within(janela).getByText('Lançar entrada no Fundo de loja?')).toBeInTheDocument()
    expect(within(janela).getByTestId('h09-confirmacao')).toHaveTextContent('Fundo de loja: 48 → 60')
    fireEvent.click(within(janela).getByRole('button', { name: /Voltar/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(campo('Quantidade').value).toBe('12')
    expect(campo('Motivo').value).toBe('bonificacao')
    expect(m.lancar).not.toHaveBeenCalled()
  })

  test('ES-03 · lançar entrada grava pela RPC no local aberto e mostra 48 → 60', async () => {
    abrir()
    await screen.findByTestId('h09-produto')
    fireEvent.change(campo('Quantidade'), { target: { value: '12' } })
    fireEvent.change(campo('Motivo'), { target: { value: 'compra_sem_nota' } })
    fireEvent.click(lancarBotao())
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Lançar/ }))
    expect(await screen.findByText('Entrada lançada no Fundo de loja: 48 → 60')).toBeInTheDocument()
    expect(m.lancar).toHaveBeenCalledWith('entrada', expect.objectContaining({ lojaId: 'loja-pnz', produtoId: 'prod-2210', local: 'fundo', quantidade: 12, motivo: 'compra_sem_nota', custo: null }), null)
    expect(campo('Quantidade').value).toBe('')
  })

  test('ES-03 · custo opcional diferente do atual vai junto e avisa que entra no histórico', async () => {
    abrir()
    await screen.findByTestId('h09-produto')
    fireEvent.change(campo('Custo unitário (opcional)'), { target: { value: '8,10' } })
    expect(screen.getByText('Diferente do atual (R$ 7,70): entra no histórico de custo')).toBeInTheDocument()
    fireEvent.change(campo('Quantidade'), { target: { value: '5' } })
    fireEvent.change(campo('Motivo'), { target: { value: 'compra_sem_nota' } })
    fireEvent.click(lancarBotao())
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Lançar/ }))
    await waitFor(() => expect(m.lancar).toHaveBeenCalled())
    expect(m.lancar.mock.calls[0][1]).toMatchObject({ custo: 8.1 })
  })

  test('ES-03 · saída não tem campo de custo', async () => {
    abrir('?tipo=saida&local=frente&produto=prod-2210')
    await screen.findByTestId('h09-produto')
    expect(screen.queryByLabelText('Custo unitário (opcional)')).toBeNull()
  })

  test('ES-03 · sem a permissão, o banco pede a senha do supervisor e a saída é repetida com o token', async () => {
    definirSessaoTeste({ perfil: 'faturista', permissoes: ['host.acessar', 'estoque.ver'] })
    m.lancar.mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Senha do supervisor', 'estoque.saida'))
    abrir('?tipo=saida&local=frente&produto=prod-2210')
    await screen.findByTestId('h09-produto')
    fireEvent.change(campo('Quantidade'), { target: { value: '2' } })
    fireEvent.change(campo('Motivo'), { target: { value: 'uso_interno' } })
    fireEvent.click(lancarBotao())
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Lançar/ }))
    const senha = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    expect(m.listarAutorizadores).toHaveBeenCalledWith('estoque.saida', 'loja-pnz')
    fireEvent.change(within(senha).getByLabelText(/Senha/), { target: { value: '1234' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    expect(await screen.findByText('Saída lançada na Frente de loja: 22 → 20')).toBeInTheDocument()
    expect(m.pedirToken).toHaveBeenCalledWith('estoque.saida', 'u-ger', '1234', 'Saída de 2 UN na Frente de loja')
    expect(m.lancar).toHaveBeenLastCalledWith('saida', expect.objectContaining({ quantidade: 2, motivo: 'uso_interno' }), 'token-1')
  })

  test('ES-03 · sem produto na URL: busca por código, EAN ou nome e escolhe', async () => {
    abrir('?tipo=entrada&local=frente')
    fireEvent.change(await screen.findByRole('combobox', { name: 'Produto' }), { target: { value: 'isqueiro' } })
    const opcao = await screen.findByRole('option', { name: /Isqueiro Clipper Largo Estampado/ })
    expect(m.buscar).toHaveBeenCalledWith('loja-pnz', 'isqueiro')
    fireEvent.click(opcao)
    expect(await screen.findByTestId('h09-produto')).toHaveTextContent('Isqueiro Clipper Largo Estampado')
    expect(screen.getByTestId('h09-antes-depois')).toHaveTextContent('Frente de loja agora22')
  })

  test('ES-03 · Esc volta para a tela de onde veio', async () => {
    abrir('?tipo=entrada&local=fundo&produto=prod-2210', ['/host/estoque'])
    await screen.findByTestId('h09-produto')
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }))
    expect(await screen.findByText('Lista do estoque')).toBeInTheDocument()
  })
})
