import { describe, expect, it } from 'vitest'
import { LOJA_ID, duble } from '../fiscal-comum/dubles.ts'
import type { Deps } from '../fiscal-comum/deps.ts'
import { segredos } from './handler.ts'

const comLoja = (d: ReturnType<typeof duble>): Deps => ({ ...d, lerComoUsuario: async <T,>() => ({ codigo: 'PNZ' }) as T })
const CSC = 'ABCDEF0123456789ABCD'

describe('fiscal-segredos (FS-01, H25)', () => {
  it('CSC: cifra no serviço e grava só o cifrado; não devolve nada', async () => {
    const d = duble({ servico: { '/v1/segredos/cifrar': { status: 200, corpo: { cifrado: 'v1:xyz' } } } })
    const r = await segredos(comLoja(d), { acao: 'csc', loja_id: LOJA_ID, csc_id: '000001', csc: CSC })
    expect(r).toEqual({ status: 200, corpo: { ok: true } })
    expect(d.chamadas.find((c) => c.tipo === 'servico')!.args).toMatchObject({ loja: 'PNZ', proposito: 'csc' })
    const gravou = d.chamadas.find((c) => c.nome === 'fiscal_gravar_segredos')!.args as { p_dados: Record<string, unknown> }
    expect(gravou.p_dados).toEqual({ csc: 'v1:xyz', csc_id: '000001' })
    expect(JSON.stringify(gravou)).not.toContain(CSC)
  })

  it('sem fiscal.configurar (config_fiscal recusa) não cifra nada', async () => {
    const d = duble({ rpc: { config_fiscal: { data: null, error: { code: '42501', message: 'Sem permissão' } } } })
    const r = await segredos(comLoja(d), { acao: 'csc', loja_id: LOJA_ID, csc_id: '1', csc: CSC })
    expect(r.status).toBe(403)
    expect(d.chamadas.some((c) => c.tipo === 'servico')).toBe(false)
  })

  it('certificado: senha cifrada, conferido, .pfx no bucket privado, validade gravada', async () => {
    const d = duble({
      servico: {
        '/v1/segredos/cifrar': { status: 200, corpo: { cifrado: 'v1:senha' } },
        '/v1/certificado/validar': { status: 200, corpo: { valido: true, titular: 'EMPRESA FICTICIA LTDA', valido_ate: '2027-03-12' } },
      },
    })
    const r = await segredos(comLoja(d), { acao: 'certificado', loja_id: LOJA_ID, pfx_base64: 'AQID', senha: '123456' })
    expect(r).toEqual({ status: 200, corpo: { titular: 'EMPRESA FICTICIA LTDA', validade: '2027-03-12' } })
    expect(Object.keys(d.gravados)).toEqual(['fiscal-certificados/PNZ/a1-20261130130000.pfx'])
    const validar = d.chamadas.find((c) => c.nome === '/v1/certificado/validar')!.args as Record<string, any>
    expect(validar.certificado).toEqual({ origem: 'requisicao', pfx_base64: 'AQID', senha_cifrada: 'v1:senha' })
    const gravou = d.chamadas.find((c) => c.nome === 'fiscal_gravar_segredos')!.args as { p_dados: Record<string, unknown> }
    expect(gravou.p_dados).toMatchObject({ certificado_senha: 'v1:senha', certificado_validade: '2027-03-12' })
    expect(JSON.stringify(gravou)).not.toContain('123456')
  })

  it('certificado com senha errada não é guardado', async () => {
    const d = duble({
      servico: {
        '/v1/segredos/cifrar': { status: 200, corpo: { cifrado: 'v1:senha' } },
        '/v1/certificado/validar': { status: 200, corpo: { valido: false, motivo: 'certificado inválido ou a senha não confere' } },
      },
    })
    const r = await segredos(comLoja(d), { acao: 'certificado', loja_id: LOJA_ID, pfx_base64: 'AQID', senha: 'errada' })
    expect(r.status).toBe(422)
    expect(Object.keys(d.gravados)).toHaveLength(0)
  })

  it('entrada inválida', async () => {
    const r = await segredos(comLoja(duble()), { acao: 'csc', loja_id: LOJA_ID, csc_id: 'abc', csc: 'curto' })
    expect(r.status).toBe(422)
    expect((r.corpo as { erros: string[] }).erros).toHaveLength(2)
  })
})
