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

  it('sem fiscal.configurar: não cifra nada, não registra e devolve o código da senha que o banco pede (administrador)', async () => {
    const d = duble({
      rpc: {
        config_fiscal: { data: null, error: { code: 'P0001', hint: 'sem_permissao', message: 'Você não tem permissão para esta função' } },
        fiscal_autorizar_segredos: { data: null, error: { code: 'P0001', hint: 'senha_administrador', message: 'Esta função pede a senha do administrador' } },
      },
    })
    const r = await segredos(comLoja(d), { acao: 'csc', loja_id: LOJA_ID, csc_id: '1', csc: CSC })
    expect(r.status).toBe(422)
    expect(r.corpo).toEqual({ erro: 'Esta função pede a senha do administrador', codigo: 'senha_administrador' })
    expect(d.chamadas.some((c) => c.tipo === 'servico' || c.tipo === 'gravar' || c.nome === 'fiscal_gravar_segredos')).toBe(false)
    // o único pedido de autorização é o que o banco recusa (sem token): nada fica registrado
    expect(d.chamadas.filter((c) => c.nome === 'fiscal_autorizar_segredos').map((c) => (c.args as { p_token: unknown }).p_token)).toEqual([null])
  })

  it('a senha pedida é a do supervisor quando o banco diz supervisor (código vem do hint, não do texto)', async () => {
    const d = duble({
      rpc: {
        config_fiscal: { data: null, error: { code: 'P0001', hint: 'sem_permissao', message: 'Você não tem permissão para esta função' } },
        fiscal_autorizar_segredos: { data: null, error: { code: 'P0001', hint: 'senha_supervisor', message: 'Texto qualquer sem a palavra supervisor' } },
      },
    })
    const r = await segredos(comLoja(d), { acao: 'certificado', loja_id: LOJA_ID, pfx_base64: 'AQID', senha: '123456' })
    expect((r.corpo as { codigo: string }).codigo).toBe('senha_supervisor')
  })

  it('erro que não é de regra do banco (sem hint) não inventa código', async () => {
    const d = duble({ rpc: { config_fiscal: { data: null, error: { code: '42501', message: 'permission denied for function config_fiscal' } }, fiscal_autorizar_segredos: { data: null, error: { code: '42501', message: 'permission denied' } } } })
    const r = await segredos(comLoja(d), { acao: 'csc', loja_id: LOJA_ID, csc_id: '1', csc: CSC })
    expect(r.status).toBe(403)
    expect(r.corpo).toEqual({ erro: 'permission denied' })
  })

  it('com a permissão (sem token): confere só a permissão no começo e registra a autorização depois de cifrar, antes de gravar', async () => {
    const d = duble({ servico: { '/v1/segredos/cifrar': { status: 200, corpo: { cifrado: 'v1:xyz' } } } })
    await segredos(comLoja(d), { acao: 'csc', loja_id: LOJA_ID, csc_id: '1', csc: CSC })
    expect(d.chamadas.map((c) => c.nome)).toEqual(['config_fiscal', '/v1/segredos/cifrar', 'fiscal_autorizar_segredos', 'fiscal_gravar_segredos'])
    expect(d.chamadas[2]).toMatchObject({ tipo: 'rpcUsuario', args: { p_loja_id: LOJA_ID, p_acao: 'csc', p_token: null } })
  })

  it('com o token do supervisor: não gasta o token no começo; gasta depois de cifrar, junto da gravação', async () => {
    const TOKEN = '44444444-4444-4444-8444-444444444444'
    const d = duble({ servico: { '/v1/segredos/cifrar': { status: 200, corpo: { cifrado: 'v1:xyz' } } } })
    await segredos(comLoja(d), { acao: 'csc', loja_id: LOJA_ID, csc_id: '1', csc: CSC, token_autorizacao: TOKEN })
    expect(d.chamadas.map((c) => c.nome)).toEqual(['/v1/segredos/cifrar', 'fiscal_autorizar_segredos', 'fiscal_gravar_segredos'])
    expect(d.chamadas[1]).toMatchObject({ tipo: 'rpcUsuario', args: { p_loja_id: LOJA_ID, p_acao: 'csc', p_token: TOKEN } })
  })

  it('token já usado, vencido ou de outra ação: o banco recusa depois da validação, nada é gravado e o código estável vem do hint', async () => {
    const d = duble({
      servico: {
        '/v1/segredos/cifrar': { status: 200, corpo: { cifrado: 'v1:senha' } },
        '/v1/certificado/validar': { status: 200, corpo: { valido: true, titular: 'X', valido_ate: '2027-03-12' } },
      },
      rpc: { fiscal_autorizar_segredos: { data: null, error: { code: 'P0001', hint: 'token_usado', message: 'Esta autorização já foi usada. Peça a senha de novo' } } },
    })
    const r = await segredos(comLoja(d), { acao: 'certificado', loja_id: LOJA_ID, pfx_base64: 'AQID', senha: '123456', token_autorizacao: '44444444-4444-4444-8444-444444444444' })
    expect(r.corpo).toEqual({ erro: 'Esta autorização já foi usada. Peça a senha de novo', codigo: 'token_usado' })
    expect(Object.keys(d.gravados)).toHaveLength(0)
    expect(d.chamadas.some((c) => c.nome === 'fiscal_gravar_segredos')).toBe(false)
  })

  it('token inválido é recusado antes do banco', async () => {
    const d = duble()
    expect((await segredos(comLoja(d), { acao: 'csc', loja_id: LOJA_ID, csc_id: '1', csc: CSC, token_autorizacao: 'x' })).status).toBe(422)
    expect(d.chamadas).toHaveLength(0)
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
    expect(d.chamadas.some((c) => c.nome === 'fiscal_gravar_segredos')).toBe(false)
  })

  it('senha do .pfx errada (revisão): não registra autorização nem gasta o token, com permissão ou com token do supervisor', async () => {
    const invalido = {
      '/v1/segredos/cifrar': { status: 200, corpo: { cifrado: 'v1:senha' } },
      '/v1/certificado/validar': { status: 200, corpo: { valido: false, motivo: 'certificado inválido ou a senha não confere' } },
    }
    for (const token_autorizacao of [undefined, '44444444-4444-4444-8444-444444444444']) {
      const d = duble({ servico: invalido })
      const r = await segredos(comLoja(d), { acao: 'certificado', loja_id: LOJA_ID, pfx_base64: 'AQID', senha: 'errada', token_autorizacao })
      expect(r).toEqual({ status: 422, corpo: { erro: 'certificado inválido ou a senha não confere' } })
      expect(d.chamadas.filter((c) => c.nome === 'fiscal_autorizar_segredos')).toHaveLength(0)
    }
  })

  it('certificado: a autorização é registrada só depois do certificado conferido, antes de guardar o .pfx e gravar', async () => {
    const d = duble({
      servico: {
        '/v1/segredos/cifrar': { status: 200, corpo: { cifrado: 'v1:senha' } },
        '/v1/certificado/validar': { status: 200, corpo: { valido: true, titular: 'EMPRESA FICTICIA LTDA', valido_ate: '2027-03-12' } },
      },
    })
    await segredos(comLoja(d), { acao: 'certificado', loja_id: LOJA_ID, pfx_base64: 'AQID', senha: '123456' })
    expect(d.chamadas.map((c) => c.nome)).toEqual([
      'config_fiscal', '/v1/segredos/cifrar', '/v1/certificado/validar', 'fiscal_autorizar_segredos', 'fiscal-certificados/PNZ/a1-20261130130000.pfx', 'fiscal_gravar_segredos',
    ])
  })

  it('entrada inválida', async () => {
    const r = await segredos(comLoja(duble()), { acao: 'csc', loja_id: LOJA_ID, csc_id: 'abc', csc: 'curto' })
    expect(r.status).toBe(422)
    expect((r.corpo as { erros: string[] }).erros).toHaveLength(2)
  })
})
