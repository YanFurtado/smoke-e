import { describe, expect, it } from 'vitest'
import { CHAVE, LOJA_ID, NFCE_ID, SEGREDOS, duble } from '../fiscal-comum/dubles.ts'
import type { Deps } from '../fiscal-comum/deps.ts'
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
    expect(d.chamadas.some((c) => c.nome === 'nfce_atualizar')).toBe(false) // segue pendente: o operador emite de novo quando ligarem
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

// ---------------------------------------------------------------- reemissão e duplicidade (revisão do N07)
const OUTRA_CHAVE = '26261100000000000000650010000000571999999990'
const comNfce = <D extends Deps>(d: D, nfce: { situacao: string; chave: string | null }): D => ({ ...d, lerComoUsuario: async <T,>() => nfce as T })
const XML_PENDENTE = { [`fiscal/PNZ/pendentes/${CHAVE}-assinado.xml`]: new Uint8Array([60, 78, 70, 101, 62]) }
const emitirChamado = (d: ReturnType<typeof duble>) => d.chamadas.find((c) => c.nome === '/v1/nfce/emitir')

describe('fiscal-emitir · reemissão do mesmo número', () => {
  it('manda o cNF da chave anterior (posições 36 a 43), para a chave não mudar a cada tentativa', async () => {
    const d = duble({
      rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/emitir': { status: 200, corpo: { situacao: 'rejeitada', chave: CHAVE, cstat: '778', motivo: 'NCM inexistente' } } },
    })
    await emitir(comNfce(d, { situacao: 'rejeitada', chave: CHAVE }), { nfce_id: NFCE_ID })
    const nota = (emitirChamado(d)!.args as { nota: Record<string, unknown> }).nota
    expect(nota.cnf).toBe(CHAVE.slice(35, 43))
    expect(nota.cnf).toHaveLength(8)
  })

  it('nota nova (sem chave) não manda cnf: a lib sorteia', async () => {
    const d = duble({
      rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/emitir': { status: 200, corpo: { situacao: 'autorizada', chave: CHAVE } } },
    })
    await emitir(comNfce(d, { situacao: 'pendente', chave: null }), { nfce_id: NFCE_ID })
    expect((emitirChamado(d)!.args as { nota?: Record<string, unknown> }).nota?.cnf).toBeUndefined()
  })

  it('pendente com chave: consulta antes de enviar; autorizada na SEFAZ recupera procNFe e DANFE com o XML guardado e NÃO reenvia', async () => {
    const d = duble({
      rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS },
      arquivos: { ...PFX, ...XML_PENDENTE },
      servico: {
        '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'autorizada', cstat: '100', motivo: 'Autorizado o uso da NF-e', protocolo: '126260000000077', xml_base64: btoa('<nfeProc/>'), danfe_pdf_base64: btoa('%PDF') } },
      },
    })
    const r = await emitir(comNfce(d, { situacao: 'pendente', chave: CHAVE }), { nfce_id: NFCE_ID })
    expect(r.status).toBe(200)
    expect(r.corpo).toMatchObject({ situacao: 'autorizada', chave: CHAVE, protocolo: '126260000000077', xml_path: `PNZ/2026/11/${CHAVE}-nfce.xml`, danfe_path: `PNZ/2026/11/${CHAVE}-danfe.pdf` })
    expect(emitirChamado(d)).toBeUndefined()
    const consulta = d.chamadas.find((c) => c.nome === '/v1/nfce/consultar')!.args as Record<string, unknown>
    expect(consulta.chave).toBe(CHAVE)
    expect(consulta.xml_assinado_base64).toBe(btoa('<NFe>')) // o XML assinado que ficou guardado vai junto, para montar o procNFe
    expect(d.chamadas.find((c) => c.nome === 'nfce_atualizar')!.args).toMatchObject({ p_situacao: 'autorizada', p_chave: CHAVE, p_protocolo: '126260000000077' })
  })

  it('pendente com chave: "não encontrada" na SEFAZ libera o envio, com o mesmo cNF', async () => {
    const d = duble({
      rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: {
        '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'nao_encontrada', cstat: '217', motivo: 'NF-e não consta na base de dados da SEFAZ' } },
        '/v1/nfce/emitir': { status: 200, corpo: { situacao: 'autorizada', chave: CHAVE, protocolo: '1', cstat: '100' } },
      },
    })
    const r = await emitir(comNfce(d, { situacao: 'pendente', chave: CHAVE }), { nfce_id: NFCE_ID })
    expect(r.status).toBe(200)
    expect(d.chamadas.map((c) => c.nome).filter((n) => n.startsWith('/v1/nfce/'))).toEqual(['/v1/nfce/consultar', '/v1/nfce/emitir'])
    expect((emitirChamado(d)!.args as { nota: { cnf: string } }).nota.cnf).toBe(CHAVE.slice(35, 43))
  })

  it('pendente com chave: consulta sem resposta ou com outra situação NÃO reenvia (504, consulte)', async () => {
    for (const corpo of [{ situacao: 'sem_resposta', motivo: 'sem resposta' }, { situacao: 'outra', cstat: '999', motivo: 'Erro' }]) {
      const d = duble({ rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS }, arquivos: PFX, servico: { '/v1/nfce/consultar': { status: 200, corpo } } })
      const r = await emitir(comNfce(d, { situacao: 'pendente', chave: CHAVE }), { nfce_id: NFCE_ID })
      expect(r.status).toBe(504)
      expect((r.corpo as { motivo: string }).motivo).toMatch(/consulte/i)
      expect(emitirChamado(d)).toBeUndefined()
    }
  })

  it('pendente com chave: o serviço fiscal fora do ar na consulta também não reenvia', async () => {
    const d = duble({ rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS }, arquivos: PFX })
    const r = await emitir(comNfce(d, { situacao: 'pendente', chave: CHAVE }), { nfce_id: NFCE_ID })
    expect(r.status).toBe(504)
    expect(emitirChamado(d)).toBeUndefined()
  })

  it('contingência não passa pela consulta (o XML tpEmis 9 é gerado na hora)', async () => {
    const d = duble({
      rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/emitir': { status: 200, corpo: { situacao: 'contingencia', chave: CHAVE, xml_base64: btoa('<NFe/>'), danfe_pdf_base64: btoa('%PDF') } } },
    })
    await emitir(comNfce(d, { situacao: 'pendente', chave: CHAVE }), { nfce_id: NFCE_ID, contingencia: { motivo: 'Sem resposta da SEFAZ no balcão' } })
    expect(d.chamadas.some((c) => c.nome === '/v1/nfce/consultar')).toBe(false)
  })
})

