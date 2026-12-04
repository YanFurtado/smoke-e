import { describe, expect, it } from 'vitest'
import { CHAVE, LOJA_ID, NFCE_ID, SEGREDOS, duble } from '../fiscal-comum/dubles.ts'
import type { Deps } from '../fiscal-comum/deps.ts'
import type { RespostaServico } from '../fiscal-comum/http.ts'
import { emitir } from './handler.ts'

const PREPARO = {
  data: { nfce_id: NFCE_ID, loja_id: LOJA_ID, loja_codigo: 'PNZ', serie: 2, numero: 57, payload: { ambiente: 2, loja: 'PNZ', emitente: { cnpj: '11222333000181', razao: 'EMPRESA FICTICIA LTDA', uf: 'PE' }, nota: { serie: 2, numero: 57 } } },
  error: null,
}
const PFX = { 'fiscal-certificados/PNZ/a1.pfx': new Uint8Array([1, 2, 3]) }
const OUTRA_CHAVE = '26261100000000000000650010000000571999999990'
const CARIMBO = '20261130130000000' // deps.agora() fixo do dublê
const PATH_XML = `fiscal/PNZ/pendentes/${CHAVE}-${CARIMBO}-assinado.xml`

const MONTADA: RespostaServico = {
  status: 200,
  corpo: { situacao: 'assinada', chave: CHAVE, xml_base64: btoa('<NFe assinada/>'), itens: [{ n_item: 1 }], ibscbs: { vCBS: '0.17' }, tributos_aprox: { total: '6.33' }, avisos: [] },
}
const AUTORIZADA: RespostaServico = {
  status: 200,
  corpo: { situacao: 'autorizada', chave: CHAVE, protocolo: '126260000000001', cstat: '100', motivo: 'Autorizado o uso da NF-e', dh_emi: '2026-11-30T10:00:00-03:00', data_autorizacao: '2026-11-30T10:00:03-03:00', xml_base64: btoa('<nfeProc/>'), danfe_pdf_base64: btoa('%PDF') },
}
/** Rotas do serviço numa emissão normal (duas etapas). */
const duasEtapas = (transmitir: RespostaServico, montar: RespostaServico = MONTADA) => ({ '/v1/nfce/montar': montar, '/v1/nfce/transmitir': transmitir })
const comNfce = <D extends Deps>(d: D, nfce: { situacao: string; chave: string | null; cstat?: string | null; xmotivo?: string | null }): D => ({ ...d, lerComoUsuario: async <T,>() => nfce as T })
const nomes = (d: ReturnType<typeof duble>) => d.chamadas.map((c) => c.nome)
const rota = (d: ReturnType<typeof duble>, r: string) => d.chamadas.find((c) => c.nome === r)
const atualizacoes = (d: ReturnType<typeof duble>) => d.chamadas.filter((c) => c.nome === 'nfce_atualizar').map((c) => c.args as Record<string, unknown>)
const base = { rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: SEGREDOS }, arquivos: PFX }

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

  it('nota que o usuário não enxerga: 404, antes de preparar', async () => {
    const d = duble({ ...base, nfce: null })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(404)
    expect(nomes(d)).toEqual([])
  })

  it('erro de leitura da nota anterior aborta: não prepara, não marca transmitindo, não chama o serviço', async () => {
    const d = duble(base)
    const falha: Deps = { ...d, lerComoUsuario: async () => { throw new Error('falha ao ler nfce') } }
    await expect(emitir(falha, { nfce_id: NFCE_ID })).rejects.toThrow('falha ao ler nfce')
    expect(d.chamadas).toHaveLength(0)
  })

  it('a SEFAZ autorizou e o banco não registrou: 504 sem_resposta com a chave, nunca "autorizada"', async () => {
    const d = duble({ ...base, rpc: { ...base.rpc, nfce_atualizar: { data: null, error: { message: 'fora do ar' } } }, servico: duasEtapas(AUTORIZADA) })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r).toMatchObject({ status: 504, corpo: { situacao: 'sem_resposta', chave: CHAVE, protocolo: null } })
  })

  it('a consulta achou a nota autorizada e o banco não registrou: 504, não transmite de novo', async () => {
    const consultada: RespostaServico = { status: 200, corpo: { situacao: 'autorizada', cstat: '100', motivo: 'Autorizado', protocolo: '1', xml_base64: btoa('<nfeProc/>') } }
    const d = duble({ ...base, nfce: { situacao: 'pendente', chave: CHAVE }, rpc: { ...base.rpc, nfce_atualizar: { data: null, error: { message: 'fora do ar' } } }, servico: { ...duasEtapas(AUTORIZADA), '/v1/nfce/consultar': consultada } })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(504)
    expect(rota(d, '/v1/nfce/transmitir')).toBeUndefined()
  })

  it('autorizada: monta e assina, GUARDA o XML assinado, só então transmite; XML, DANFE, horas do XML e tributos vão para a nota', async () => {
    const d = duble({ ...base, servico: duasEtapas(AUTORIZADA) })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(200)
    const s = r.corpo as Record<string, unknown>
    expect(s).toMatchObject({ situacao: 'autorizada', serie: 2, numero: 57, chave: CHAVE, tp_emis: 1 })
    expect(s.xml_path).toBe(`PNZ/2026/11/${CHAVE}-nfce.xml`)
    expect(s.danfe_path).toBe(`PNZ/2026/11/${CHAVE}-danfe.pdf`)

    // ordem: montar, guardar o XML assinado desta tentativa, transmitir
    expect(nomes(d).filter((n) => n.startsWith('/v1/nfce/') || n === PATH_XML.replace('fiscal/', 'fiscal/'))).toEqual(['/v1/nfce/montar', PATH_XML, '/v1/nfce/transmitir'])
    expect(nomes(d)).not.toContain('/v1/nfce/emitir')

    const montar = rota(d, '/v1/nfce/montar')!.args as Record<string, any>
    expect(montar.para_transmitir).toBe(true)
    expect(montar.certificado).toEqual({ origem: 'requisicao', pfx_base64: 'AQID', senha_cifrada: 'v1:cifrada' })
    expect(montar.csc).toEqual({ id: '000001', cifrado: 'v1:csc' })
    expect(JSON.stringify(montar)).not.toMatch(/"senha"\s*:/)
    const tx = rota(d, '/v1/nfce/transmitir')!.args as Record<string, any>
    expect(tx).toMatchObject({ loja: 'PNZ', ambiente: 2, emitente: { cnpj: '11222333000181', uf: 'PE' }, xml_assinado_base64: btoa('<NFe assinada/>') })

    const [atualizou] = atualizacoes(d)
    expect(atualizou).toMatchObject({
      p_situacao: 'autorizada', p_chave: CHAVE, p_tributos_aprox: '6.33', p_protocolo: '126260000000001',
      p_dh_emi: '2026-11-30T10:00:00-03:00', p_dh_recbto: '2026-11-30T10:00:03-03:00',
    })
    expect(d.chamadas.find((c) => c.nome === 'fiscal_registrar_tributos')!.args).toMatchObject({ p_itens: [{ n_item: 1 }] })
  })

  it('o XML guardado antes de transmitir é um arquivo por tentativa (o nome leva a chave e o carimbo)', async () => {
    const d = duble({ ...base, servico: duasEtapas(AUTORIZADA) })
    await emitir(d, { nfce_id: NFCE_ID })
    expect(Object.keys(d.gravados).filter((k) => k.includes('/pendentes/'))).toEqual([PATH_XML])
  })

  it('Storage falha ao guardar o XML assinado: NADA é transmitido e a nota volta ao que era', async () => {
    const d = duble({ ...base, servico: duasEtapas(AUTORIZADA) })
    const semStorage: Deps = { ...d, gravar: async () => false }
    const r = await emitir(semStorage, { nfce_id: NFCE_ID })
    expect(r.status).toBe(502)
    expect(nomes(d)).not.toContain('/v1/nfce/transmitir')
    expect(atualizacoes(d)).toEqual([expect.objectContaining({ p_situacao: 'pendente' })])
  })

  it('contingência: uma chamada só a /v1/nfce/emitir (não transmite), sem consulta nem montar', async () => {
    const d = duble({
      ...base,
      servico: { '/v1/nfce/emitir': { status: 200, corpo: { situacao: 'contingencia', chave: CHAVE, dh_emi: '2026-11-30T10:00:00-03:00', xml_base64: btoa('<NFe/>'), danfe_pdf_base64: btoa('%PDF') } } },
    })
    const r = await emitir(comNfce(d, { situacao: 'pendente', chave: CHAVE }), { nfce_id: NFCE_ID, contingencia: { motivo: 'Sem resposta da SEFAZ no balcão' } })
    expect(r.status).toBe(200)
    expect(r.corpo).toMatchObject({ situacao: 'contingencia', tp_emis: 9 })
    expect(d.chamadas[0]).toMatchObject({ nome: 'fiscal_preparar_emissao', args: { p_contingencia: { motivo: 'Sem resposta da SEFAZ no balcão' } } })
    expect(atualizacoes(d)[0]).toMatchObject({ p_situacao: 'contingencia', p_tp_emis: 9, p_dh_emi: '2026-11-30T10:00:00-03:00' })
    expect(nomes(d).some((n) => n === '/v1/nfce/consultar' || n === '/v1/nfce/montar' || n === '/v1/nfce/transmitir')).toBe(false)
  })
})

