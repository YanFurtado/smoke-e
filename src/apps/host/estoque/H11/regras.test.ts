import { describe, expect, test } from 'vitest'
import { MOVIMENTOS_EXEMPLO } from './exemplo'
import { agruparEventos, conferirSaldos, encadear, instanteEmMicros, detalheDoEvento, contarPorLocal, diaDaLoja, documentoDoEvento, iniciaisDe, periodoDaUrl, quantidadeDoEvento, rotuloDoTipo, saldosDoEvento, textoLocal, tocaLocal, type Movimento } from './regras'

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

  const TUDO = { ateHoje: true, desdeCadastro: true }
  const mov = (id: string, ant: number, q: number, em: string, local: 'frente' | 'fundo' = 'frente'): Movimento => ({
    id, criado_em: em, tipo: 'venda', local, quantidade: q, saldo_antes: ant, saldo_depois: ant + q,
    motivo: null, observacao: null, documento: null, origem_tabela: null, origem_id: null, usuario: null,
  })

  test('ES-05 · a soma dos movimentos bate com o saldo dos dois locais', () => {
    const c = conferirSaldos(MOVIMENTOS_EXEMPLO, { frente: 15, fundo: 44 }, TUDO)
    expect(c.map((x) => [x.local, x.inicio, x.fim, x.soma, x.ok])).toEqual([
      ['frente', 0, 15, 15, true],
      ['fundo', 0, 44, 44, true],
    ])
  })

  test('ES-05 · saldo atual diferente do último movimento não bate', () => {
    const c = conferirSaldos(MOVIMENTOS_EXEMPLO, { frente: 16, fundo: 44 }, TUDO)
    expect(c[0]).toMatchObject({ ok: false, erro: 'O último movimento deixa 15, mas o saldo atual é 16' })
    expect(c[1].ok).toBe(true)
    // período que não vai até hoje: só confere os movimentos entre si
    expect(conferirSaldos(MOVIMENTOS_EXEMPLO, { frente: 99, fundo: 99 }, { ateHoje: false, desdeCadastro: true }).every((x) => x.ok)).toBe(true)
  })

  test('ES-05 · movimento faltando quebra a corrente e linha com conta errada é apontada', () => {
    const semUm = MOVIMENTOS_EXEMPLO.filter((m) => m.documento !== 'DAV 004833') // Frente 18 → 16 some
    const c = conferirSaldos(semUm, { frente: 15, fundo: 44 }, { ateHoje: false, desdeCadastro: true })[0]
    expect(c.ok).toBe(false)
    expect(c.erro).toMatch(/^Falta movimento na linha do tempo: depois de 18 vem um movimento que parte de 16/)
    const torta: Movimento[] = MOVIMENTOS_EXEMPLO.map((m) => (m.documento === 'DAV 004871' ? { ...m, saldo_depois: 14 } : m))
    expect(conferirSaldos(torta, { frente: 15, fundo: 44 }, TUDO)[0].erro).toMatch(/não fecha: 16 − 1 não dá 14/)
  })

  test('ES-05 · período no meio da vida: inicia no saldo da hora e termina no atual', () => {
    const desde15 = MOVIMENTOS_EXEMPLO.filter((m) => m.criado_em >= '2026-11-15T00:00:00-03:00')
    const c = conferirSaldos(desde15, { frente: 15, fundo: 44 }, { ateHoje: true, desdeCadastro: false })
    expect(c.map((x) => [x.local, x.inicio, x.fim, x.soma, x.ok])).toEqual([
      ['frente', 19, 15, -4, true], // 19 −2 +2 −1 +8 −8 −2 −1
      ['fundo', 42, 44, 2, true],
    ])
  })

  test('ES-05 · a partir do cadastro o saldo inicial é zero: histórico que começa em outro número não bate', () => {
    const semOsPrimeiros = MOVIMENTOS_EXEMPLO.filter((m) => m.criado_em >= '2026-11-15T00:00:00-03:00')
    const c = conferirSaldos(semOsPrimeiros, { frente: 15, fundo: 44 }, TUDO)
    expect(c[0]).toMatchObject({ ok: false, inicio: 19, erro: 'O primeiro movimento parte de 19, não de zero: falta movimento antes dele' })
    expect(c[1]).toMatchObject({ ok: false, inicio: 42 })
  })

  test('ES-05 · sem movimento do cadastro até hoje, o saldo atual tem de ser zero', () => {
    expect(conferirSaldos([], { frente: 3, fundo: 0 }, TUDO)[0]).toMatchObject({ ok: false, erro: 'Não há nenhum movimento na Frente de loja, mas o saldo atual é 3' })
    expect(conferirSaldos([], { frente: 3, fundo: 0 }, TUDO)[1]).toMatchObject({ ok: true })
    // período que não cobre a vida toda ou não vai até hoje: sem movimento não há o que conferir
    expect(conferirSaldos([], { frente: 3, fundo: 3 }, { ateHoje: true, desdeCadastro: false }).every((x) => x.ok)).toBe(true)
    expect(conferirSaldos([], { frente: 3, fundo: 3 }, { ateHoje: false, desdeCadastro: true }).every((x) => x.ok)).toBe(true)
  })

  test('ES-05 · a corrente segue o horário: movimentos longe um do outro não se consertam trocando de lugar', () => {
    // 5→6 às 11h e 6→7 às 10h: pela ordem do horário o saldo pula de 7 para 5
    const l = [mov('a', 5, 1, '2026-11-02T11:00:00-03:00'), mov('b', 6, 1, '2026-11-02T10:00:00-03:00')]
    expect(conferirSaldos(l, { frente: 7, fundo: 0 }, { ateHoje: true, desdeCadastro: false })[0].ok).toBe(false)
    // 8 segundos de diferença já é mais do que espera de trava
    const oito = [mov('a', 5, 1, '2026-11-02T10:00:08+00:00'), mov('b', 6, 1, '2026-11-02T10:00:00+00:00')]
    expect(conferirSaldos(oito, { frente: 7, fundo: 0 }, { ateHoje: true, desdeCadastro: false })[0].ok).toBe(false)
  })

  test('ES-05 · vendas simultâneas: criado_em é o início da transação, então inversão de poucos segundos é aceita', () => {
    // a corrente real é 5→6 (a) e 6→7 (b), mas b começou 3 s antes e a esperou a trava
    const a = mov('a', 5, 1, '2026-11-02T10:00:03+00:00')
    const b = mov('b', 6, 1, '2026-11-02T10:00:00+00:00')
    expect(conferirSaldos([a, b], { frente: 7, fundo: 0 }, { ateHoje: true, desdeCadastro: false })[0]).toMatchObject({ ok: true, inicio: 5, fim: 7, soma: 2 })
    const micro = [mov('a', 5, 1, '2026-11-02T10:00:00.000002+00:00'), mov('b', 6, 1, '2026-11-02T10:00:00.000001+00:00')]
    expect(conferirSaldos(micro, { frente: 7, fundo: 0 }, { ateHoje: true, desdeCadastro: false })[0].ok).toBe(true)
  })

  test('ES-05 · com a sequência do banco a ordem é exata: vale a seq, não o horário, e sem tolerância', () => {
    // mesmo com o horário invertido em 1 hora, a seq manda
    const a = { ...mov('a', 5, 1, '2026-11-02T11:00:00+00:00'), seq: 1 }
    const b = { ...mov('b', 6, 1, '2026-11-02T10:00:00+00:00'), seq: 2 }
    expect(conferirSaldos([b, a], { frente: 7, fundo: 0 }, { ateHoje: true, desdeCadastro: false })[0]).toMatchObject({ ok: true, inicio: 5, fim: 7 })
    // seq fora da corrente não passa nem a 1 ms de diferença (sem a tolerância do horário)
    const c = { ...mov('c', 5, 1, '2026-11-02T10:00:00.001+00:00'), seq: 2 }
    const d = { ...mov('d', 6, 1, '2026-11-02T10:00:00.002+00:00'), seq: 1 }
    expect(conferirSaldos([c, d], { frente: 7, fundo: 0 }, { ateHoje: true, desdeCadastro: false })[0].ok).toBe(false)
    // uma linha sem seq: volta ao horário
    expect(conferirSaldos([{ ...a, seq: null }, b], { frente: 7, fundo: 0 }, { ateHoje: true, desdeCadastro: false })[0].ok).toBe(false)
  })

  test('ES-05 · só movimentos do mesmo horário podem trocar de lugar (mesma transação)', () => {
    const l = [mov('a', 6, 1, '2026-11-02T10:00:00.123456+00:00'), mov('b', 5, 1, '2026-11-02T10:00:00.123456+00:00')]
    expect(conferirSaldos(l, { frente: 7, fundo: 0 }, { ateHoje: true, desdeCadastro: false })[0]).toMatchObject({ ok: true, inicio: 5, fim: 7, soma: 2 })
    // mesmo horário mas sem ordem que feche: continua não batendo
    const ruim = [mov('a', 6, 1, '2026-11-02T10:00:00+00:00'), mov('b', 9, 1, '2026-11-02T10:00:00+00:00')]
    expect(conferirSaldos(ruim, { frente: 10, fundo: 0 }, { ateHoje: false, desdeCadastro: false })[0].ok).toBe(false)
  })

  test('ES-05 · saldos que voltam ao mesmo valor (soma zero) ainda fecham', () => {
    const l = [mov('b', 4, 1, '2026-11-03T10:00:00-03:00'), mov('a', 5, -1, '2026-11-02T10:00:00-03:00')]
    expect(conferirSaldos(l, { frente: 5, fundo: 0 }, { ateHoje: true, desdeCadastro: false })[0]).toMatchObject({ ok: true, inicio: 5, fim: 5, soma: 0 })
  })

  test('ES-05 · instante em microssegundos', () => {
    expect(instanteEmMicros('2026-11-02T10:00:00.123456+00:00') - instanteEmMicros('2026-11-02T10:00:00+00:00')).toBe(123456)
    expect(instanteEmMicros('2026-11-02T10:00:00.5+00:00') - instanteEmMicros('2026-11-02T10:00:00+00:00')).toBe(500000)
    expect(instanteEmMicros('2026-11-02T07:00:00-03:00')).toBe(instanteEmMicros('2026-11-02T10:00:00+00:00'))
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

  test('ES-05 · primeiro grupo no cadastro: a corrente parte de zero, mesmo com movimentos do mesmo instante', () => {
    // estoque inicial (0→40) e transferência (40→28) na mesma transação, na ordem trocada
    const t = '2026-11-03T09:20:00.500000+00:00'
    const l = [mov('b', 40, -12, t), mov('a', 0, 40, t)]
    expect(conferirSaldos(l, { frente: 28, fundo: 0 }, { ateHoje: true, desdeCadastro: true })[0]).toMatchObject({ ok: true, inicio: 0, fim: 28, soma: 28 })
    // o primeiro grupo parte de 40: o erro diz de onde parte
    const so = [mov('b', 40, -12, t)]
    expect(conferirSaldos(so, { frente: 28, fundo: 0 }, { ateHoje: true, desdeCadastro: true })[0]).toMatchObject({
      ok: false,
      inicio: 40,
      erro: 'O primeiro movimento parte de 40, não de zero: falta movimento antes dele',
    })
    // grupo de mesmo instante que não se encadeia nem solto
    const solto = [mov('a', 0, 1, t), mov('b', 7, 1, t)]
    expect(conferirSaldos(solto, { frente: 8, fundo: 0 }, { ateHoje: true, desdeCadastro: true })[0].erro).toMatch(/^Falta movimento na linha do tempo: depois de 0 vem um movimento que parte de 7/)
  })

  test('ES-05 · grupo com mais de 8 movimentos no mesmo instante: a corrente é montada pelos saldos, sem tentar ordens', () => {
    const t = '2026-11-03T09:20:00.123456+00:00'
    // 0→5→4→5→4→3→4→5→6→5→4→5→7 : 12 movimentos, saldos repetidos (várias saídas de 5 e de 4)
    const caminho = [0, 5, 4, 5, 4, 3, 4, 5, 6, 5, 4, 5, 7]
    const certos = caminho.slice(1).map((d, i) => mov(`m${i}`, caminho[i], d - caminho[i], t))
    expect(certos).toHaveLength(12)
    // embaralha de forma fixa: do fim para o começo, com um deslocamento
    const embaralhados = [...certos.slice(5).reverse(), ...certos.slice(0, 5)]
    const c = conferirSaldos(embaralhados, { frente: 7, fundo: 0 }, { ateHoje: true, desdeCadastro: true })[0]
    expect(c).toMatchObject({ ok: true, inicio: 0, fim: 7, soma: 7, movimentos: 12 })
    // sem o 8º movimento (5→6) a corrente não fecha, e a tela diz que falta movimento
    const faltando = embaralhados.filter((m) => m.id !== 'm7')
    expect(conferirSaldos(faltando, { frente: 7, fundo: 0 }, { ateHoje: true, desdeCadastro: true })[0].ok).toBe(false)
  })

  test('ES-05 · encadear: acha o caminho mesmo quando pegar o primeiro saldo igual deixaria movimentos de fora', () => {
    const t = '2026-11-03T09:20:00+00:00'
    const a = mov('a', 5, 1, t) // 5→6 (termina aqui)
    const b = mov('b', 5, -1, t) // 5→4
    const c = mov('c', 4, 1, t) // 4→5
    expect(encadear([a, b, c], 5)?.map((m) => m.id)).toEqual(['b', 'c', 'a'])
    expect(encadear([a, b, c], null)?.map((m) => m.id)).toEqual(['b', 'c', 'a']) // o início é o saldo com saída a mais
    expect(encadear([a, b, c], 4)).toBeNull()
    expect(encadear([], 3)).toEqual([])
    // dois inícios possíveis: não há um caminho só
    expect(encadear([mov('x', 1, 1, t), mov('y', 8, 1, t)], null)).toBeNull()
  })
})
