import { describe, expect, it } from 'vitest'
import { CHAVE, LOJA_ID, NFCE_ID, SEGREDOS, duble } from '../fiscal-comum/dubles.ts'
import { emitir } from './handler.ts'

const PREPARO = {
  data: { nfce_id: NFCE_ID, loja_id: LOJA_ID, loja_codigo: 'PNZ', serie: 2, numero: 57, payload: { ambiente: 2, loja: 'PNZ' } },
  error: null,
}
const PFX = { 'fiscal-certificados/PNZ/a1.pfx': new Uint8Array([1, 2, 3]) }

describe('fiscal-emitir (FS-01, FS-07)', () => {
  it('sem JWT responde 401 e não toca em nada', async () => {
    const d = duble({ usuario: null })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(401)
    expect(d.chamadas).toHaveLength(0)
  })

  it('recusa entrada inválida', async () => {
    const r = await emitir(duble(), { nfce_id: 'x', contingencia: { motivo: 'curto' } })
    expect(r.status).toBe(422)
    expect((r.corpo as { erros: string[] }).erros).toHaveLength(2)
  })

  it('autorizada: manda certificado e CSC cifrados, guarda XML e DANFE e atualiza a nota', async () => {
    const d = duble({
      rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: {
        '/v1/nfce/emitir': {
          status: 200,
          corpo: {
            situacao: 'autorizada', chave: CHAVE, protocolo: '126260000000001', cstat: '100', motivo: 'Autorizado o uso da NF-e',
            xml_base64: btoa('<nfeProc/>'), danfe_pdf_base64: btoa('%PDF'), tributos_aprox: { total: '6.33' },
            ibscbs: { vCBS: '0.17' }, itens: [{ n_item: 1 }], avisos: [],
          },
        },
      },
    })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(200)
    const s = r.corpo as Record<string, unknown>
    expect(s).toMatchObject({ situacao: 'autorizada', serie: 2, numero: 57, chave: CHAVE, tp_emis: 1 })
    expect(s.xml_path).toBe(`PNZ/2026/11/${CHAVE}-nfce.xml`)
    expect(s.danfe_path).toBe(`PNZ/2026/11/${CHAVE}-danfe.pdf`)

    const enviado = d.chamadas.find((c) => c.tipo === 'servico')!.args as Record<string, any>
    expect(enviado.certificado).toEqual({ origem: 'requisicao', pfx_base64: 'AQID', senha_cifrada: 'v1:cifrada' })
    expect(enviado.csc).toEqual({ id: '000001', cifrado: 'v1:csc' })
    expect(JSON.stringify(enviado)).not.toMatch(/"senha"\s*:/)

    const atualizou = d.chamadas.find((c) => c.nome === 'nfce_atualizar')!.args as Record<string, unknown>
    expect(atualizou).toMatchObject({ p_situacao: 'autorizada', p_chave: CHAVE, p_tributos_aprox: '6.33' })
    expect(d.chamadas.some((c) => c.nome === 'fiscal_registrar_tributos')).toBe(true)
  })

  it('recusa do serviço (cadastro) volta a lista; a nota vira rejeitada (nunca foi à SEFAZ) e a venda segue (P15)', async () => {
    const d = duble({
      rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/emitir': { status: 422, corpo: { erro: 'dados recusados', erros: ['item 1: CSOSN 500 pede CFOP 5405'] } } },
    })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(422)
    expect(r.corpo).toMatchObject({ codigo: 'cadastro', erros: ['item 1: CSOSN 500 pede CFOP 5405'] })
    const atualizou = d.chamadas.filter((c) => c.nome === 'nfce_atualizar')
    expect(atualizou).toHaveLength(1)
    expect(atualizou[0]).toMatchObject({ tipo: 'rpcServico', args: { p_nfce_id: NFCE_ID, p_situacao: 'rejeitada', p_xmotivo: 'item 1: CSOSN 500 pede CFOP 5405' } })
    expect((atualizou[0].args as Record<string, unknown>).p_chave).toBeUndefined()
  })

  it('transmissão desligada no serviço vira código próprio', async () => {
    const d = duble({
      rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/emitir': { status: 422, corpo: { erros: ['transmissão à SEFAZ desligada neste serviço'] } } },
    })
    expect((await emitir(d, { nfce_id: NFCE_ID })).corpo).toMatchObject({ codigo: 'transmissao_desligada' })
    expect(d.chamadas.some((c) => c.nome === 'nfce_atualizar')).toBe(false) // segue pendente: o cron transmite quando ligarem
  })

  it('serviço fora do ar: nota fica pendente com o mesmo número e responde 504', async () => {
    const d = duble({ rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS }, arquivos: PFX })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(504)
    expect(d.chamadas.find((c) => c.nome === 'nfce_atualizar')!.args).toMatchObject({ p_situacao: 'pendente' })
  })

  it('contingência: pede tpEmis 9 ao banco e guarda o XML assinado', async () => {
    const d = duble({
      rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/emitir': { status: 200, corpo: { situacao: 'contingencia', chave: CHAVE, xml_base64: btoa('<NFe/>'), danfe_pdf_base64: btoa('%PDF') } } },
    })
    const r = await emitir(d, { nfce_id: NFCE_ID, contingencia: { motivo: 'Sem resposta da SEFAZ no balcão' } })
    expect(r.status).toBe(200)
    expect(r.corpo).toMatchObject({ situacao: 'contingencia', tp_emis: 9 })
    expect(d.chamadas[0]).toMatchObject({ nome: 'fiscal_preparar_emissao', args: { p_contingencia: { motivo: 'Sem resposta da SEFAZ no balcão' } } })
    expect(d.chamadas.find((c) => c.nome === 'nfce_atualizar')!.args).toMatchObject({ p_situacao: 'contingencia', p_tp_emis: 9 })
  })

  it('sem certificado cadastrado bloqueia antes de chamar o serviço', async () => {
    const d = duble({ rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: { data: { certificado_path: null, certificado_senha: null, csc: null, csc_id: null }, error: null } } })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(422)
    expect(r.corpo).toMatchObject({ codigo: 'sem_certificado' })
    expect(d.chamadas.some((c) => c.tipo === 'servico')).toBe(false)
  })

  it('erro de permissão do banco vira 403', async () => {
    const d = duble({ rpc: { fiscal_preparar_emissao: { data: null, error: { code: '42501', message: 'Sem permissão: nfce.vender' } } } })
    expect((await emitir(d, { nfce_id: NFCE_ID })).status).toBe(403)
  })
})
