import { describe, expect, it } from 'vitest'
import { CHAVE, LOJA_ID, NFCE_ID, SEGREDOS, duble } from '../fiscal-comum/dubles.ts'
import type { RespostaServico } from '../fiscal-comum/http.ts'
import { transmitirContingencia } from './handler.ts'

const PREPARO_EVENTO = {
  data: { evento_id: null, nfce_id: NFCE_ID, loja_id: LOJA_ID, loja_codigo: 'PNZ', ambiente: 2, emitente: { cnpj: '11222333000181', razao: 'EMPRESA FICTICIA LTDA', uf: 'PE' }, chave: CHAVE, protocolo: null },
  error: null,
}
const PATH_XML = 'PNZ/2026/11/chave-nfce.xml'
const ARQUIVOS = { 'fiscal-certificados/PNZ/a1.pfx': new Uint8Array([1, 2, 3]), [`fiscal/${PATH_XML}`]: new Uint8Array([60, 78, 70, 101, 62]) } // "<NFe>"
const XML_B64 = btoa('<NFe>')
const base = {
  rpc: { fiscal_preparar_evento: PREPARO_EVENTO, fiscal_segredos_loja: SEGREDOS },
  arquivos: ARQUIVOS,
  nfce: { situacao: 'contingencia', chave: CHAVE, xml_path: PATH_XML },
}
const NAO_ENCONTRADA: RespostaServico = { status: 200, corpo: { situacao: 'nao_encontrada', cstat: '217', motivo: 'Rejeição: NF-e não consta na base de dados da SEFAZ' } }
const AUTORIZADA: RespostaServico = {
  status: 200,
  corpo: { situacao: 'autorizada', chave: CHAVE, protocolo: '126260000000009', cstat: '100', motivo: 'Autorizado o uso da NF-e', dh_emi: '2026-11-30T10:00:00-03:00', data_autorizacao: '2026-12-01T08:00:03-03:00', xml_base64: btoa('<nfeProc/>'), danfe_pdf_base64: btoa('%PDF') },
}
const nomes = (d: ReturnType<typeof duble>) => d.chamadas.map((c) => c.nome)
const rota = (d: ReturnType<typeof duble>, r: string) => d.chamadas.find((c) => c.nome === r)
const atualizacoes = (d: ReturnType<typeof duble>) => d.chamadas.filter((c) => c.nome === 'nfce_atualizar').map((c) => c.args as Record<string, unknown>)