describe('fiscal-emitir · sem resposta, duplicidade e recusa por cadastro', () => {
  it('sem resposta (200 sem_resposta): guarda o XML assinado em <loja>/pendentes/<chave>-assinado.xml e a nota fica pendente', async () => {
    const d = duble({
      rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/emitir': { status: 200, corpo: { situacao: 'sem_resposta', chave: CHAVE, motivo: 'sem resposta da SEFAZ', xml_assinado_base64: btoa('<NFe assinada/>') } } },
    })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(504)
    expect(Object.keys(d.gravados)).toEqual([`fiscal/PNZ/pendentes/${CHAVE}-assinado.xml`])
    expect(d.chamadas.find((c) => c.nome === 'nfce_atualizar')!.args).toMatchObject({ p_situacao: 'pendente', p_chave: CHAVE })
  })

  it('ja_autorizada (204/539 com outro XML): consulta a chave que a SEFAZ conhece, monta o procNFe com o XML guardado e autoriza com ESSA chave', async () => {
    const d = duble({
      rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS },
      arquivos: { ...PFX, ...XML_PENDENTE },
      servico: {
        '/v1/nfce/emitir': { status: 200, corpo: { situacao: 'ja_autorizada', chave: OUTRA_CHAVE, chave_autorizada: CHAVE, cstat: '539', motivo: 'Duplicidade de NF-e, com diferença na Chave de Acesso', protocolo: '126260000000077' } },
        '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'autorizada', cstat: '100', motivo: 'Autorizado o uso da NF-e', protocolo: '126260000000077', xml_base64: btoa('<nfeProc/>'), danfe_pdf_base64: btoa('%PDF') } },
      },
    })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(200)
    expect(r.corpo).toMatchObject({ situacao: 'autorizada', chave: CHAVE, protocolo: '126260000000077' })
    expect((d.chamadas.find((c) => c.nome === '/v1/nfce/consultar')!.args as Record<string, unknown>).chave).toBe(CHAVE)
    const atualizou = d.chamadas.filter((c) => c.nome === 'nfce_atualizar')
    expect(atualizou).toHaveLength(1)
    expect(atualizou[0].args).toMatchObject({ p_situacao: 'autorizada', p_chave: CHAVE })
    expect(JSON.stringify(atualizou[0].args)).not.toContain(OUTRA_CHAVE)
  })

  it('ja_autorizada sem o XML guardado: autoriza assim mesmo (a SEFAZ diz autorizada), sem XML, e avisa', async () => {
    const d = duble({
      rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: {
        '/v1/nfce/emitir': { status: 200, corpo: { situacao: 'ja_autorizada', chave: OUTRA_CHAVE, chave_autorizada: CHAVE, cstat: '204' } },
        '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'autorizada', cstat: '100', motivo: 'Autorizado', protocolo: '7' } },
      },
    })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(200)
    expect(r.corpo).toMatchObject({ situacao: 'autorizada', chave: CHAVE, xml_path: null })
    expect((r.corpo as { avisos: string[] }).avisos.join(' ')).toMatch(/XML assinado desta nota não está guardado/)
  })

  it('ja_autorizada que a consulta não confirma: nota pendente com a chave certa e 504 (nunca rejeitada)', async () => {
    const d = duble({
      rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/emitir': { status: 200, corpo: { situacao: 'ja_autorizada', chave: OUTRA_CHAVE, chave_autorizada: CHAVE, cstat: '539' } } },
    })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(504)
    expect(d.chamadas.find((c) => c.nome === 'nfce_atualizar')!.args).toMatchObject({ p_situacao: 'pendente', p_chave: CHAVE })
  })

  it('539 rejeitada: não troca a chave que já estava na nota pela chave nova', async () => {
    const d = duble({
      rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/emitir': { status: 200, corpo: { situacao: 'rejeitada', chave: OUTRA_CHAVE, cstat: '539', motivo: 'Duplicidade de NF-e, com diferença na Chave de Acesso' } } },
    })
    await emitir(comNfce(d, { situacao: 'rejeitada', chave: CHAVE }), { nfce_id: NFCE_ID })
    expect(d.chamadas.find((c) => c.nome === 'nfce_atualizar')!.args).toMatchObject({ p_situacao: 'rejeitada', p_chave: CHAVE, p_cstat: '539' })
  })

  it('recusa de cadastro de nota COM chave anterior não marca rejeitada (aquela tentativa pode estar autorizada)', async () => {
    const d = duble({
      rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/emitir': { status: 422, corpo: { erros: ['item 1: CSOSN 500 pede CFOP 5405'] } } },
    })
    const r = await emitir(comNfce(d, { situacao: 'rejeitada', chave: CHAVE }), { nfce_id: NFCE_ID })
    expect(r.status).toBe(422)
    expect(d.chamadas.some((c) => c.nome === 'nfce_atualizar')).toBe(false)
  })
})
