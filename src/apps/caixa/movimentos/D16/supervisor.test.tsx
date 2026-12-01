// D16 · senha do supervisor dentro da janela (useSupervisor): quem tem a permissão não digita nada; quem não tem
// escolhe quem autoriza; ação que só o banco conhece entra por exigir(acao).
import { act, renderHook, waitFor } from '@testing-library/react'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import { useSupervisor } from './supervisor'

const m = vi.hoisted(() => ({ autorizadores: vi.fn(), autorizar: vi.fn() }))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), autorizadores: m.autorizadores, autorizar: m.autorizar }))

const CARLA = { id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' }
const BIA = { id: 'u-bia', nome: 'Bia', perfil: 'Gerente' }

beforeEach(() => {
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', terminal: TERMINAL_01, permissoes: [] })
  m.autorizadores.mockReset().mockResolvedValue([CARLA, BIA])
  m.autorizar.mockReset().mockResolvedValue('token-1')
})
afterEach(() => reiniciarSessaoTeste())

describe('D16 · useSupervisor', () => {
  it('quem tem a permissão da ação passa direto: sem lista, sem senha, token nulo', async () => {
    definirSessaoTeste({ nome: 'Carla', perfil: 'supervisor_caixa', terminal: TERMINAL_01, permissoes: ['venda.cancelar_finalizada'] })
    const { result } = renderHook(() => useSupervisor('venda.cancelar_finalizada'))
    expect(result.current.pede).toBe(false)
    await expect(result.current.conferir('x')).resolves.toEqual({ ok: true, token: null })
    expect(m.autorizadores).not.toHaveBeenCalled()
    expect(m.autorizar).not.toHaveBeenCalled()
  })

  it('quem não tem: lista os autorizadores da ação, escolhe o primeiro e confere a senha no banco', async () => {
    const { result } = renderHook(() => useSupervisor('venda.cancelar_finalizada'))
    await waitFor(() => expect(result.current.lista).toHaveLength(2))
    expect(m.autorizadores).toHaveBeenCalledWith({ p_acao: 'venda.cancelar_finalizada' })
    expect(result.current.autorizadorId).toBe('u-carla')
    act(() => result.current.digitar('abc123'))
    let r: unknown
    await act(async () => {
      r = await result.current.conferir('Cancelar venda DAV 001482')
    })
    expect(r).toEqual({ ok: true, token: 'token-1' })
    expect(m.autorizar).toHaveBeenCalledWith({ p_acao: 'venda.cancelar_finalizada', p_autorizador_id: 'u-carla', p_senha: 'abc123', p_motivo: 'Cancelar venda DAV 001482' })
  })

  it('sem senha digitada não chama o banco; senha errada mostra a mensagem do banco e limpa a senha', async () => {
    const { result } = renderHook(() => useSupervisor('venda.alterar_pagamento'))
    await waitFor(() => expect(result.current.lista).toHaveLength(2))
    await act(async () => {
      expect(await result.current.conferir('x')).toEqual({ ok: false })
    })
    expect(result.current.erro).toBe('Informe a senha')
    expect(m.autorizar).not.toHaveBeenCalled()
    m.autorizar.mockRejectedValue(new ErroRpc('senha_incorreta', 'Senha incorreta'))
    act(() => result.current.digitar('errada'))
    await act(async () => {
      expect(await result.current.conferir('x')).toEqual({ ok: false })
    })
    expect(result.current.erro).toBe('Senha incorreta')
    expect(result.current.senha).toBe('')
  })

  it('troca e devolução: começa sem pedir; exigir(acao do banco) passa a pedir a senha daquela ação', async () => {
    const { result } = renderHook(() => useSupervisor())
    expect(result.current.pede).toBe(false)
    expect(m.autorizadores).not.toHaveBeenCalled()
    await expect(result.current.conferir('x')).resolves.toEqual({ ok: true, token: null })
    act(() => result.current.exigir('venda.troca_fora_prazo'))
    expect(result.current.pede).toBe(true)
    expect(result.current.acao).toBe('venda.troca_fora_prazo')
    await waitFor(() => expect(result.current.lista).toHaveLength(2))
    expect(m.autorizadores).toHaveBeenCalledWith({ p_acao: 'venda.troca_fora_prazo' })
    act(() => result.current.escolher('u-bia'))
    act(() => result.current.digitar('senha'))
    await act(async () => {
      await result.current.conferir('Troca fora do prazo')
    })
    expect(m.autorizar).toHaveBeenCalledWith({ p_acao: 'venda.troca_fora_prazo', p_autorizador_id: 'u-bia', p_senha: 'senha', p_motivo: 'Troca fora do prazo' })
  })

  it('o banco pode trocar a ação pedida (fora do prazo depois de senha da troca): recarrega a lista da nova ação', async () => {
    const { result } = renderHook(() => useSupervisor())
    act(() => result.current.exigir('venda.devolucao_autorizar'))
    await waitFor(() => expect(result.current.lista).toHaveLength(2))
    act(() => result.current.exigir('venda.troca_fora_prazo'))
    await waitFor(() => expect(m.autorizadores).toHaveBeenLastCalledWith({ p_acao: 'venda.troca_fora_prazo' }))
    expect(result.current.acao).toBe('venda.troca_fora_prazo')
  })
})
