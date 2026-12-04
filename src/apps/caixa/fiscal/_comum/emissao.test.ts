// A emissão da NFC-e pelo caixa (N02 e N08): quem diz "autorizada" é o banco, uma chamada por nota, nunca reemite nota com chave.
import { describe, expect, test, vi } from 'vitest'
import { COM_CHAVE, DIVERGENCIA, SEM_LEITURA, desfechoDaEmissao, emitirNfce, emitindoAgora, type DepsEmissao, type NotaEmitida, type RespostaEmissao } from './emissao'
import { NFCE_ID, NOTA_AUTORIZADA, NOTA_CONTINGENCIA, NOTA_PENDENTE, NOTA_PENDENTE_COM_CHAVE, NOTA_REJEITADA } from '../N02/exemplo'

vi.mock('@/lib/supabase/cliente', () => ({ supabase: {} }))

/** Dublês: a nota "do banco" muda conforme o teste. `leituras` devolve uma por chamada (a última se repete). */
function deps(leituras: (NotaEmitida | Error)[], emitir: DepsEmissao['emitir'], extra: Partial<DepsEmissao> = {}) {
  let i = 0
  const lerNota = vi.fn(async () => {
    const l = leituras[Math.min(i++, leituras.length - 1)]
    if (l instanceof Error) throw l
    return structuredClone(l)
  })
  return { lerNota, emitir: vi.fn(emitir), esperar: async () => undefined, tempoDaFuncaoMs: 5_000, esperasDaLeitura: [1, 1], ...extra } satisfies DepsEmissao
}

describe('FS-01 · resposta da função fiscal-emitir', () => {
  test('autorizada e contingência são "emitida"; o resto a N07 assume, com o motivo', () => {
    expect(desfechoDaEmissao({ status: 200, situacao: 'autorizada' })).toEqual({ tipo: 'emitida', situacao: 'autorizada' })
    expect(desfechoDaEmissao({ status: 200, situacao: 'contingencia' })).toEqual({ tipo: 'emitida', situacao: 'contingencia' })
    expect(desfechoDaEmissao({ status: 200, situacao: 'rejeitada' })).toEqual({ tipo: 'rejeicao' })
    expect(desfechoDaEmissao({ status: 422, codigo: 'cadastro', erros: ['item 5: NCM'] })).toEqual({ tipo: 'rejeicao', erros: ['item 5: NCM'] })
    expect(desfechoDaEmissao({ status: 504, situacao: 'sem_resposta' })).toEqual({ tipo: 'rejeicao' })
    expect(desfechoDaEmissao({ status: 422, codigo: 'sem_certificado', erro: 'emissão bloqueada', erros: ['certificado A1 não cadastrado: HOST › Fiscal'] })).toEqual({
      tipo: 'rejeicao',
      mensagem: 'emissão bloqueada: certificado A1 não cadastrado: HOST › Fiscal',
    })
    expect(desfechoDaEmissao({ status: 403, erro: 'Você não tem permissão para esta função' })).toEqual({ tipo: 'rejeicao', mensagem: 'Você não tem permissão para esta função' })
    expect(desfechoDaEmissao({ status: 502 })).toEqual({ tipo: 'rejeicao', mensagem: 'Serviço fiscal indisponível. Tente de novo' })
  })
})

