import { describe, expect, test } from 'vitest'
import { emissaoOffline, MOTIVO_DESLIGADA, MOTIVO_LIGADA } from './flags'
import {
  ATENCAO_MIN,
  MS_MINUTO,
  MS_PRAZO,
  PRAZO_HORAS,
  URGENTE_MIN,
  contarUrgentes,
  inicioDaContingencia,
  ordemDaFila,
  prazoDaContingencia,
  rotuloDaSituacao,
  situacaoDoBanco,
  textoDoPrazo,
} from './regras'

const INICIO = '2026-11-24T20:42:51Z'
const T0 = Date.parse(INICIO)
const depois = (min: number) => T0 + min * MS_MINUTO

describe('N05 · prazo de 24 h da contingência (hora do servidor, a confirmar com o contador)', () => {
  test('24 h contadas da entrada em contingência', () => {
    expect(PRAZO_HORAS).toBe(24)
    expect(MS_PRAZO).toBe(24 * 60 * MS_MINUTO)
    const p = prazoDaContingencia(INICIO, depois(1))!
    expect(p.limite).toBe(T0 + MS_PRAZO)
    expect(p.restanteMs).toBe(MS_PRAZO - MS_MINUTO)
    expect(textoDoPrazo(p)).toBe('23 h 59 min')
  })

  test('níveis: folga, atenção (6 h), urgente (1 h) e vencido, nas bordas', () => {
    const nivel = (minDesdeInicio: number) => prazoDaContingencia(INICIO, depois(minDesdeInicio))!.nivel
    const total = PRAZO_HORAS * 60
    expect(nivel(0)).toBe('folga')
    expect(nivel(total - ATENCAO_MIN - 1)).toBe('folga')
    expect(nivel(total - ATENCAO_MIN)).toBe('atencao')
    expect(nivel(total - URGENTE_MIN - 1)).toBe('atencao')
    expect(nivel(total - URGENTE_MIN)).toBe('urgente')
    expect(nivel(total - 1)).toBe('urgente')
    expect(nivel(total)).toBe('vencido')
    expect(nivel(total + 90)).toBe('vencido')
  })

  test('texto do prazo: horas e minutos, só minutos, menos de 1 min e vencido há', () => {
    const txt = (min: number) => textoDoPrazo(prazoDaContingencia(INICIO, depois(min)))
    expect(txt(22 * 60 + 45)).toBe('1 h 15 min')
    expect(txt(23 * 60 + 18)).toBe('42 min')
    expect(textoDoPrazo(prazoDaContingencia(INICIO, T0 + MS_PRAZO - 30_000))).toBe('Menos de 1 min')
    expect(txt(24 * 60 + 125)).toBe('Vencido há 2 h 05 min')
    expect(txt(24 * 60 + 5)).toBe('Vencido há 5 min')
  })

  test('sem a hora do servidor ou sem a hora de início não há prazo, e o texto avisa (nunca usa o relógio do computador)', () => {
    expect(prazoDaContingencia(INICIO, null)).toBeNull()
    expect(prazoDaContingencia(null, depois(1))).toBeNull()
    expect(prazoDaContingencia('lixo', depois(1))).toBeNull()
    expect(textoDoPrazo(null)).toBe('Calculando')
  })

  test('o início é dh_cont; na falta dela, a emissão do XML', () => {
    expect(inicioDaContingencia({ dhCont: '2026-11-24T20:00:00Z', dhEmi: '2026-11-24T19:59:50Z' })).toBe('2026-11-24T20:00:00Z')
    expect(inicioDaContingencia({ dhCont: null, dhEmi: '2026-11-24T19:59:50Z' })).toBe('2026-11-24T19:59:50Z')
    expect(inicioDaContingencia({ dhCont: null, dhEmi: null })).toBeNull()
  })

  test('a fila vai da nota mais antiga (mais perto do fim) para a mais nova; empate pelo número', () => {
    const n = (numero: number, dhCont: string | null) => ({ numero, dhCont, dhEmi: null })
    const fila = ordemDaFila([n(1206, '2026-11-24T20:20:00Z'), n(1204, '2026-11-24T18:58:00Z'), n(4823, '2026-11-24T20:42:00Z'), n(9, null), n(1203, '2026-11-24T18:58:00Z')])
    expect(fila.map((x) => x.numero)).toEqual([1203, 1204, 1206, 4823, 9])
  })

  test('urgentes: conta as notas no vermelho (urgente ou vencida)', () => {
    const p = (min: number) => prazoDaContingencia(INICIO, depois(min))
    expect(contarUrgentes([p(0), p(23 * 60 + 30), p(24 * 60 + 5), null])).toBe(2)
  })
})

describe('N05 · situação de cada linha', () => {
  test('o banco não grava cStat na emissão em contingência: cStat preenchido é resposta da SEFAZ que recusou', () => {
    expect(situacaoDoBanco({ cstat: null, xmotivo: null })).toEqual({ tipo: 'aguardando' })
    expect(situacaoDoBanco({ cstat: ' ', xmotivo: null })).toEqual({ tipo: 'aguardando' })
    expect(situacaoDoBanco({ cstat: '301', xmotivo: 'Rejeição: dados do emitente' })).toEqual({ tipo: 'recusada', cstat: '301', motivo: 'Rejeição: dados do emitente' })
  })

  test('rótulos e tons; aguardando com prazo vencido vira "Prazo vencido" em vermelho', () => {
    const prazo = (min: number) => prazoDaContingencia(INICIO, depois(min))
    expect(rotuloDaSituacao({ tipo: 'aguardando' }, prazo(10))).toEqual({ tom: 'aviso', texto: 'Aguardando' })
    expect(rotuloDaSituacao({ tipo: 'aguardando' }, prazo(24 * 60 + 1))).toEqual({ tom: 'erro', texto: 'Prazo vencido' })
    expect(rotuloDaSituacao({ tipo: 'transmitindo' }, null)).toEqual({ tom: 'aviso', texto: 'Transmitindo' })
    expect(rotuloDaSituacao({ tipo: 'recusada', cstat: '301', motivo: null }, null)).toEqual({ tom: 'erro', texto: 'SEFAZ recusou 301' })
    expect(rotuloDaSituacao({ tipo: 'sem_resposta', motivo: 'x' }, null).texto).toBe('Sem resposta da SEFAZ')
    expect(rotuloDaSituacao({ tipo: 'erro', motivo: 'x' }, null)).toEqual({ tom: 'erro', texto: 'Não transmitida' })
    expect(rotuloDaSituacao({ tipo: 'autorizada' }, null)).toEqual({ tom: 'positivo', texto: 'Autorizada' })
  })
})

describe('N05 · emissão em contingência offline: desligada por padrão, com o motivo', () => {
  test('sem a variável de build, ou com qualquer outro valor, fica desligada e diz por quê', () => {
    for (const v of [undefined, '', 'sim', 'true', '1', 'desligada']) {
      const f = emissaoOffline(v)
      expect(f.ligada, String(v)).toBe(false)
      expect(f.motivo).toBe(MOTIVO_DESLIGADA)
    }
    expect(MOTIVO_DESLIGADA).toMatch(/contador/)
  })

  test('só o texto "ligada" liga', () => {
    expect(emissaoOffline('ligada')).toEqual({ ligada: true, motivo: MOTIVO_LIGADA })
    expect(emissaoOffline(' Ligada ').ligada).toBe(true)
  })
})
