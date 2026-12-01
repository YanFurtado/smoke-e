// H18 · a fonte real: o que ela manda de verdade (hora do servidor na página de teste).
import { comoTexto, formatar } from '@/lib/dispositivos'

const impressos: unknown[] = []
const horaServidor = vi.fn(async (): Promise<string> => '2026-11-30T14:45:00-03:00')

vi.mock('@/lib/sessao', async (original) => ({ ...(await original<typeof import('@/lib/sessao')>()), agoraServidor: () => horaServidor() }))
vi.mock('@/lib/dispositivos', async (original) => ({
  ...(await original<typeof import('@/lib/dispositivos')>()),
  imprimir: vi.fn(async (doc: unknown) => {
    impressos.push(doc)
    return { saida: 'navegador' as const }
  }),
}))

import { fonteReal } from './fonte'

const equip = { impressora_cupom: 'ELGIN i9', impressora_danfe: null, gaveta: 'pino2' }

describe('RT-02 · H18 fonte real', () => {
  beforeEach(() => {
    impressos.length = 0
    horaServidor.mockClear()
    horaServidor.mockImplementation(async () => '2026-11-30T14:45:00-03:00')
  })

  it('RT-02 · Imprimir teste lê a hora do servidor na hora de imprimir (não a do login)', async () => {
    await fonteReal.imprimirTeste('cupom', equip, equip)
    expect(horaServidor).toHaveBeenCalledTimes(1)
    const texto = comoTexto(impressos[0] as never)
    expect(texto).toContain(formatar.dataHora('2026-11-30T14:45:00-03:00'))
    // uma segunda impressão, minutos depois, sai com a hora nova
    horaServidor.mockImplementation(async () => '2026-11-30T14:52:00-03:00')
    await fonteReal.imprimirTeste('cupom', equip, equip)
    expect(horaServidor).toHaveBeenCalledTimes(2)
    expect(comoTexto(impressos[1] as never)).toContain(formatar.dataHora('2026-11-30T14:52:00-03:00'))
  })

  it('RT-02 · servidor sem resposta: a página sai sem a linha da hora (nunca com a do aparelho)', async () => {
    horaServidor.mockImplementation(async () => {
      throw new Error('sem rede')
    })
    await fonteReal.imprimirTeste('cupom', equip, equip)
    const texto = comoTexto(impressos[0] as never)
    expect(texto).toContain('Teste da impressora térmica')
    expect(texto).not.toMatch(/\d{2}\/\d{2}\/\d{4}/)
  })
})
