import { describe, expect, it } from 'vitest'
import { CHAVE, EVENTO_ID, LOJA_ID, NFCE_ID, SEGREDOS, TOKEN, duble } from '../fiscal-comum/dubles.ts'
import { cancelar } from './handler.ts'
import { consultar } from '../fiscal-consultar/handler.ts'
import { inutilizar } from '../fiscal-inutilizar/handler.ts'

const PFX = { 'fiscal-certificados/PNZ/a1.pfx': new Uint8Array([7]) }
const EMITENTE = { cnpj: '11222333000181', razao: 'EMPRESA FICTICIA LTDA', uf: 'PE' }
const PREP_EVENTO = {
  data: { evento_id: EVENTO_ID, nfce_id: NFCE_ID, loja_id: LOJA_ID, loja_codigo: 'PNZ', ambiente: 2, emitente: EMITENTE, chave: CHAVE, protocolo: '126260000000001' },
  error: null,
}

describe('fiscal-cancelar (FS-08)', () => {
  it('justificativa curta não chega no banco', async () => {
    const d = duble()
    const r = await cancelar(d, { nfce_id: NFCE_ID, justificativa: 'curta' })
    expect(r.status).toBe(422)
    expect(d.chamadas).toHaveLength(0)
  })

  it('110111 com o token do supervisor; guarda o XML do evento', async () => {
    const d = duble({
      rpc: { fiscal_preparar_evento: PREP_EVENTO, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/cancelar': { status: 200, corpo: { cancelada: true, tipo_evento: '110111', cstat: '135', motivo: 'Evento registrado', protocolo: '126260000000002', xml_evento_base64: btoa('<procEventoNFe/>') } } },
    })
    const r = await cancelar(d, { nfce_id: NFCE_ID, justificativa: 'Cliente desistiu da compra no caixa', token_autorizacao: TOKEN })
    expect(r.status).toBe(200)
    expect(r.corpo).toMatchObject({ cancelada: true, tipo_evento: '110111', xml_evento_path: `PNZ/2026/11/${CHAVE}-canc-110111.xml` })
    expect(d.chamadas[0]).toMatchObject({ nome: 'fiscal_preparar_evento', args: { p_tipo: 'cancelamento', p_token: TOKEN } })
    expect(d.chamadas.find((c) => c.nome === 'fiscal_registrar_evento')!.args).toMatchObject({ p_evento_id: EVENTO_ID, p_retorno: { ok: true, cstat: '135' } })
  })

  it('110112 manda a chave substituta', async () => {
    const d = duble({
      rpc: { fiscal_preparar_evento: PREP_EVENTO, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/cancelar': { status: 200, corpo: { cancelada: true, tipo_evento: '110112', cstat: '135' } } },
    })
    await cancelar(d, { nfce_id: NFCE_ID, justificativa: 'Nota emitida em substituição a esta', chave_substituta: CHAVE })
    expect(d.chamadas[0].args).toMatchObject({ p_tipo: 'cancelamento_substituicao' })
    expect(d.chamadas.find((c) => c.tipo === 'servico')!.args).toMatchObject({ chave_substituta: CHAVE })
  })

  it('chave substituta com dígito errado é recusada', async () => {
    const r = await cancelar(duble(), { nfce_id: NFCE_ID, justificativa: 'Nota emitida em substituição a esta', chave_substituta: CHAVE.slice(0, 43) + '0' })
    expect(r.status).toBe(422)
  })

  it('prazo vencido (regra do banco) volta a mensagem do banco', async () => {
    const d = duble({ rpc: { fiscal_preparar_evento: { data: null, error: { code: 'P0001', message: 'Prazo de cancelamento da SEFAZ-PE encerrado (30 min)' } } } })
    const r = await cancelar(d, { nfce_id: NFCE_ID, justificativa: 'Cliente desistiu da compra no caixa' })
    expect(r).toEqual({ status: 422, corpo: { erro: 'Prazo de cancelamento da SEFAZ-PE encerrado (30 min)' } })
  })
})

describe('fiscal-consultar', () => {
  it('autorizada na SEFAZ atualiza a nota', async () => {
    const d = duble({
      rpc: { fiscal_preparar_evento: { data: { ...PREP_EVENTO.data, evento_id: null }, error: null }, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'autorizada', cstat: '100', motivo: 'Autorizado', protocolo: '1' } } },
    })
    const r = await consultar(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(200)
    expect(d.chamadas.find((c) => c.nome === 'nfce_atualizar')!.args).toMatchObject({ p_situacao: 'autorizada' })
  })
})

describe('fiscal-inutilizar (FS-02)', () => {
  const PREP = { data: { inutilizacao_id: EVENTO_ID, loja_id: LOJA_ID, loja_codigo: 'PNZ', ambiente: 2, emitente: EMITENTE }, error: null }

  it('confere a faixa antes do banco', async () => {
    const r = await inutilizar(duble(), { loja_id: LOJA_ID, serie: 1, numero_inicial: 10, numero_final: 5, justificativa: 'Venda abandonada após rejeição' })
    expect(r.status).toBe(422)
  })

  it('homologada grava o XML e registra', async () => {
    const d = duble({
      rpc: { fiscal_preparar_inutilizacao: PREP, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/inutilizar': { status: 200, corpo: { inutilizada: true, cstat: '102', motivo: 'Inutilização homologada', protocolo: '9', xml_evento_base64: btoa('<ProcInutNFe/>') } } },
    })
    const r = await inutilizar(d, { loja_id: LOJA_ID, serie: 2, numero_inicial: 57, numero_final: 57, justificativa: 'Venda abandonada após rejeição' })
    expect(r.status).toBe(200)
    expect(r.corpo).toMatchObject({ inutilizada: true, xml_path: 'PNZ/inutilizacao/serie-2-57-57.xml' })
    expect(d.chamadas.find((c) => c.nome === 'fiscal_registrar_inutilizacao')!.args).toMatchObject({ p_retorno: { ok: true, cstat: '102' } })
  })
})