describe('fiscal-transmitir (FS-06, N05): Transmitir agora a nota em contingência', () => {
  it('sem JWT: 401, e nada é tocado', async () => {
    const d = duble({ usuario: null })
    expect((await transmitirContingencia(d, { nfce_id: NFCE_ID })).status).toBe(401)
    expect(d.chamadas).toHaveLength(0)
  })

  it('entrada inválida: 422; nota que o usuário não enxerga: 404', async () => {
    expect((await transmitirContingencia(duble(), { nfce_id: 'x' })).status).toBe(422)
    expect((await transmitirContingencia(duble({ ...base, nfce: null }), { nfce_id: NFCE_ID })).status).toBe(404)
  })

  it('só transmite nota em contingência: pendente, rejeitada e cancelada voltam 422 sem chamar o serviço', async () => {
    for (const situacao of ['pendente', 'rejeitada', 'cancelada', 'denegada']) {
      const d = duble({ ...base, nfce: { situacao, chave: CHAVE, xml_path: PATH_XML } })
      const r = await transmitirContingencia(d, { nfce_id: NFCE_ID })
      expect(r.status, situacao).toBe(422)
      expect(r.corpo).toMatchObject({ codigo: 'nfce_situacao' })
      expect(nomes(d).some((n) => n.startsWith('/v1/'))).toBe(false)
    }
  })

  it('nota já autorizada: 200 sem chamar a SEFAZ (a fila só reconhece que saiu)', async () => {
    const d = duble({ ...base, nfce: { situacao: 'autorizada', chave: CHAVE, xml_path: PATH_XML } })
    const r = await transmitirContingencia(d, { nfce_id: NFCE_ID })
    expect(r).toMatchObject({ status: 200, corpo: { situacao: 'autorizada' } })
    expect(d.chamadas).toHaveLength(0)
  })

  it('sem o XML assinado (xml_path vazio ou arquivo sumido): 422 sem_xml, não transmite', async () => {
    const semPath = duble({ ...base, nfce: { situacao: 'contingencia', chave: CHAVE, xml_path: null } })
    expect((await transmitirContingencia(semPath, { nfce_id: NFCE_ID })).corpo).toMatchObject({ codigo: 'sem_xml' })
    const semArquivo = duble({ ...base, arquivos: { 'fiscal-certificados/PNZ/a1.pfx': new Uint8Array([1]) } })
    const r = await transmitirContingencia(semArquivo, { nfce_id: NFCE_ID })
    expect(r).toMatchObject({ status: 422, corpo: { codigo: 'sem_xml' } })
    expect(nomes(semArquivo).some((n) => n.startsWith('/v1/'))).toBe(false)
  })

  it('sem certificado: 422 e não transmite', async () => {
    const d = duble({ ...base, rpc: { ...base.rpc, fiscal_segredos_loja: { data: { certificado_path: null, certificado_senha: null, csc: null, csc_id: null }, error: null } } })
    const r = await transmitirContingencia(d, { nfce_id: NFCE_ID })
    expect(r).toMatchObject({ status: 422, corpo: { codigo: 'sem_certificado' } })
    expect(nomes(d).some((n) => n.startsWith('/v1/'))).toBe(false)
  })

  it('consulta ANTES de transmitir (P15) mandando o XML da contingência; a SEFAZ não conhece a nota: transmite o XML guardado e autoriza', async () => {
    const d = duble({ ...base, servico: { '/v1/nfce/consultar': NAO_ENCONTRADA, '/v1/nfce/transmitir': AUTORIZADA } })
    const r = await transmitirContingencia(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(200)
    expect(r.corpo).toMatchObject({ situacao: 'autorizada', cstat: '100', protocolo: '126260000000009' })
    const rotas = nomes(d).filter((n) => n.startsWith('/v1/'))
    expect(rotas).toEqual(['/v1/nfce/consultar', '/v1/nfce/transmitir'])
    expect((rota(d, '/v1/nfce/consultar')!.args as { xmls_assinados_base64: string[] }).xmls_assinados_base64).toEqual([XML_B64])
    const t = rota(d, '/v1/nfce/transmitir')!.args as Record<string, unknown>
    expect(t).toMatchObject({ loja: 'PNZ', ambiente: 2, xml_assinado_base64: XML_B64 })
    expect(t.certificado).toBeDefined()
    expect(atualizacoes(d)).toEqual([
      expect.objectContaining({ p_situacao: 'autorizada', p_chave: CHAVE, p_protocolo: '126260000000009', p_dh_emi: '2026-11-30T10:00:00-03:00', p_dh_recbto: '2026-12-01T08:00:03-03:00' }),
    ])
    expect(Object.keys(d.gravados).some((k) => k.endsWith('.xml'))).toBe(true)
    expect(Object.keys(d.gravados).some((k) => k.endsWith('.pdf'))).toBe(true)
  })

  it('autorizada, mas o armazenamento não guardou o XML: avisa, e o xml_path da nota não é trocado', async () => {
    const d = duble({ ...base, gravarFalha: true, servico: { '/v1/nfce/consultar': NAO_ENCONTRADA, '/v1/nfce/transmitir': AUTORIZADA } })
    const r = await transmitirContingencia(d, { nfce_id: NFCE_ID })
    expect(r).toMatchObject({ status: 200, corpo: { situacao: 'autorizada', xml_path: null, avisos: [expect.stringContaining('não foi guardado')] } })
    expect(atualizacoes(d)[0]).not.toHaveProperty('p_xml_path')
  })

  it('a SEFAZ autorizou e o banco não registrou: 504, nunca "autorizada" (a próxima tentativa acha na consulta)', async () => {
    const d = duble({ ...base, rpc: { ...base.rpc, nfce_atualizar: { data: null, error: { message: 'fora do ar' } } }, servico: { '/v1/nfce/consultar': NAO_ENCONTRADA, '/v1/nfce/transmitir': AUTORIZADA } })
    const r = await transmitirContingencia(d, { nfce_id: NFCE_ID })
    expect(r).toMatchObject({ status: 504, corpo: { codigo: 'sem_resposta' } })
  })

  it('a SEFAZ já autorizou antes (resposta perdida): a consulta recupera e NÃO transmite de novo (evita o 539)', async () => {
    const d = duble({ ...base, servico: { '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'autorizada', cstat: '100', motivo: 'Autorizado o uso da NF-e', protocolo: '1262', dh_emi: '2026-11-30T10:00:00-03:00', data_autorizacao: '2026-11-30T10:00:09-03:00', xml_base64: btoa('<nfeProc/>'), danfe_pdf_base64: btoa('%PDF') } } } })
    const r = await transmitirContingencia(d, { nfce_id: NFCE_ID })
    expect(r).toMatchObject({ status: 200, corpo: { situacao: 'autorizada', protocolo: '1262' } })
    expect(nomes(d)).not.toContain('/v1/nfce/transmitir')
    expect(atualizacoes(d)).toEqual([expect.objectContaining({ p_situacao: 'autorizada' })])
  })

  it('consulta sem resposta: 504 e nada é transmitido nem alterado (a nota fica na fila)', async () => {
    const d = duble({ ...base, servico: { '/v1/nfce/consultar': { status: 0, corpo: { erro: 'tempo esgotado' } } } })
    const r = await transmitirContingencia(d, { nfce_id: NFCE_ID })
    expect(r).toMatchObject({ status: 504, corpo: { codigo: 'sem_resposta' } })
    expect(nomes(d)).not.toContain('/v1/nfce/transmitir')
    expect(atualizacoes(d)).toEqual([])
  })

  it('consulta com resposta estranha (outra): 504, não transmite no escuro', async () => {
    const d = duble({ ...base, servico: { '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'outra', cstat: '999', motivo: 'Erro não catalogado' } } } })
    const r = await transmitirContingencia(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(504)
    expect(nomes(d)).not.toContain('/v1/nfce/transmitir')
  })

  it('transmissão sem resposta: 504, a nota continua em contingência (nenhuma atualização)', async () => {
    const d = duble({ ...base, servico: { '/v1/nfce/consultar': NAO_ENCONTRADA, '/v1/nfce/transmitir': { status: 0, corpo: { erro: 'sem resposta' } } } })
    const r = await transmitirContingencia(d, { nfce_id: NFCE_ID })
    expect(r).toMatchObject({ status: 504, corpo: { codigo: 'sem_resposta' } })
    expect(atualizacoes(d)).toEqual([])
  })

  it('a SEFAZ rejeita a nota de contingência: continua em contingência com o cStat e o motivo (a confirmar com o contador), venda intocada', async () => {
    const d = duble({ ...base, servico: { '/v1/nfce/consultar': NAO_ENCONTRADA, '/v1/nfce/transmitir': { status: 200, corpo: { situacao: 'rejeitada', cstat: '301', motivo: 'Rejeição: dados do emitente' } } } })
    const r = await transmitirContingencia(d, { nfce_id: NFCE_ID })
    expect(r).toMatchObject({ status: 200, corpo: { situacao: 'contingencia', recusada: true, cstat: '301' } })
    expect(atualizacoes(d)).toEqual([expect.objectContaining({ p_situacao: 'contingencia', p_cstat: '301', p_xmotivo: 'Rejeição: dados do emitente' })])
  })

  it('denegada: grava denegada', async () => {
    const d = duble({ ...base, servico: { '/v1/nfce/consultar': NAO_ENCONTRADA, '/v1/nfce/transmitir': { status: 200, corpo: { situacao: 'denegada', cstat: '110', motivo: 'Uso Denegado', protocolo: '1' } } } })
    const r = await transmitirContingencia(d, { nfce_id: NFCE_ID })
    expect(r).toMatchObject({ status: 200, corpo: { situacao: 'denegada' } })
    expect(atualizacoes(d)).toEqual([expect.objectContaining({ p_situacao: 'denegada' })])
  })

  it('duplicidade na transmissão (ja_autorizada): consulta de novo e recupera a autorização', async () => {
    let consultas = 0
    const d = duble({ ...base, servico: { '/v1/nfce/transmitir': { status: 200, corpo: { situacao: 'ja_autorizada', cstat: '539', motivo: 'Duplicidade de NF-e' } } } })
    const original = d.servico
    d.servico = async (rota, corpo) => {
      if (rota === '/v1/nfce/consultar') return ++consultas === 1 ? NAO_ENCONTRADA : (AUTORIZADA as RespostaServico)
      return original(rota, corpo)
    }
    const r = await transmitirContingencia(d, { nfce_id: NFCE_ID })
    expect(r).toMatchObject({ status: 200, corpo: { situacao: 'autorizada' } })
    expect(consultas).toBe(2)
  })

  it('serviço fiscal fora (500): 502; recusa de cadastro (422): repassa a lista', async () => {
    const fora = duble({ ...base, servico: { '/v1/nfce/consultar': NAO_ENCONTRADA, '/v1/nfce/transmitir': { status: 500, corpo: {} } } })
    expect((await transmitirContingencia(fora, { nfce_id: NFCE_ID })).status).toBe(502)
    const recusa = duble({ ...base, servico: { '/v1/nfce/consultar': NAO_ENCONTRADA, '/v1/nfce/transmitir': { status: 422, corpo: { erros: ['xml_assinado_base64 obrigatório'] } } } })
    expect(await transmitirContingencia(recusa, { nfce_id: NFCE_ID })).toMatchObject({ status: 422, corpo: { erros: ['xml_assinado_base64 obrigatório'] } })
  })

  it('certificado e CSC não aparecem na resposta nem no que vai para o banco', async () => {
    const d = duble({ ...base, servico: { '/v1/nfce/consultar': NAO_ENCONTRADA, '/v1/nfce/transmitir': AUTORIZADA } })
    const r = await transmitirContingencia(d, { nfce_id: NFCE_ID })
    const visivel = JSON.stringify([r, atualizacoes(d)])
    expect(visivel).not.toMatch(/v1:cifrada|v1:csc|pfx_base64|senha_cifrada/)
  })
})
