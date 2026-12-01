// Enquanto o banco não aceita p_uuid_local (stub-rpc.ts desligado), a observação diferente no reenvio não é avisada:
// sem o uuid no banco, o reenvio cria outra transferência com a observação nova, não reaproveita a anterior.
import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import * as rpc from '@/lib/rpc'
import { TRANSF_EXEMPLO } from './exemplo'
import * as dados from './dados'
import Tela from './Tela'

vi.mock('./dados', async (orig) => ({ ...(await orig<typeof import('./dados')>()), listarParaTransferir: vi.fn(), transferir: vi.fn() }))
vi.mock('./stub-rpc', () => ({ RPC_ACEITA_UUID_LOCAL: false }))
vi.mock('@/app/roteador', () => ({ listarTelas: () => [{ codigo: 'H06', app: 'host', caminho: 'estoque' }] }))

const m = vi.mocked(dados)

beforeEach(() => {
  definirSessaoTeste({ perfil: 'gerente', permissoes: ['host.acessar', 'estoque.ver', 'estoque.transferir'] })
  m.listarParaTransferir.mockResolvedValue(structuredClone(TRANSF_EXEMPLO))
  m.transferir.mockResolvedValue('transf-1')
})
afterEach(() => vi.clearAllMocks())

describe('H07 · sem p_uuid_local no banco', () => {
  test('ES-04 · reenvio com outra observação não mostra o aviso do envio anterior', async () => {
    m.transferir.mockRejectedValueOnce(new rpc.ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    renderComRoteador(<Tela />, { url: '/host/estoque/transferir?origem=fundo', caminho: '/host/estoque/transferir' })
    await screen.findByText('Seda Zomo King Size Brown')
    fireEvent.click(screen.getByRole('button', { name: 'Acrescentar Seda Zomo King Size Rosa' }))
    const enviar = async () => {
      fireEvent.click(screen.getAllByRole('button', { name: /^Transferir/ })[0])
      fireEvent.click(within(await screen.findByRole('dialog', { name: 'Confirmar transferência' })).getByRole('button', { name: /Transferir/ }))
    }
    fireEvent.change(screen.getByLabelText('Observação'), { target: { value: 'A' } })
    await enviar()
    await screen.findByText('Sem conexão com o servidor')
    fireEvent.change(screen.getByLabelText('Observação'), { target: { value: 'B' } })
    await enviar()
    await screen.findByText(/Transferido: 1 produto/)
    expect(screen.queryByText('A observação pode ser a do envio anterior')).toBeNull()
  })
})
