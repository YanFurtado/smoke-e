import { describe, expect, it } from 'vitest'
import { LOJA_ID, duble } from '../fiscal-comum/dubles.ts'
import { hojeNoServidor, normalizar, sincronizar, type BuscarCalculadora } from './handler.ts'

const calcOk: BuscarCalculadora = async (caminho) => {
  if (caminho.endsWith('/versao')) return { status: 200, corpo: { versaoApp: '1.7.3-a286b4b3', versaoDb: 'V0074', dataVersaoDb: '2026-11-26' } }
  if (caminho.includes('situacoes-tributarias')) return { status: 200, corpo: [{ codigo: '000', descricao: 'Tributação integral' }, { codigo: '410' }] }
  if (caminho.includes('classificacoes-tributarias')) return { status: 200, corpo: [{ codigo: '000001', descricao: 'Situações tributadas integralmente pelo IBS e CBS.' }] }
  if (caminho.includes('ncm/vigentes')) return { status: 200, corpo: [{ ncm: '24022000' }, { ncm: '24031900' }, { semCodigo: true }] }
  return { status: 404, corpo: null }
}

describe('fiscal-sincronizar-rtc (FS-07)', () => {
  it('pelo cron: lê os dados abertos e grava com a versão', async () => {
    const d = duble({ usuario: null, rpc: { fiscal_gravar_tabelas_rtc: { data: { cst: 2, cclass_trib: 1, ncm: 2 }, error: null } } })
    const vistos: string[] = []
    const r = await sincronizar(d, {}, async (c) => { vistos.push(c); return calcOk(c) }, true)
    expect(r.status).toBe(200)
    expect(r.corpo).toEqual({ versao: 'V0074', versao_app: '1.7.3-a286b4b3', data_versao_db: '2026-11-26', cst: 2, cclass_trib: 1, ncm: 2 })
    expect(vistos).toContain('/calculadora/dados-abertos/ncm/vigentes?data=2026-11-30')
    const args = d.chamadas.find((c) => c.nome === 'fiscal_gravar_tabelas_rtc')!.args as any
    expect(args.p_versao).toMatchObject({ versao: 'V0074', data_referencia: '2026-11-30' })
    expect(args.p_tabelas.ncm).toHaveLength(2)
    expect(args.p_tabelas.cst[0]).toMatchObject({ codigo: '000', descricao: 'Tributação integral' })
  })

  it('sem cron exige usuário com fiscal.configurar (config_fiscal)', async () => {
    expect((await sincronizar(duble({ usuario: null }), {}, calcOk, false)).status).toBe(401)
    expect((await sincronizar(duble(), {}, calcOk, false)).status).toBe(422)
    const negado = duble({ rpc: { config_fiscal: { data: null, error: { code: '42501', message: 'Sem permissão' } } } })
    expect((await sincronizar(negado, { loja_id: LOJA_ID }, calcOk, false)).status).toBe(403)
  })

  it('calculadora fora ou vazia não grava nada', async () => {
    const d = duble()
    expect((await sincronizar(d, {}, async () => ({ status: 0, corpo: null }), true)).status).toBe(502)
    const vazia: BuscarCalculadora = async (c) => (c.endsWith('/versao') ? calcOk(c) : { status: 200, corpo: [] })
    expect((await sincronizar(d, {}, vazia, true)).status).toBe(502)
    expect(d.chamadas.some((c) => c.nome === 'fiscal_gravar_tabelas_rtc')).toBe(false)
  })

  it('data de hoje é a do fuso da loja', () => {
    expect(hojeNoServidor(new Date('2026-12-01T02:30:00Z'))).toBe('2026-11-30')
    expect(normalizar({ cClassTrib: '200034' }, ['codigo', 'cClassTrib'])?.codigo).toBe('200034')
  })
})
