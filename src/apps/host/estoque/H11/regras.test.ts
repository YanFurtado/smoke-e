import { describe, expect, test } from 'vitest'
import { MOVIMENTOS_EXEMPLO } from './exemplo'
import { agruparEventos, conferirSaldos, detalheDoEvento, contarPorLocal, diaDaLoja, documentoDoEvento, iniciaisDe, periodoDaUrl, quantidadeDoEvento, rotuloDoTipo, saldosDoEvento, textoLocal, tocaLocal, type Movimento } from './regras'

const eventos = agruparEventos(MOVIMENTOS_EXEMPLO)
const porDoc = (doc: string, tipo?: string) => eventos.find((e) => documentoDoEvento(e) === doc && (!tipo || e.tipo === tipo))!

describe('H11 · regras', () => {
  test('ES-05 · transferência e desfeita viram um evento só (os dois movimentos) e as outras ficam uma a uma', () => {
    expect(MOVIMENTOS_EXEMPLO).toHaveLength(20) // 12 movimentos soltos + 4 transferências com dois cada
    expect(eventos).toHaveLength(16)
    const t = porDoc('TR-000181', 'transferencia')
    expect(t.movs).toHaveLength(2)
    expect([t.de, t.para]).toEqual(['fundo', 'frente'])
    const d = porDoc('TR-000181', 'transferencia_desfeita')
    expect([d.de, d.para]).toEqual(['frente', 'fundo']) // a desfeita volta o que foi
    expect(textoLocal(d)).toBe('Frente → Fundo')
    expect(textoLocal(porDoc('DAV 004871'))).toBe('Frente de loja')
  })

  test('ES-05 · contagens por local: transferência conta nos dois', () => {
    const c = contarPorLocal(eventos)
    expect(c).toEqual({ todos: 16, frente: 13, fundo: 7 }) // 4 transferências estão nos dois
    expect(eventos.filter((e) => tocaLocal(e, 'fundo'))).toHaveLength(7)
  })

  test('ES-05 · quantidade e saldo: neutra em Frente e Fundo, do local quando filtrado', () => {
    const t = porDoc('TR-000181', 'transferencia')
    expect(quantidadeDoEvento(t, 'todos')).toEqual({ valor: 8, neutra: true })
    expect(quantidadeDoEvento(t, 'frente')).toEqual({ valor: 8, neutra: false })
    expect(quantidadeDoEvento(t, 'fundo')).toEqual({ valor: -8, neutra: false })
    expect(saldosDoEvento(t, 'todos')).toEqual([
      { local: 'frente', saldo: 26 },
      { local: 'fundo', saldo: 34 },
    ])
    expect(saldosDoEvento(t, 'fundo')).toEqual([{ local: 'fundo', saldo: 34 }])
    const venda = porDoc('DAV 004871')
    expect(quantidadeDoEvento(venda, 'todos')).toEqual({ valor: -1, neutra: false })
    expect(saldosDoEvento(venda, 'todos')).toEqual([{ local: 'frente', saldo: 15 }])
  })

  test('ES-05 · rótulos: tipo com motivo, documento da transferência como TR-', () => {
    expect(rotuloDoTipo(porDoc('EM-000052'))).toBe('Entrada manual · bonificação')
    expect(rotuloDoTipo(porDoc('SM-000019'))).toBe('Saída manual · perda ou avaria')
    expect(rotuloDoTipo(porDoc('TR-000181', 'transferencia_desfeita'))).toBe('Transferência desfeita')
    expect(detalheDoEvento(porDoc('TR-000181', 'transferencia_desfeita'))).toBe('Quantidade errada')
    expect(detalheDoEvento(porDoc('DAV 004871'))).toBeNull()
    expect(rotuloDoTipo(porDoc('NF-e 001.198'))).toBe('Entrada por nota (XML)')
    expect(documentoDoEvento(porDoc('TR-000171'))).toBe('TR-000171')
  })

  test('ES-05 · a soma dos movimentos bate com o saldo dos dois locais', () => {
    const c = conferirSaldos(MOVIMENTOS_EXEMPLO, { frente: 15, fundo: 44 }, true)
    expect(c.map((x) => [x.local, x.inicio, x.fim, x.soma, x.ok])).toEqual([
      ['frente', 0, 15, 15, true],
      ['fundo', 0, 44, 44, true],
    ])
  })

  test('ES-05 · saldo atual diferente do último movimento não bate', () => {
    const c = conferirSaldos(MOVIMENTOS_EXEMPLO, { frente: 16, fundo: 44 }, true)
    expect(c[0]).toMatchObject({ ok: false, erro: 'O último movimento deixa 15, mas o saldo atual é 16' })
    expect(c[1].ok).toBe(true)
    // período que não vai até hoje: só confere os movimentos entre si
    expect(conferirSaldos(MOVIMENTOS_EXEMPLO, { frente: 99, fundo: 99 }, false).every((x) => x.ok)).toBe(true)
  })

  test('ES-05 · movimento faltando quebra a corrente e linha com conta errada é apontada', () => {
    const semUm = MOVIMENTOS_EXEMPLO.filter((m) => m.documento !== 'DAV 004833') // Frente 18 → 16 some
    expect(conferirSaldos(semUm, { frente: 15, fundo: 44 }, false)[0]).toMatchObject({ ok: false, erro: 'Falta movimento na linha do tempo: os saldos não se encadeiam' })
    const torta: Movimento[] = MOVIMENTOS_EXEMPLO.map((m) => (m.documento === 'DAV 004871' ? { ...m, saldo_depois: 14 } : m))
    expect(conferirSaldos(torta, { frente: 15, fundo: 44 }, true)[0].erro).toMatch(/não fecha: 16 − 1 não dá 14/)
  })

  test('ES-05 · período no meio da vida: inicia no saldo da hora e termina no atual', () => {
    const desde15 = MOVIMENTOS_EXEMPLO.filter((m) => m.criado_em >= '2026-11-15T00:00:00-03:00')
    const c = conferirSaldos(desde15, { frente: 15, fundo: 44 }, true)
    expect(c.map((x) => [x.local, x.inicio, x.fim, x.soma, x.ok])).toEqual([
      ['frente', 19, 15, -4, true], // 19 −2 +2 −1 +8 −8 −2 −1
      ['fundo', 42, 44, 2, true],
    ])
  })

  test('ES-05 · saldos que voltam ao mesmo valor (soma zero) ainda fecham', () => {
    const m = (id: string, ant: number, q: number, em: string): Movimento => ({
      id, criado_em: em, tipo: 'venda', local: 'frente', quantidade: q, saldo_antes: ant, saldo_depois: ant + q,
      motivo: null, observacao: null, documento: null, origem_tabela: null, origem_id: null, usuario: null,
    })
    const l = [m('a', 5, -1, '2026-11-02T10:00:00-03:00'), m('b', 4, 1, '2026-11-03T10:00:00-03:00')]
    expect(conferirSaldos(l, { frente: 5, fundo: 0 }, true)[0]).toMatchObject({ ok: true, inicio: 5, fim: 5, soma: 0 })
  })

  test('ES-05 · período: fim nunca depois de hoje, início nunca depois do fim, padrão é o cadastro', () => {
    const hoje = '2026-11-24'
    expect(periodoDaUrl(null, null, hoje, '2026-11-03')).toEqual({ de: '2026-11-03', ate: hoje })
    expect(periodoDaUrl('2026-11-01', '2026-12-30', hoje, '2026-11-03')).toEqual({ de: '2026-11-01', ate: hoje })
    expect(periodoDaUrl('2026-12-01', '2026-12-05', hoje, '2026-11-03')).toEqual({ de: hoje, ate: hoje })
    expect(periodoDaUrl('x', 'y', hoje, '2026-11-03')).toEqual({ de: '2026-11-03', ate: hoje })
  })

  test('ES-05 · dia na hora da loja e iniciais do quadrado', () => {
    expect(diaDaLoja('2026-11-04T01:30:00Z')).toBe('2026-11-03') // 22:30 em Recife
    expect(iniciaisDe('Piteira de vidro Squadafum 6 mm', 'Squadafum')).toBe('SQU')
    expect(iniciaisDe('Seda Zomo King Size', null)).toBe('SZK')
    expect(iniciaisDe('', null)).toBe('—')
  })
})