describe('fiscal-emitir · recusas antes da SEFAZ e o trinco transmitindo_desde', () => {
  it('recusa de cadastro (nota sem chave): 422, a nota vira rejeitada (nunca foi à SEFAZ) e o trinco sai', async () => {
    const d = duble({ ...base, servico: { '/v1/nfce/montar': { status: 422, corpo: { erro: 'dados recusados', erros: ['item 1: CSOSN 500 pede CFOP 5405'] } } } })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(422)
    expect(r.corpo).toMatchObject({ codigo: 'cadastro', erros: ['item 1: CSOSN 500 pede CFOP 5405'] })
    expect(atualizacoes(d)).toEqual([{ p_nfce_id: NFCE_ID, p_situacao: 'rejeitada', p_xmotivo: 'item 1: CSOSN 500 pede CFOP 5405' }])
  })

  it('recusa de cadastro de nota COM chave anterior não marca rejeitada (aquela tentativa pode estar autorizada); só solta o trinco', async () => {
    const d = duble({ ...base, servico: { '/v1/nfce/montar': { status: 422, corpo: { erros: ['item 1: CSOSN 500 pede CFOP 5405'] } } } })
    const r = await emitir(comNfce(d, { situacao: 'rejeitada', chave: CHAVE, cstat: '778', xmotivo: 'NCM inexistente' }), { nfce_id: NFCE_ID })
    expect(r.status).toBe(422)
    // volta ao estado de antes, com o motivo de antes: sem rebaixar nem apagar a rejeição anterior
    expect(atualizacoes(d)).toEqual([{ p_nfce_id: NFCE_ID, p_situacao: 'rejeitada', p_chave: CHAVE, p_cstat: '778', p_xmotivo: 'NCM inexistente' }])
  })

  it('transmissão desligada no serviço: código próprio e o trinco sai (a nota segue como estava)', async () => {
    const d = duble({ ...base, servico: { '/v1/nfce/montar': { status: 422, corpo: { erros: ['transmissão à SEFAZ desligada neste serviço'] } } } })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.corpo).toMatchObject({ codigo: 'transmissao_desligada' })
    expect(atualizacoes(d)).toEqual([expect.objectContaining({ p_situacao: 'pendente' })])
  })

  it('sem certificado cadastrado: bloqueia antes de chamar o serviço e solta o trinco', async () => {
    const d = duble({ rpc: { fiscal_preparar_emissao: PREPARO, fiscal_segredos_loja: { data: { certificado_path: null, certificado_senha: null, csc: null, csc_id: null }, error: null } } })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(422)
    expect(r.corpo).toMatchObject({ codigo: 'sem_certificado' })
    expect(d.chamadas.some((c) => c.tipo === 'servico')).toBe(false)
    expect(atualizacoes(d)).toEqual([expect.objectContaining({ p_situacao: 'pendente' })])
  })

  it('falha 5xx do serviço na montagem: 502 e o trinco sai', async () => {
    const d = duble({ ...base, servico: { '/v1/nfce/montar': { status: 500, corpo: { erro: 'falha interna' } } } })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(502)
    expect(atualizacoes(d)).toHaveLength(1)
  })

  it('exceção no meio (serviço lança): solta o trinco e deixa a exceção subir', async () => {
    const d = duble(base)
    const quebra: Deps = { ...d, servico: async () => { throw new Error('boom') } }
    await expect(emitir(quebra, { nfce_id: NFCE_ID })).rejects.toThrow('boom')
    expect(atualizacoes(d)).toEqual([expect.objectContaining({ p_situacao: 'pendente' })])
  })

  it('nfce_transmitindo (outra emissão em andamento) volta com o código estável e não toca em mais nada', async () => {
    const d = duble({ rpc: { fiscal_preparar_emissao: { data: null, error: { code: 'P0001', hint: 'nfce_transmitindo', message: 'Esta NFC-e já está sendo transmitida. Aguarde a resposta ou consulte a nota na SEFAZ' } } } })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.corpo).toEqual({ erro: 'Esta NFC-e já está sendo transmitida. Aguarde a resposta ou consulte a nota na SEFAZ', codigo: 'nfce_transmitindo' })
    expect(d.chamadas.some((c) => c.tipo === 'servico' || c.nome === 'nfce_atualizar')).toBe(false) // não é dono do trinco: não solta o dele
  })

  it('erro de permissão do banco vira 403', async () => {
    const d = duble({ rpc: { fiscal_preparar_emissao: { data: null, error: { code: '42501', message: 'Sem permissão: nfce.vender' } } } })
    expect((await emitir(d, { nfce_id: NFCE_ID })).status).toBe(403)
  })
})

