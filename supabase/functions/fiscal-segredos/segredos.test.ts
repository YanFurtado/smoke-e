import { describe, expect, it } from 'vitest'
import { LOJA_ID, duble } from '../fiscal-comum/dubles.ts'
import type { Deps } from '../fiscal-comum/deps.ts'
import { segredos } from './handler.ts'

const comLoja = (d: ReturnType<typeof duble>): Deps => ({ ...d, lerComoUsuario: async <T,>() => ({ codigo: 'PNZ' }) as T })
const CSC = 'ABCDEF0123456789ABCD'
const TOKEN = '44444444-4444-4444-8444-444444444444'
const USUARIO = '55555555-5555-4555-8555-555555555555'
const CONFERIDO = { data: { ok: true, via: 'permissao', usuario_id: USUARIO }, error: null }
const CIFRA_OK = { '/v1/segredos/cifrar': { status: 200, corpo: { cifrado: 'v1:xyz' } } }
const nomes = (d: ReturnType<typeof duble>) => d.chamadas.map((c) => c.nome)
const gravou = (d: ReturnType<typeof duble>) => d.chamadas.find((c) => c.nome === 'fiscal_gravar_segredos')!.args as { p_dados: Record<string, unknown>; p_usuario_id: string; p_acao: string; p_token: string | null }