describe('FS-01 · emitirNfce: o banco diz o que aconteceu', () => {
  test('nota pendente sem chave: chama a função uma vez e, com o banco dizendo autorizada, é emitida', async () => {
    const d = deps([NOTA_PENDENTE, NOTA_AUTORIZADA], async () => ({ status: 200, situacao: 'autorizada', chave: NOTA_AUTORIZADA.chave }))
    const r = await emitirNfce(NFCE_ID, d)
    expect(d.emitir).toHaveBeenCalledTimes(1)
    expect(d.emitir).toHaveBeenCalledWith(NFCE_ID)
    expect(r.tipo).toBe('emitida')
    expect(r.nota?.situacao).toBe('autorizada')
    expect(r.nota?.protocolo).toBe('126260019482317')
  })

  test('FS-06 · contingência: o banco diz contingência, a nota é emitida (DANFE em contingência)', async () => {
    const d = deps([NOTA_PENDENTE, NOTA_CONTINGENCIA], async () => ({ status: 200, situacao: 'contingencia' }))
    const r = await emitirNfce(NFCE_ID, d)
    expect(r.tipo).toBe('emitida')
    expect(r.nota?.situacao).toBe('contingencia')
  })

  test('a função diz "autorizada" mas o banco ainda diz pendente: não afirma, abre a N07 mandando consultar', async () => {
    const d = deps([NOTA_PENDENTE], async () => ({ status: 200, situacao: 'autorizada' }))
    const r = await emitirNfce(NFCE_ID, d)
    expect(r).toMatchObject({ tipo: 'rejeicao', mensagem: DIVERGENCIA })
  })

  test('resposta perdida (queda de rede) mas o banco já tem a nota autorizada: é emitida, sem reemitir', async () => {
    const d = deps([NOTA_PENDENTE, NOTA_AUTORIZADA], async () => ({ status: 0, erro: 'Serviço fiscal indisponível' }))
    const r = await emitirNfce(NFCE_ID, d)
    expect(r.tipo).toBe('emitida')
    expect(d.emitir).toHaveBeenCalledTimes(1)
  })

  test('sem resposta da função e o banco pendente com chave: a N07 assume (consultar antes de emitir de novo)', async () => {
    const d = deps([NOTA_PENDENTE, NOTA_PENDENTE_COM_CHAVE], async () => ({ status: 504, situacao: 'sem_resposta', chave: NOTA_PENDENTE_COM_CHAVE.chave }))
    const r = await emitirNfce(NFCE_ID, d)
    expect(r.tipo).toBe('rejeicao')
    expect(r.tipo === 'rejeicao' && r.nota?.chave).toBe(NOTA_PENDENTE_COM_CHAVE.chave)
  })

  test('a função não responde no tempo: não afirma nada, relê o banco e a N07 assume', async () => {
    const d = deps([NOTA_PENDENTE, NOTA_PENDENTE_COM_CHAVE], () => new Promise(() => undefined), { tempoDaFuncaoMs: 20 })
    const r = await emitirNfce(NFCE_ID, d)
    expect(r.tipo).toBe('rejeicao')
    expect(r.tipo === 'rejeicao' && r.mensagem).toContain('não respondeu a tempo')
  })

  test('recusa de cadastro (422): a lista do serviço fiscal vai para a N07', async () => {
    const d = deps([NOTA_PENDENTE, NOTA_REJEITADA], async () => ({ status: 422, codigo: 'cadastro', erro: 'NFC-e recusada antes da SEFAZ', erros: ['item 5 (Piteira): NCM com 8 dígitos é obrigatório'] }))
    const r = await emitirNfce(NFCE_ID, d)
    expect(r).toMatchObject({ tipo: 'rejeicao', erros: ['item 5 (Piteira): NCM com 8 dígitos é obrigatório'] })
  })

  test('sem certificado, transmissão desligada, 403 e 502: a N07 abre com o motivo, nunca a venda presa sem caminho', async () => {
    const casos: [RespostaEmissao, string][] = [
      [{ status: 422, codigo: 'sem_certificado', erro: 'emissão bloqueada', erros: ['certificado A1 não cadastrado'] }, 'certificado A1 não cadastrado'],
      [{ status: 422, codigo: 'transmissao_desligada', erro: 'NFC-e recusada antes da SEFAZ', erros: ['transmissão à SEFAZ desligada neste serviço'] }, 'desligada'],
      [{ status: 403, erro: 'Você não tem permissão para esta função' }, 'permissão'],
      [{ status: 502, erro: 'falha no serviço fiscal' }, 'falha no serviço fiscal'],
    ]
    for (const [resposta, trecho] of casos) {
      const d = deps([NOTA_PENDENTE, NOTA_PENDENTE], async () => resposta)
      const r = await emitirNfce(NFCE_ID, d)
      expect(r.tipo).toBe('rejeicao')
      expect(r.tipo === 'rejeicao' && r.mensagem).toContain(trecho)
    }
  })

  test('P15 · nota pendente COM chave nunca é reemitida daqui: a N07 pede a consulta primeiro', async () => {
    const d = deps([NOTA_PENDENTE_COM_CHAVE], async () => ({ status: 200, situacao: 'autorizada' }))
    const r = await emitirNfce(NFCE_ID, d)
    expect(d.emitir).not.toHaveBeenCalled()
    expect(r).toMatchObject({ tipo: 'rejeicao', mensagem: COM_CHAVE })
  })

  test('nota que já está autorizada, em contingência, rejeitada, denegada ou cancelada não chama a função', async () => {
    for (const [nota, tipo] of [
      [NOTA_AUTORIZADA, 'emitida'],
      [NOTA_CONTINGENCIA, 'emitida'],
      [NOTA_REJEITADA, 'rejeicao'],
      [{ ...NOTA_REJEITADA, situacao: 'denegada' }, 'rejeicao'],
      [{ ...NOTA_AUTORIZADA, situacao: 'cancelada' }, 'encerrada'],
    ] as [NotaEmitida, string][]) {
      const d = deps([nota], async () => ({ status: 200, situacao: 'autorizada' }))
      expect((await emitirNfce(NFCE_ID, d)).tipo).toBe(tipo)
      expect(d.emitir).not.toHaveBeenCalled()
    }
  })

  test('sem conseguir ler a nota antes: não emite (pode já ter chave) e manda consultar', async () => {
    const d = deps([new Error('rede')], async () => ({ status: 200, situacao: 'autorizada' }))
    const r = await emitirNfce(NFCE_ID, d)
    expect(d.emitir).not.toHaveBeenCalled()
    expect(r).toEqual({ tipo: 'rejeicao', nota: null, mensagem: SEM_LEITURA })
    expect(d.lerNota).toHaveBeenCalledTimes(3) // a primeira e duas tentativas
  })

  test('sem conseguir ler a nota depois: mesmo com a função dizendo autorizada, não afirma', async () => {
    const d = deps([NOTA_PENDENTE, new Error('rede')], async () => ({ status: 200, situacao: 'autorizada' }))
    const r = await emitirNfce(NFCE_ID, d)
    expect(r).toEqual({ tipo: 'rejeicao', nota: null, mensagem: SEM_LEITURA })
  })

  test('uma leitura que falha de passagem não derruba: tenta de novo e segue', async () => {
    const d = deps([NOTA_PENDENTE, new Error('rede'), NOTA_AUTORIZADA], async () => ({ status: 200, situacao: 'autorizada' }))
    // as leituras usam a lista em ordem: pendente (antes), erro, autorizada (a repetição da leitura de depois)
    expect((await emitirNfce(NFCE_ID, d)).tipo).toBe('emitida')
  })

  test('trava síncrona: duas janelas pedindo a mesma nota ao mesmo tempo chamam a função uma vez só', async () => {
    let solta: (r: { status: number; situacao: string }) => void = () => undefined
    const d = deps([NOTA_PENDENTE, NOTA_AUTORIZADA], () => new Promise((r) => (solta = r)))
    const a = emitirNfce(NFCE_ID, d)
    const b = emitirNfce(NFCE_ID, d)
    expect(emitindoAgora(NFCE_ID)).toBe(true)
    await vi.waitFor(() => expect(d.emitir).toHaveBeenCalledTimes(1))
    solta({ status: 200, situacao: 'autorizada' })
    expect((await a).tipo).toBe('emitida')
    expect((await b).tipo).toBe('emitida')
    expect(d.emitir).toHaveBeenCalledTimes(1)
    expect(emitindoAgora(NFCE_ID)).toBe(false)
  })
})
