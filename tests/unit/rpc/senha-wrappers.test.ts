// Wrappers de senha (BD-09): o banco devolve null na senha errada (para gravar a tentativa) e o wrapper vira o ErroRpc de sempre.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.fn()
vi.mock('@/lib/supabase/cliente', () => ({ supabase: { rpc } }))

const { abrirCaixa, autorizar, ErroRpc } = await import('@/lib/rpc')

async function recusa(promessa: Promise<unknown>): Promise<InstanceType<typeof ErroRpc>> {
  try {
    await promessa
  } catch (e) {
    expect(e).toBeInstanceOf(ErroRpc)
    return e as InstanceType<typeof ErroRpc>
  }
  throw new Error('devia ter recusado')
}

describe('BD-09 · autorizar', () => {
  beforeEach(() => rpc.mockReset())

  it('devolve o token quando a senha confere', async () => {
    rpc.mockResolvedValue({ data: 'tok-1', error: null })
    expect(await autorizar({ p_acao: 'venda.cancelar_finalizada', p_autorizador_id: 'u1', p_senha: '123456' })).toBe('tok-1')
  })

  it('null (senha errada gravada pelo banco) vira ErroRpc senha_incorreta com o texto do supervisor', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    const e = await recusa(autorizar({ p_acao: 'venda.cancelar_finalizada', p_autorizador_id: 'u1', p_senha: '000000' }))
    expect(e.codigo).toBe('senha_incorreta')
    expect(e.message).toBe('Senha incorreta')
  })

  it('null numa ação de senha do administrador vira "Senha do administrador incorreta"', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    const e = await recusa(autorizar({ p_acao: 'caixa.credito_cliente', p_autorizador_id: 'u1', p_senha: '000000' }))
    expect(e.codigo).toBe('senha_incorreta')
    expect(e.message).toBe('Senha do administrador incorreta')
  })

  it('o bloqueio do banco chega como muitas_tentativas, com o texto do banco', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'Muitas tentativas. Aguarde 15 minutos', hint: 'muitas_tentativas', details: '' } })
    const e = await recusa(autorizar({ p_acao: 'venda.cancelar_finalizada', p_autorizador_id: 'u1', p_senha: '111111' }))
    expect(e.codigo).toBe('muitas_tentativas')
    expect(e.message).toBe('Muitas tentativas. Aguarde 15 minutos')
  })

  it('outras recusas do banco continuam como sempre (sem_direito)', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'Quem autoriza não tem permissão para esta função', hint: 'sem_direito', details: '' } })
    const e = await recusa(autorizar({ p_acao: 'venda.cancelar_finalizada', p_autorizador_id: 'u1', p_senha: '111111' }))
    expect(e.codigo).toBe('sem_direito')
  })
})

describe('BD-09 · abrirCaixa', () => {
  beforeEach(() => rpc.mockReset())

  it('devolve o id do caixa quando a senha confere', async () => {
    rpc.mockResolvedValue({ data: 'cx-1', error: null })
    expect(await abrirCaixa({ p_terminal_id: 't1', p_senha: '123456', p_fundo_troco: 100 })).toBe('cx-1')
  })

  it('null vira ErroRpc senha_incorreta ("Senha incorreta")', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    const e = await recusa(abrirCaixa({ p_terminal_id: 't1', p_senha: '000000' }))
    expect(e.codigo).toBe('senha_incorreta')
    expect(e.message).toBe('Senha incorreta')
  })

  it('o bloqueio chega como muitas_tentativas', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'Muitas tentativas. Aguarde 15 minutos', hint: 'muitas_tentativas', details: '' } })
    const e = await recusa(abrirCaixa({ p_terminal_id: 't1', p_senha: '123456' }))
    expect(e.codigo).toBe('muitas_tentativas')
  })
})
