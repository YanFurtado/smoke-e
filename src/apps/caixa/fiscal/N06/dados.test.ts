import { afterEach, describe, expect, test, vi } from 'vitest'

const invocar = vi.fn()
vi.mock('@/lib/supabase/cliente', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invocar(...a) } } }))

import { cancelar } from './dados'

afterEach(() => invocar.mockReset())

describe('N06 · chamada à função fiscal-cancelar', () => {
  test('FS-08 · manda nfce_id, justificativa e o token de autorização (nunca a senha)', async () => {
    invocar.mockResolvedValue({ data: { cancelada: true, cstat: '135' }, error: null })
    const r = await cancelar('nfce-1', 'Cliente desistiu da compra', 'token-1')
    expect(invocar).toHaveBeenCalledWith('fiscal-cancelar', { body: { nfce_id: 'nfce-1', justificativa: 'Cliente desistiu da compra', token_autorizacao: 'token-1' } })
    expect(r).toEqual({ status: 200, cancelada: true, cstat: '135' })
  })

  test('FS-08 · sem token (quem tem a permissão) o campo nem vai', async () => {
    invocar.mockResolvedValue({ data: { cancelada: true }, error: null })
    await cancelar('nfce-1', 'Cliente desistiu da compra', null)
    expect(invocar.mock.calls[0][1]).toEqual({ body: { nfce_id: 'nfce-1', justificativa: 'Cliente desistiu da compra' } })
  })

  test('FS-08 · recusa da função (422 do banco ou da SEFAZ) volta com status e texto', async () => {
    const corpo = { erro: 'Prazo de cancelamento da SEFAZ-PE encerrado (30 min)' }
    invocar.mockResolvedValue({ data: null, error: { context: new Response(JSON.stringify(corpo), { status: 422 }) } })
    expect(await cancelar('nfce-1', 'Cliente desistiu da compra', null)).toEqual({ status: 422, ...corpo })
  })

  test('FS-08 · função fora do ar (sem resposta) vira mensagem para tentar de novo', async () => {
    invocar.mockResolvedValue({ data: null, error: new Error('Failed to fetch') })
    const r = await cancelar('nfce-1', 'Cliente desistiu da compra', null)
    expect(r.status).toBe(0)
    expect(r.erro).toBe('Serviço fiscal indisponível. Tente de novo')
  })
})