describe('fiscal-segredos (FS-01, H25)', () => {
  it('CSC: confere sem gastar nada, cifra no serviço e grava só o cifrado junto da autorização; não devolve nada', async () => {
    const d = duble({ rpc: { fiscal_conferir_segredos: CONFERIDO }, servico: CIFRA_OK })
    const r = await segredos(comLoja(d), { acao: 'csc', loja_id: LOJA_ID, csc_id: '000001', csc: CSC })
    expect(r).toEqual({ status: 200, corpo: { ok: true } })
    expect(d.chamadas.find((c) => c.tipo === 'servico')!.args).toMatchObject({ loja: 'PNZ', proposito: 'csc' })
    expect(nomes(d)).toEqual(['fiscal_conferir_segredos', '/v1/segredos/cifrar', 'fiscal_gravar_segredos'])
    expect(gravou(d)).toEqual({ p_loja_id: LOJA_ID, p_dados: { csc: 'v1:xyz', csc_id: '000001' }, p_usuario_id: USUARIO, p_acao: 'csc', p_token: null })
    expect(JSON.stringify(gravou(d))).not.toContain(CSC)
  })

  it('a conferência é do usuário logado (rpcUsuario) e a gravação é do serviço (rpcServico)', async () => {
    const d = duble({ rpc: { fiscal_conferir_segredos: CONFERIDO }, servico: CIFRA_OK })
    await segredos(comLoja(d), { acao: 'csc', loja_id: LOJA_ID, csc_id: '1', csc: CSC })
    expect(d.chamadas.find((c) => c.nome === 'fiscal_conferir_segredos')!.tipo).toBe('rpcUsuario')
    expect(d.chamadas.find((c) => c.nome === 'fiscal_gravar_segredos')!.tipo).toBe('rpcServico')
  })

  it('sem fiscal.configurar e sem token: nada é cifrado nem gravado, e o código da senha pedida vem do hint do banco (administrador)', async () => {
    const d = duble({ rpc: { fiscal_conferir_segredos: { data: null, error: { code: 'P0001', hint: 'senha_administrador', message: 'Esta função pede a senha do administrador' } } } })
    const r = await segredos(comLoja(d), { acao: 'csc', loja_id: LOJA_ID, csc_id: '1', csc: CSC })
    expect(r.status).toBe(422)
    expect(r.corpo).toEqual({ erro: 'Esta função pede a senha do administrador', codigo: 'senha_administrador' })
    expect(nomes(d)).toEqual(['fiscal_conferir_segredos'])
  })

  it('a senha pedida é a do supervisor quando o banco diz supervisor (código vem do hint, não do texto)', async () => {
    const d = duble({ rpc: { fiscal_conferir_segredos: { data: null, error: { code: 'P0001', hint: 'senha_supervisor', message: 'Texto qualquer sem a palavra supervisor' } } } })
    const r = await segredos(comLoja(d), { acao: 'certificado', loja_id: LOJA_ID, pfx_base64: 'AQID', senha: '123456' })
    expect((r.corpo as { codigo: string }).codigo).toBe('senha_supervisor')
  })

  it('erro que não é de regra do banco (sem hint) não inventa código', async () => {
    const d = duble({ rpc: { fiscal_conferir_segredos: { data: null, error: { code: '42501', message: 'permission denied' } } } })
    const r = await segredos(comLoja(d), { acao: 'csc', loja_id: LOJA_ID, csc_id: '1', csc: CSC })
    expect(r.status).toBe(403)
    expect(r.corpo).toEqual({ erro: 'permission denied' })
  })

  it('com o token do supervisor: o token vai à conferência (sem gastar) e à gravação (que o gasta junto da troca)', async () => {
    const d = duble({ rpc: { fiscal_conferir_segredos: { data: { ok: true, via: 'token', usuario_id: USUARIO }, error: null } }, servico: CIFRA_OK })
    await segredos(comLoja(d), { acao: 'csc', loja_id: LOJA_ID, csc_id: '1', csc: CSC, token_autorizacao: TOKEN })
    expect(d.chamadas.find((c) => c.nome === 'fiscal_conferir_segredos')!.args).toEqual({ p_loja_id: LOJA_ID, p_acao: 'csc', p_token: TOKEN })
    expect(gravou(d)).toMatchObject({ p_token: TOKEN, p_usuario_id: USUARIO, p_acao: 'csc' })
    expect(nomes(d)).toEqual(['fiscal_conferir_segredos', '/v1/segredos/cifrar', 'fiscal_gravar_segredos'])
  })

  it('token usado ou vencido entre a conferência e a gravação: o banco recusa, nada é gravado e o código estável vem do hint', async () => {
    const d = duble({
      rpc: { fiscal_conferir_segredos: CONFERIDO, fiscal_gravar_segredos: { data: null, error: { code: 'P0001', hint: 'token_usado', message: 'Esta autorização já foi usada. Peça a senha de novo' } } },
      servico: {
        '/v1/segredos/cifrar': { status: 200, corpo: { cifrado: 'v1:senha' } },
        '/v1/certificado/validar': { status: 200, corpo: { valido: true, titular: 'X', valido_ate: '2027-03-12' } },
      },
    })
    const r = await segredos(comLoja(d), { acao: 'certificado', loja_id: LOJA_ID, pfx_base64: 'AQID', senha: '123456', token_autorizacao: TOKEN })
    expect(r.corpo).toEqual({ erro: 'Esta autorização já foi usada. Peça a senha de novo', codigo: 'token_usado' })
  })

  it('falha técnica ao gravar (não é regra do banco): 500 sem código', async () => {
    const d = duble({ rpc: { fiscal_conferir_segredos: CONFERIDO, fiscal_gravar_segredos: { data: null, error: { code: '08006', message: 'connection failure' } } }, servico: CIFRA_OK })
    const r = await segredos(comLoja(d), { acao: 'csc', loja_id: LOJA_ID, csc_id: '1', csc: CSC })
    expect(r).toEqual({ status: 500, corpo: { erro: 'falha ao gravar o CSC' } })
  })

  it('token inválido (formato) é recusado antes do banco', async () => {
    const d = duble()
    expect((await segredos(comLoja(d), { acao: 'csc', loja_id: LOJA_ID, csc_id: '1', csc: CSC, token_autorizacao: 'x' })).status).toBe(422)
    expect(d.chamadas).toHaveLength(0)
  })

  it('loja que o usuário não enxerga: 404, antes de conferir', async () => {
    const d = duble()
    expect((await segredos(d, { acao: 'csc', loja_id: LOJA_ID, csc_id: '1', csc: CSC })).status).toBe(404)
    expect(d.chamadas).toHaveLength(0)
  })

  it('certificado: senha cifrada, conferido, .pfx no bucket privado, validade gravada com a autorização', async () => {
    const d = duble({
      rpc: { fiscal_conferir_segredos: CONFERIDO },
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
    expect(gravou(d).p_dados).toMatchObject({ certificado_senha: 'v1:senha', certificado_validade: '2027-03-12', certificado_titular: 'EMPRESA FICTICIA LTDA' })
    expect(gravou(d)).toMatchObject({ p_usuario_id: USUARIO, p_acao: 'certificado' })
    expect(JSON.stringify(gravou(d))).not.toContain('123456')
    expect(nomes(d)).toEqual(['fiscal_conferir_segredos', '/v1/segredos/cifrar', '/v1/certificado/validar', 'fiscal-certificados/PNZ/a1-20261130130000.pfx', 'fiscal_gravar_segredos'])
  })

  it('senha do .pfx errada: não guarda o arquivo e não chama a gravação (nenhum token é gasto, com permissão ou com token do supervisor)', async () => {
    const invalido = {
      '/v1/segredos/cifrar': { status: 200, corpo: { cifrado: 'v1:senha' } },
      '/v1/certificado/validar': { status: 200, corpo: { valido: false, motivo: 'certificado inválido ou a senha não confere' } },
    }
    for (const token_autorizacao of [undefined, TOKEN]) {
      const d = duble({ rpc: { fiscal_conferir_segredos: CONFERIDO }, servico: invalido })
      const r = await segredos(comLoja(d), { acao: 'certificado', loja_id: LOJA_ID, pfx_base64: 'AQID', senha: 'errada', token_autorizacao })
      expect(r).toEqual({ status: 422, corpo: { erro: 'certificado inválido ou a senha não confere' } })
      expect(Object.keys(d.gravados)).toHaveLength(0)
      expect(nomes(d)).not.toContain('fiscal_gravar_segredos')
    }
  })

  it('entrada inválida', async () => {
    const r = await segredos(comLoja(duble()), { acao: 'csc', loja_id: LOJA_ID, csc_id: 'abc', csc: 'curto' })
    expect(r.status).toBe(422)
    expect((r.corpo as { erros: string[] }).erros).toHaveLength(2)
  })
})