describe('fiscal-emitir · sem resposta e reemissão do mesmo número', () => {
  it('serviço fora do ar na montagem: nota pendente com o mesmo número e 504', async () => {
    const d = duble(base)
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(504)
    expect(atualizacoes(d)[0]).toMatchObject({ p_situacao: 'pendente' })
  })

  it('tempo esgotado na TRANSMISSÃO: a chave e o XML já existem, a nota fica pendente COM a chave (recuperável)', async () => {
    const d = duble({ ...base, servico: { '/v1/nfce/montar': MONTADA } }) // sem rota de transmitir: o dublê responde status 0
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(504)
    expect(r.corpo).toMatchObject({ chave: CHAVE })
    expect(atualizacoes(d)).toEqual([expect.objectContaining({ p_situacao: 'pendente', p_chave: CHAVE })])
    expect(Object.keys(d.gravados)).toEqual([PATH_XML])
  })

  it('SEFAZ sem resposta (200 sem_resposta): 504, pendente com a chave e o cStat; o XML já estava guardado', async () => {
    const d = duble({ ...base, servico: duasEtapas({ status: 200, corpo: { situacao: 'sem_resposta', cstat: '105', motivo: 'Lote em processamento' } }) })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(504)
    expect(atualizacoes(d)[0]).toMatchObject({ p_situacao: 'pendente', p_chave: CHAVE, p_cstat: '105' })
    expect(Object.keys(d.gravados)).toEqual([PATH_XML])
  })

  it('reemissão: manda o cNF da chave anterior (posições 36 a 43), para a chave não mudar a cada tentativa', async () => {
    const d = duble({ ...base, servico: duasEtapas({ status: 200, corpo: { situacao: 'rejeitada', cstat: '778', motivo: 'NCM inexistente' } }) })
    await emitir(comNfce(d, { situacao: 'rejeitada', chave: CHAVE }), { nfce_id: NFCE_ID })
    const nota = (rota(d, '/v1/nfce/montar')!.args as { nota: Record<string, unknown> }).nota
    expect(nota.cnf).toBe(CHAVE.slice(35, 43))
    expect(nota.cnf).toHaveLength(8)
  })

  it('nota nova (sem chave) não manda cnf: a lib sorteia', async () => {
    const d = duble({ ...base, servico: duasEtapas(AUTORIZADA) })
    await emitir(d, { nfce_id: NFCE_ID })
    expect((rota(d, '/v1/nfce/montar')!.args as { nota?: Record<string, unknown> }).nota?.cnf).toBeUndefined()
  })

  it('usa a situação e a chave devolvidas pelo banco sob a trava, quando ele devolver (e não a leitura de antes)', async () => {
    const preparo = { data: { ...PREPARO.data, nfce_situacao: 'rejeitada', nfce_chave: CHAVE }, error: null }
    const d = duble({ rpc: { fiscal_preparar_emissao: preparo, fiscal_segredos_loja: SEGREDOS }, arquivos: PFX, servico: duasEtapas(AUTORIZADA) })
    await emitir(d, { nfce_id: NFCE_ID }) // a leitura de antes diz "pendente, sem chave"
    expect((rota(d, '/v1/nfce/montar')!.args as { nota: { cnf: string } }).nota.cnf).toBe(CHAVE.slice(35, 43))
    expect(nomes(d)).not.toContain('/v1/nfce/consultar') // rejeitada, não pendente: sem consulta
  })

  it('pendente com chave: consulta antes de enviar, mandando TODOS os XMLs assinados guardados; autorizada recupera e NÃO reenvia', async () => {
    const velho = `fiscal/PNZ/pendentes/${CHAVE}-20261130120000000-assinado.xml`
    const novo = `fiscal/PNZ/pendentes/${CHAVE}-20261130125500000-assinado.xml`
    const d = duble({
      ...base,
      arquivos: { ...PFX, [velho]: new Uint8Array([60, 65, 62]), [novo]: new Uint8Array([60, 66, 62]), [`fiscal/PNZ/pendentes/${OUTRA_CHAVE}-20261130120000000-assinado.xml`]: new Uint8Array([60, 90, 62]) },
      servico: {
        '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'autorizada', cstat: '100', motivo: 'Autorizado o uso da NF-e', protocolo: '126260000000077', dh_emi: '2026-11-30T09:00:00-03:00', data_autorizacao: '2026-11-30T09:00:04-03:00', xml_base64: btoa('<nfeProc/>'), danfe_pdf_base64: btoa('%PDF') } },
      },
    })
    const r = await emitir(comNfce(d, { situacao: 'pendente', chave: CHAVE }), { nfce_id: NFCE_ID })
    expect(r.status).toBe(200)
    expect(r.corpo).toMatchObject({ situacao: 'autorizada', chave: CHAVE, protocolo: '126260000000077', xml_path: `PNZ/2026/11/${CHAVE}-nfce.xml`, danfe_path: `PNZ/2026/11/${CHAVE}-danfe.pdf` })
    expect(nomes(d)).not.toContain('/v1/nfce/montar')
    const consulta = rota(d, '/v1/nfce/consultar')!.args as { chave: string; xmls_assinados_base64: string[] }
    expect(consulta.chave).toBe(CHAVE)
    expect(consulta.xmls_assinados_base64).toEqual([btoa('<B>'), btoa('<A>')]) // os dois da chave, o mais novo primeiro; o da outra chave não
    expect(atualizacoes(d)[0]).toMatchObject({ p_situacao: 'autorizada', p_chave: CHAVE, p_dh_emi: '2026-11-30T09:00:00-03:00', p_dh_recbto: '2026-11-30T09:00:04-03:00' })
  })

  it('pendente com chave: "não encontrada" na SEFAZ libera o envio, com o mesmo cNF', async () => {
    const d = duble({
      ...base,
      servico: { '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'nao_encontrada', cstat: '217', motivo: 'NF-e não consta na base de dados da SEFAZ' } }, ...duasEtapas(AUTORIZADA) },
    })
    const r = await emitir(comNfce(d, { situacao: 'pendente', chave: CHAVE }), { nfce_id: NFCE_ID })
    expect(r.status).toBe(200)
    expect(nomes(d).filter((n) => n.startsWith('/v1/nfce/'))).toEqual(['/v1/nfce/consultar', '/v1/nfce/montar', '/v1/nfce/transmitir'])
    expect((rota(d, '/v1/nfce/montar')!.args as { nota: { cnf: string } }).nota.cnf).toBe(CHAVE.slice(35, 43))
  })

  it('pendente com chave: consulta sem resposta ou com outra situação NÃO reenvia (504, consulte) e solta o trinco', async () => {
    for (const corpo of [{ situacao: 'sem_resposta', motivo: 'sem resposta' }, { situacao: 'outra', cstat: '999', motivo: 'Erro' }]) {
      const d = duble({ ...base, servico: { '/v1/nfce/consultar': { status: 200, corpo } } })
      const r = await emitir(comNfce(d, { situacao: 'pendente', chave: CHAVE }), { nfce_id: NFCE_ID })
      expect(r.status).toBe(504)
      expect((r.corpo as { motivo: string }).motivo).toMatch(/consulte/i)
      expect(nomes(d)).not.toContain('/v1/nfce/montar')
      expect(atualizacoes(d)).toEqual([expect.objectContaining({ p_situacao: 'pendente', p_chave: CHAVE })])
    }
  })

  it('pendente com chave que a SEFAZ diz cancelada (cancelada fora do sistema): não reenvia; a nota passa a cancelada e a consulta avisa que a venda não foi estornada', async () => {
    const d = duble({ ...base, servico: { '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'cancelada', cstat: '101', motivo: 'Cancelamento de NF-e homologado' } } } })
    const r = await emitir(comNfce(d, { situacao: 'pendente', chave: CHAVE }), { nfce_id: NFCE_ID })
    expect(r.status).toBe(504)
    expect(nomes(d)).not.toContain('/v1/nfce/montar')
    expect(atualizacoes(d)[0]).toMatchObject({ p_situacao: 'cancelada', p_chave: CHAVE })
  })

  it('pendente com chave: o serviço fora do ar na consulta também não reenvia e solta o trinco', async () => {
    const d = duble(base)
    const r = await emitir(comNfce(d, { situacao: 'pendente', chave: CHAVE }), { nfce_id: NFCE_ID })
    expect(r.status).toBe(504)
    expect(nomes(d)).not.toContain('/v1/nfce/montar')
    expect(atualizacoes(d)).toHaveLength(1)
  })
})

describe('fiscal-emitir · duplicidade (204/539)', () => {
  const jaAutorizada = (extra: Record<string, unknown> = {}): RespostaServico => ({
    status: 200, corpo: { situacao: 'ja_autorizada', chave: OUTRA_CHAVE, chave_autorizada: CHAVE, cstat: '539', motivo: 'Duplicidade de NF-e, com diferença na Chave de Acesso', protocolo: '126260000000077', ...extra },
  })
  const consultaAutorizada: RespostaServico = { status: 200, corpo: { situacao: 'autorizada', cstat: '100', motivo: 'Autorizado o uso da NF-e', protocolo: '126260000000077', xml_base64: btoa('<nfeProc/>'), danfe_pdf_base64: btoa('%PDF') } }

  it('ja_autorizada: consulta a chave que a SEFAZ conhece, monta o procNFe com os XMLs guardados e autoriza com ESSA chave', async () => {
    const d = duble({
      ...base,
      arquivos: { ...PFX, [`fiscal/PNZ/pendentes/${CHAVE}-20261130120000000-assinado.xml`]: new Uint8Array([60, 65, 62]) },
      servico: { ...duasEtapas(jaAutorizada()), '/v1/nfce/consultar': consultaAutorizada },
    })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(200)
    expect(r.corpo).toMatchObject({ situacao: 'autorizada', chave: CHAVE, protocolo: '126260000000077' })
    expect((rota(d, '/v1/nfce/consultar')!.args as Record<string, unknown>).chave).toBe(CHAVE)
    expect(atualizacoes(d)).toHaveLength(1)
    expect(atualizacoes(d)[0]).toMatchObject({ p_situacao: 'autorizada', p_chave: CHAVE })
    expect(JSON.stringify(atualizacoes(d)[0])).not.toContain(OUTRA_CHAVE)
  })

  it('ja_autorizada sem nenhum XML guardado: autoriza assim mesmo (a SEFAZ diz autorizada), sem XML, e avisa', async () => {
    const d = duble({ ...base, servico: { ...duasEtapas(jaAutorizada({ cstat: '204' })), '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'autorizada', cstat: '100', motivo: 'Autorizado', protocolo: '7' } } } })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(200)
    expect(r.corpo).toMatchObject({ situacao: 'autorizada', chave: CHAVE })
    // o XML desta tentativa (o único guardado) foi enviado e não casou: sem procNFe, com aviso
    expect((r.corpo as { avisos: string[] }).avisos.join(' ')).toMatch(/XML/)
  })

  it('ja_autorizada que a consulta não confirma: nota pendente com a chave certa e 504 (nunca rejeitada)', async () => {
    const d = duble({ ...base, servico: duasEtapas(jaAutorizada()) })
    const r = await emitir(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(504)
    expect(atualizacoes(d)[0]).toMatchObject({ p_situacao: 'pendente', p_chave: CHAVE, p_cstat: '539' })
  })

  it('duplicidade que o serviço devolve como sem_resposta (consulta não autorizada): pendente, com o cStat, nunca rejeitada', async () => {
    const d = duble({ ...base, servico: duasEtapas({ status: 200, corpo: { situacao: 'sem_resposta', cstat: '539', motivo: 'Duplicidade', duplicidade: { chave: CHAVE, situacao: 'nao_encontrada', cstat: '217' } } }) })
    const r = await emitir(comNfce(d, { situacao: 'rejeitada', chave: CHAVE }), { nfce_id: NFCE_ID })
    expect(r.status).toBe(504)
    expect(atualizacoes(d)[0]).toMatchObject({ p_situacao: 'pendente', p_cstat: '539', p_chave: CHAVE })
  })

  it('539 rejeitada: não troca a chave que já estava na nota pela chave nova', async () => {
    const d = duble({ ...base, servico: duasEtapas({ status: 200, corpo: { situacao: 'rejeitada', chave: OUTRA_CHAVE, cstat: '539', motivo: 'Duplicidade de NF-e, com diferença na Chave de Acesso' } }, { status: 200, corpo: { ...MONTADA.corpo, chave: OUTRA_CHAVE } }) })
    await emitir(comNfce(d, { situacao: 'rejeitada', chave: CHAVE }), { nfce_id: NFCE_ID })
    expect(atualizacoes(d)[0]).toMatchObject({ p_situacao: 'rejeitada', p_chave: CHAVE, p_cstat: '539' })
  })
})
