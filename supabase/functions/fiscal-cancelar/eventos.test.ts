import { describe, expect, it } from 'vitest'
import { CHAVE, EVENTO_ID, LOJA_ID, NFCE_ID, SEGREDOS, TOKEN, duble } from '../fiscal-comum/dubles.ts'
import type { Deps } from '../fiscal-comum/deps.ts'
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

  it('sem resposta do serviço (504): a nota continua autorizada e o código manda consultar a SEFAZ antes de tentar de novo', async () => {
    const d = duble({ rpc: { fiscal_preparar_evento: PREP_EVENTO, fiscal_segredos_loja: SEGREDOS }, arquivos: PFX })
    const r = await cancelar(d, { nfce_id: NFCE_ID, justificativa: 'Cliente desistiu da compra no caixa', token_autorizacao: TOKEN })
    expect(r.status).toBe(504)
    expect(r.corpo).toMatchObject({ codigo: 'sem_resposta' })
    expect(d.chamadas.some((c) => c.nome === 'fiscal_registrar_evento')).toBe(false)
  })

  it('cStat 573 (duplicidade de evento): o serviço consulta a chave, confirma que já estava cancelada e devolve o procEventoNFe; registra o evento (o banco estorna a venda) e guarda o XML', async () => {
    const d = duble({
      rpc: { fiscal_preparar_evento: PREP_EVENTO, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/cancelar': { status: 200, corpo: { cancelada: true, ja_cancelada: true, tipo_evento: '110111', cstat: '573', motivo: 'Cancelamento de NF-e homologado', protocolo: '126260000000099', xml_evento_base64: btoa('<procEventoNFe/>') } } },
    })
    const r = await cancelar(d, { nfce_id: NFCE_ID, justificativa: 'Cliente desistiu da compra no caixa', token_autorizacao: TOKEN })
    expect(r.status).toBe(200)
    expect(r.corpo).toMatchObject({ cancelada: true, ja_cancelada: true, cstat: '573', xml_evento_path: `PNZ/2026/11/${CHAVE}-canc-110111.xml` })
    expect(d.chamadas.find((c) => c.nome === 'fiscal_registrar_evento')!.args).toMatchObject({ p_evento_id: EVENTO_ID, p_retorno: { ok: true, cstat: '573', protocolo: '126260000000099', xml_path: `PNZ/2026/11/${CHAVE}-canc-110111.xml` } })
  })

  it('o serviço não conseguiu falar com a SEFAZ no cancelamento (200 com sem_resposta): 504 sem registrar o evento, a tela manda consultar', async () => {
    const d = duble({
      rpc: { fiscal_preparar_evento: PREP_EVENTO, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/cancelar': { status: 200, corpo: { sem_resposta: true, cancelada: false, motivo: 'sem resposta da SEFAZ: timeout' } } },
    })
    const r = await cancelar(d, { nfce_id: NFCE_ID, justificativa: 'Cliente desistiu da compra no caixa', token_autorizacao: TOKEN })
    expect(r.status).toBe(504)
    expect(r.corpo).toMatchObject({ codigo: 'sem_resposta' })
    expect(d.chamadas.some((c) => c.nome === 'fiscal_registrar_evento')).toBe(false)
  })

  it('erro do banco ao preparar o cancelamento traz o código estável (senha_supervisor, prazo_cancelamento…)', async () => {
    const d = duble({ rpc: { fiscal_preparar_evento: { data: null, error: { code: 'P0001', hint: 'senha_supervisor', message: 'Esta função pede a senha do supervisor' } } } })
    const r = await cancelar(d, { nfce_id: NFCE_ID, justificativa: 'Cliente desistiu da compra no caixa' })
    expect(r.corpo).toMatchObject({ codigo: 'senha_supervisor' })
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
  it('autorizada com XMLs assinados guardados: manda todos ao serviço e grava o procNFe, o DANFE e as horas do XML (dh_emi, dh_recbto)', async () => {
    const d = duble({
      rpc: { fiscal_preparar_evento: { data: { ...PREP_EVENTO.data, evento_id: null }, error: null }, fiscal_segredos_loja: SEGREDOS },
      arquivos: { ...PFX, [`fiscal/PNZ/pendentes/${CHAVE}-20261130120000000-assinado.xml`]: new Uint8Array([60, 65, 62]), [`fiscal/PNZ/pendentes/${CHAVE}-20261130125500000-assinado.xml`]: new Uint8Array([60, 66, 62]) },
      servico: { '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'autorizada', cstat: '100', motivo: 'Autorizado', protocolo: '1', dh_emi: '2026-11-30T09:00:00-03:00', data_autorizacao: '2026-11-30T09:00:04-03:00', xml_base64: btoa('<nfeProc/>'), danfe_pdf_base64: btoa('%PDF') } } },
    })
    const r = await consultar(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(200)
    expect(r.corpo).toMatchObject({ situacao: 'autorizada', xml_path: `PNZ/2026/11/${CHAVE}-nfce.xml`, danfe_path: `PNZ/2026/11/${CHAVE}-danfe.pdf`, dh_emi: '2026-11-30T09:00:00-03:00' })
    expect((d.chamadas.find((c) => c.nome === '/v1/nfce/consultar')!.args as Record<string, unknown>).xmls_assinados_base64).toEqual([btoa('<B>'), btoa('<A>')])
    expect(d.chamadas.find((c) => c.nome === 'nfce_atualizar')!.args).toMatchObject({
      p_situacao: 'autorizada', p_chave: CHAVE, p_xml_path: `PNZ/2026/11/${CHAVE}-nfce.xml`, p_danfe_path: `PNZ/2026/11/${CHAVE}-danfe.pdf`,
      p_dh_emi: '2026-11-30T09:00:00-03:00', p_dh_recbto: '2026-11-30T09:00:04-03:00',
    })
  })

  it('falha ao listar os XMLs guardados: consulta assim mesmo, atualiza a nota e avisa que o procNFe não foi montado', async () => {
    const d = duble({
      rpc: { fiscal_preparar_evento: { data: { ...PREP_EVENTO.data, evento_id: null }, error: null }, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'autorizada', cstat: '100', motivo: 'Autorizado', protocolo: '1' } } },
    })
    const semListar: Deps = { ...d, listar: async () => { throw new Error('storage fora') } }
    const r = await consultar(semListar, { nfce_id: NFCE_ID })
    expect(r.status).toBe(200)
    expect((r.corpo as { avisos: string[] }).avisos.join(' ')).toMatch(/Não consegui listar os XMLs/)
    expect(d.chamadas.find((c) => c.nome === 'nfce_atualizar')!.args).toMatchObject({ p_situacao: 'autorizada' })
  })

  it('cancelada na SEFAZ e o sistema tem o evento pendente: registra o procEventoNFe em fiscal_registrar_evento (que cancela a nota e ESTORNA a venda)', async () => {
    const d = duble({
      rpc: { fiscal_preparar_evento: { data: { ...PREP_EVENTO.data, evento_id: null }, error: null }, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      evento: { id: EVENTO_ID, situacao: 'pendente' },
      servico: { '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'cancelada', cstat: '101', motivo: 'Cancelamento de NF-e homologado', protocolo: '126260000000001', xml_evento_base64: btoa('<procEventoNFe/>'), protocolo_evento: '126260000000099', cstat_evento: '135' } } },
    })
    const r = await consultar(d, { nfce_id: NFCE_ID })
    expect(r.status).toBe(200)
    expect(r.corpo).toMatchObject({ situacao: 'cancelada', venda_estornada: true })
    expect(d.chamadas.find((c) => c.nome === 'fiscal_registrar_evento')!.args).toEqual({
      p_evento_id: EVENTO_ID,
      p_retorno: { ok: true, cstat: '135', xmotivo: 'Cancelamento de NF-e homologado', protocolo: '126260000000099', xml_path: `PNZ/2026/11/${CHAVE}-canc-110111.xml` },
    })
    expect(d.chamadas.some((c) => c.nome === 'nfce_atualizar')).toBe(false) // fiscal_registrar_evento já marca a nota cancelada
  })

  it('cancelada na SEFAZ com o evento já registrado: não repete nada', async () => {
    const d = duble({
      rpc: { fiscal_preparar_evento: { data: { ...PREP_EVENTO.data, evento_id: null }, error: null }, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      evento: { id: EVENTO_ID, situacao: 'registrado' },
      servico: { '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'cancelada', cstat: '101', motivo: 'Cancelamento homologado' } } },
    })
    await consultar(d, { nfce_id: NFCE_ID })
    expect(d.chamadas.some((c) => c.nome === 'fiscal_registrar_evento' || c.nome === 'nfce_atualizar')).toBe(false)
  })

  it('cancelada fora do sistema (sem evento nosso): marca a nota cancelada e avisa que a venda NÃO foi estornada', async () => {
    const d = duble({
      rpc: { fiscal_preparar_evento: { data: { ...PREP_EVENTO.data, evento_id: null }, error: null }, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      evento: null,
      servico: { '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'cancelada', cstat: '101', motivo: 'Cancelamento homologado', protocolo: '1' } } },
    })
    const r = await consultar(d, { nfce_id: NFCE_ID })
    expect(d.chamadas.find((c) => c.nome === 'nfce_atualizar')!.args).toMatchObject({ p_situacao: 'cancelada', p_chave: CHAVE })
    expect((r.corpo as { avisos: string[] }).avisos.join(' ')).toMatch(/venda não foi estornada/)
  })

  it('registrar_evento recusa (ex.: evento de outra nota): cai para nfce_atualizar e avisa que a venda não foi estornada', async () => {
    const d = duble({
      rpc: { fiscal_preparar_evento: { data: { ...PREP_EVENTO.data, evento_id: null }, error: null }, fiscal_segredos_loja: SEGREDOS, fiscal_registrar_evento: { data: null, error: { code: 'P0001', message: 'falhou' } } },
      arquivos: PFX,
      evento: { id: EVENTO_ID, situacao: 'pendente' },
      servico: { '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'cancelada', cstat: '101', motivo: 'ok' } } },
    })
    const r = await consultar(d, { nfce_id: NFCE_ID })
    expect(d.chamadas.find((c) => c.nome === 'nfce_atualizar')!.args).toMatchObject({ p_situacao: 'cancelada' })
    expect((r.corpo as { avisos: string[] }).avisos.join(' ')).toMatch(/venda não foi estornada/)
  })

  it('autorizada sem XML guardado: atualiza a nota e avisa que o XML precisa ser recuperado', async () => {
    const d = duble({
      rpc: { fiscal_preparar_evento: { data: { ...PREP_EVENTO.data, evento_id: null }, error: null }, fiscal_segredos_loja: SEGREDOS },
      arquivos: PFX,
      servico: { '/v1/nfce/consultar': { status: 200, corpo: { situacao: 'autorizada', cstat: '100', motivo: 'Autorizado', protocolo: '1' } } },
    })
    const r = await consultar(d, { nfce_id: NFCE_ID })
    expect((r.corpo as { avisos: string[]; xml_path: string | null }).xml_path).toBeNull()
    expect((r.corpo as { avisos: string[] }).avisos.join(' ')).toMatch(/XML assinado desta nota não está guardado/)
    expect((d.chamadas.find((c) => c.nome === 'nfce_atualizar')!.args as Record<string, unknown>).p_xml_path).toBeUndefined()
  })

  it('não encontrada ou sem resposta não mexe na nota', async () => {
    for (const situacao of ['nao_encontrada', 'sem_resposta']) {
      const d = duble({
        rpc: { fiscal_preparar_evento: { data: { ...PREP_EVENTO.data, evento_id: null }, error: null }, fiscal_segredos_loja: SEGREDOS },
        arquivos: PFX,
        servico: { '/v1/nfce/consultar': { status: 200, corpo: { situacao, cstat: '217', motivo: 'x' } } },
      })
      expect((await consultar(d, { nfce_id: NFCE_ID })).status).toBe(200)
      expect(d.chamadas.some((c) => c.nome === 'nfce_atualizar')).toBe(false)
    }
  })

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
