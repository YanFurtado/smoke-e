const f = vi.hoisted(() => ({ invoke: vi.fn() }))
vi.mock('@/lib/supabase/cliente', () => ({ supabase: { functions: { invoke: f.invoke } } }))

import { ErroRpc } from '@/lib/rpc'
import { criarContaUsuario, MENSAGEM_SEM_FUNCAO } from './stub-rpc'

const pedido = { usuario_id: 'u-1', email: 'a@exemplo.test', senha: '123456' }

describe('RT-04 · H19 · função de borda usuarios-admin (stub)', () => {
  beforeEach(() => f.invoke.mockReset())

  it('RT-04 · chama usuarios-admin com criar_conta e devolve o auth_id', async () => {
    f.invoke.mockResolvedValue({ data: { auth_id: 'auth-9' }, error: null })
    await expect(criarContaUsuario(pedido)).resolves.toEqual({ auth_id: 'auth-9' })
    expect(f.invoke).toHaveBeenCalledWith('usuarios-admin', { body: { acao: 'criar_conta', ...pedido } })
  })

  it('RT-04 · função ainda não publicada (404) vira nao_implementado com texto para a tela', async () => {
    f.invoke.mockResolvedValue({ data: null, error: { context: new Response('{}', { status: 404 }) } })
    const e = await criarContaUsuario(pedido).catch((x) => x)
    expect(e).toBeInstanceOf(ErroRpc)
    expect(e).toMatchObject({ codigo: 'nao_implementado', message: MENSAGEM_SEM_FUNCAO })
  })

  it('RT-04 · recusa da função ({codigo, mensagem}) chega como ErroRpc', async () => {
    f.invoke.mockResolvedValue({ data: null, error: { context: new Response(JSON.stringify({ codigo: 'email_repetido', mensagem: 'Já existe uma conta com esse e-mail' }), { status: 409 }) } })
    await expect(criarContaUsuario(pedido)).rejects.toMatchObject({ codigo: 'email_repetido', message: 'Já existe uma conta com esse e-mail' })
  })
})
