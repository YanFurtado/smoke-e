import { describe, expect, it } from 'vitest'
import { CHAVE } from './dubles.ts'
import { caminhoArquivo, chamarServico, deBase64, paraBase64, segredoConfere } from './http.ts'
import { chaveValida, validarCancelar, validarEmitir } from './validar.ts'

describe('fiscal-comum', () => {
  it('chave de acesso: 44 dígitos, modelo 65 e dígito verificador', () => {
    expect(chaveValida(CHAVE)).toBe(true)
    expect(chaveValida(CHAVE.slice(0, 43) + '1')).toBe(false)
    expect(chaveValida(CHAVE.replace('6500', '5500'))).toBe(false)
  })

  it('justificativa normaliza espaços e conta 15 caracteres', () => {
    const r = validarCancelar({ nfce_id: '11111111-1111-4111-8111-111111111111', justificativa: '  Cliente   desistiu  da compra ' })
    expect(r.ok && r.valor.justificativa).toBe('Cliente desistiu da compra')
    expect(validarEmitir(null).ok).toBe(false)
  })

  it('base64 ida e volta, inclusive arquivo maior que a pilha', () => {
    const grande = new Uint8Array(200_000).map((_, i) => i % 256)
    expect(deBase64(paraBase64(grande))).toEqual(grande)
  })

  it('pasta do Storage usa o mês no fuso da loja', () => {
    expect(caminhoArquivo('LEM', new Date('2026-12-01T02:00:00Z'), CHAVE, 'nfce', 'xml')).toBe(`LEM/2026/11/${CHAVE}-nfce.xml`)
  })

  it('segredo do cron: vazio ou curto nunca confere', () => {
    const s = 'x'.repeat(40)
    expect(segredoConfere(s, s)).toBe(true)
    expect(segredoConfere('', '')).toBe(false)
    expect(segredoConfere('abc', 'abc')).toBe(false)
    expect(segredoConfere(s.slice(0, 39) + 'y', s)).toBe(false)
  })

  it('chamarServico manda o token e trata tempo esgotado', async () => {
    let auth = ''
    const ok = await chamarServico({ url: 'http://nfe-service:8100/', token: 't', timeoutMs: 1000 }, '/v1/x', { a: 1 }, (async (_u: string, init: RequestInit) => {
      auth = (init.headers as Record<string, string>).Authorization
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as unknown as typeof fetch)
    expect(ok).toEqual({ status: 200, corpo: { ok: true } })
    expect(auth).toBe('Bearer t')

    const lento = (async (_u: string, init: RequestInit) =>
      new Promise((_r, rej) => init.signal?.addEventListener('abort', () => rej(Object.assign(new Error('x'), { name: 'AbortError' }))))) as unknown as typeof fetch
    const r = await chamarServico({ url: 'http://x', token: 't', timeoutMs: 10 }, '/v1/x', {}, lento)
    expect(r.status).toBe(0)
  })
})
