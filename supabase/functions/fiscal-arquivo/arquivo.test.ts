import { describe, expect, it } from 'vitest'
import { NFCE_ID, duble } from '../fiscal-comum/dubles.ts'
import type { Deps } from '../fiscal-comum/deps.ts'
import { arquivo } from './handler.ts'

const comNota = (nota: unknown): Deps => ({ ...duble(), lerComoUsuario: async <T,>() => nota as T })

describe('fiscal-arquivo (FS-08, N04)', () => {
  it('DANFE: URL assinada de 2 minutos do bucket privado', async () => {
    const r = await arquivo(comNota({ xml_path: 'PNZ/2026/11/x-nfce.xml', danfe_path: 'PNZ/2026/11/x-danfe.pdf' }), { nfce_id: NFCE_ID, tipo: 'danfe' })
    expect(r).toEqual({ status: 200, corpo: { url: 'https://storage.test/fiscal/PNZ/2026/11/x-danfe.pdf?expira=120', expira_em_segundos: 120 } })
  })

  it('nota que a RLS não mostra é 404 (outra loja)', async () => {
    expect((await arquivo(comNota(null), { nfce_id: NFCE_ID, tipo: 'xml' })).status).toBe(404)
  })

  it('nota sem XML guardado (pendente) avisa', async () => {
    const r = await arquivo(comNota({ xml_path: null, danfe_path: null }), { nfce_id: NFCE_ID, tipo: 'xml' })
    expect(r).toEqual({ status: 404, corpo: { erro: 'Esta NFC-e ainda não tem XML guardado' } })
  })

  it('sem JWT e entrada inválida', async () => {
    expect((await arquivo(duble({ usuario: null }), { nfce_id: NFCE_ID, tipo: 'xml' })).status).toBe(401)
    expect((await arquivo(duble(), { nfce_id: 'x', tipo: 'pdf' })).status).toBe(422)
  })
})
