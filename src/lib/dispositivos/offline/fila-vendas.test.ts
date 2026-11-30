import { IDBFactory } from 'fake-indexeddb'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fecharBancoLocal, lerTodos, LOJA_FILA } from './banco-local'
import { saldoFrenteOffline, salvarCatalogoFrente, lerCatalogoFrente, acharPorCodigo, buscarPorNome, type ProdutoFrente } from './catalogo-frente'
import { _zerarConexao, configurarSonda, estaOnline, marcarFalhaDeRede, sondar, estimarHoraServidor, ehErroDeRede } from './conexao'
import {
  contarVendasNaoEnviadas,
  descartarDaFila,
  drenarFila,
  ErroSemServidor,
  lerFilaVendas,
  reabilitarNaFila,
  registrarVenda,
  useFilaVendas,
  type EnvioVenda,
  type NovaVenda,
} from './fila-vendas'
import { motivoBloqueioOffline, podeOffline, vendaExigeServidor } from './regras'

interface Payload {
  cliente: string
  cpf: string
  total: number
}

const erroRede = () => new TypeError('Failed to fetch')
const erroRegra = () => Object.assign(new Error('Sem estoque na frente: Seda Zomo'), { code: 'P0001' })

function venda(extra: Partial<NovaVenda<Payload>> = {}): NovaVenda<Payload> {
  return {
    loja_id: 'loja-pnz',
    terminal_id: 'terminal-01',
    caixa_id: 'caixa-1',
    tipo: 'dav',
    formas: ['dinheiro'],
    itens: [{ produto_id: 'p-seda', quantidade: 2 }],
    payload: { cliente: 'Mariana Albuquerque', cpf: '123.456.789-09', total: 95 },
    ...extra,
  }
}

/** Servidor falso, idempotente por uuid_local (como a RPC tem de ser). */
function servidorFalso() {
  const vendas = new Map<string, { numero: number; envio: EnvioVenda<Payload> }>()
  let proximo = 482
  let fora = false
  let recusar: string | null = null
  const enviar = vi.fn(async (envio: EnvioVenda<Payload>) => {
    if (fora) throw erroRede()
    if (recusar && envio.payload.cliente === recusar) throw erroRegra()
    const existente = vendas.get(envio.uuid_local)
    if (existente) return { numero: existente.numero, duplicada: true }
    const numero = proximo++
    vendas.set(envio.uuid_local, { numero, envio })
    return { numero, duplicada: false }
  })
  return {
    enviar,
    vendas,
    cair: () => (fora = true),
    voltar: () => (fora = false),
    recusarCliente: (nome: string | null) => (recusar = nome),
  }
}

beforeEach(async () => {
  await fecharBancoLocal()
  globalThis.indexedDB = new IDBFactory()
  _zerarConexao(true)
})
afterEach(async () => {
  await fecharBancoLocal()
})

describe('DV-04 · regras do offline (01-arquitetura.md)', () => {
  it('bloqueia o que exige servidor e deixa vender', () => {
    for (const a of ['vender', 'cancelar_item', 'cancelar_cupom_aberto', 'nova_venda', 'trocar_venda', 'imprimir'] as const) {
      expect(podeOffline(a)).toBe(true)
    }
    for (const a of ['abrir_caixa', 'fechar_caixa', 'cancelar_venda_finalizada', 'troca', 'devolucao', 'venda_prazo', 'credito_cliente'] as const) {
      expect(podeOffline(a)).toBe(false)
      expect(motivoBloqueioOffline(a)).toMatch(/servidor/)
    }
    expect(motivoBloqueioOffline('vender')).toBeNull()
  })

  it('formas que exigem servidor: PRAZO, Crédito do cliente, Crédito de troca', () => {
    expect(vendaExigeServidor(['dinheiro', 'pix'])).toBe(false)
    expect(vendaExigeServidor(['dinheiro', 'PRAZO'])).toBe(true)
    expect(vendaExigeServidor(['Crédito do cliente'.replace(' do ', '_')])).toBe(true)
    expect(vendaExigeServidor(['credito-troca'])).toBe(true)
    expect(vendaExigeServidor(['credito'])).toBe(false) // cartão de crédito
  })
})

describe('DV-04 · fila de vendas offline', () => {
  it('online: envia direto e não deixa nada na fila', async () => {
    const s = servidorFalso()
    const r = await registrarVenda(venda(), s.enviar)
    expect(r).toMatchObject({ enviada: true, resultado: { numero: 482 } })
    expect(s.enviar.mock.calls[0][0].origem_offline).toBe(false)
    expect(await contarVendasNaoEnviadas()).toBe(0)
  })

  it('sem conexão: guarda cifrada (cliente e CPF não ficam legíveis no disco) e não chama o servidor', async () => {
    const s = servidorFalso()
    marcarFalhaDeRede()
    const r = await registrarVenda(venda(), s.enviar)
    expect(r.enviada).toBe(false)
    expect(s.enviar).not.toHaveBeenCalled()

    const crus = await lerTodos<Record<string, unknown>>(LOJA_FILA)
    expect(crus).toHaveLength(1)
    const bruto = JSON.stringify(crus[0], (_, v) => (v instanceof Uint8Array ? Array.from(v) : v))
    expect(bruto).not.toContain('Mariana')
    expect(bruto).not.toContain('123.456.789-09')
    expect(crus[0]).toMatchObject({ uuid_local: r.uuid_local, status: 'pendente', loja_id: 'loja-pnz', terminal_id: 'terminal-01' })

    const [lida] = await lerFilaVendas<Payload>()
    expect(lida.payload.cliente).toBe('Mariana Albuquerque')
    expect(lida.itens).toEqual([{ produto_id: 'p-seda', quantidade: 2 }])
  })

  it('a rede cai no meio do envio: a venda fica na fila e a conexão passa a offline', async () => {
    const s = servidorFalso()
    s.cair()
    const r = await registrarVenda(venda(), s.enviar)
    expect(r.enviada).toBe(false)
    expect(estaOnline()).toBe(false)
    expect(await contarVendasNaoEnviadas()).toBe(1)
  })

  it('erro de regra com o servidor respondendo: não guarda fantasma e devolve o erro', async () => {
    const s = servidorFalso()
    s.recusarCliente('Mariana Albuquerque')
    await expect(registrarVenda(venda(), s.enviar)).rejects.toThrow(/Sem estoque/)
    expect(await contarVendasNaoEnviadas()).toBe(0)
  })

  it('PRAZO / Crédito do cliente sem conexão: recusa, sem guardar', async () => {
    const s = servidorFalso()
    marcarFalhaDeRede()
    await expect(registrarVenda(venda({ formas: ['prazo'] }), s.enviar)).rejects.toThrow(ErroSemServidor)
    await expect(registrarVenda(venda({ formas: ['credito_cliente'] }), s.enviar)).rejects.toThrow('Sem conexão com o servidor')
    expect(await contarVendasNaoEnviadas()).toBe(0)
    expect(s.enviar).not.toHaveBeenCalled()
  })

  it('PRAZO com conexão vai direto; se a rede cai no meio, não entra na fila', async () => {
    const s = servidorFalso()
    expect((await registrarVenda(venda({ formas: ['prazo'] }), s.enviar)).enviada).toBe(true)
    s.cair()
    await expect(registrarVenda(venda({ formas: ['prazo'] }), s.enviar)).rejects.toThrow(ErroSemServidor)
    expect(await contarVendasNaoEnviadas()).toBe(0)
  })

  it('a fila sobe sozinha ao voltar, na ordem em que as vendas aconteceram, com origem_offline', async () => {
    const s = servidorFalso()
    marcarFalhaDeRede()
    const a = await registrarVenda(venda({ payload: { cliente: 'A', cpf: '', total: 10 } }), s.enviar)
    await new Promise((r) => setTimeout(r, 5))
    const b = await registrarVenda(venda({ payload: { cliente: 'B', cpf: '', total: 20 } }), s.enviar)
    expect(await contarVendasNaoEnviadas()).toBe(2)

    configurarSonda(async () => ({ online: true }))
    expect(await sondar()).toBe(true)
    const r = await drenarFila(s.enviar)
    expect(r).toMatchObject({ enviadas: 2, falharam: 0, bloqueadas: 0 })
    expect(s.enviar.mock.calls.map((c) => c[0].payload.cliente)).toEqual(['A', 'B'])
    expect(s.enviar.mock.calls.every((c) => c[0].origem_offline)).toBe(true)
    expect(r.resultados.map((x) => x.uuid_local)).toEqual([a.uuid_local, b.uuid_local])
    expect(await contarVendasNaoEnviadas()).toBe(0)
  })

  it('reenvio é idempotente: a mesma uuid_local não cria venda nova', async () => {
    const s = servidorFalso()
    const primeira = await registrarVenda(venda({ uuid_local: 'uuid-fixo' }), s.enviar)
    const segunda = await registrarVenda(venda({ uuid_local: 'uuid-fixo' }), s.enviar)
    expect(primeira).toMatchObject({ resultado: { numero: 482, duplicada: false } })
    expect(segunda).toMatchObject({ resultado: { numero: 482, duplicada: true } })
    expect(s.vendas.size).toBe(1)
  })

  it('resposta perdida: o servidor gravou, a fila reenvia e recebe a mesma venda', async () => {
    const s = servidorFalso()
    let perderResposta = true
    const enviar = vi.fn(async (e: EnvioVenda<Payload>) => {
      const r = await s.enviar(e)
      if (perderResposta) {
        perderResposta = false
        throw erroRede() // gravou no servidor, mas a resposta não chegou
      }
      return r
    })
    expect((await registrarVenda(venda(), enviar)).enviada).toBe(false)
    expect(await contarVendasNaoEnviadas()).toBe(1)
    const r = await drenarFila(enviar)
    expect(r.enviadas).toBe(1)
    expect(r.resultados[0].resultado).toMatchObject({ duplicada: true })
    expect(s.vendas.size).toBe(1)
  })

  it('a rede cai de novo no meio da drenagem: para e mantém o resto', async () => {
    const s = servidorFalso()
    marcarFalhaDeRede()
    for (const c of ['A', 'B', 'C']) {
      await registrarVenda(venda({ payload: { cliente: c, cpf: '', total: 1 } }), s.enviar)
      await new Promise((r) => setTimeout(r, 2))
    }
    let n = 0
    const enviar = vi.fn(async (e: EnvioVenda<Payload>) => {
      if (++n === 2) throw erroRede()
      return s.enviar(e)
    })
    const r = await drenarFila(enviar)
    expect(r).toMatchObject({ enviadas: 1, falharam: 1 })
    expect(enviar).toHaveBeenCalledTimes(2)
    expect((await lerFilaVendas<Payload>()).map((v) => v.payload.cliente)).toEqual(['B', 'C'])
  })

  it('venda feita sem conexão e recusada depois fica bloqueada com o motivo; reabilitar e descartar', async () => {
    const s = servidorFalso()
    marcarFalhaDeRede()
    const { uuid_local } = await registrarVenda(venda(), s.enviar)
    s.recusarCliente('Mariana Albuquerque')
    const r = await drenarFila(s.enviar)
    expect(r).toMatchObject({ enviadas: 0, bloqueadas: 1 })
    const [bloqueada] = await lerFilaVendas()
    expect(bloqueada).toMatchObject({ status: 'bloqueada', tentativas: 1, ultimo_erro: 'Sem estoque na frente: Seda Zomo' })

    // bloqueada não é tentada de novo sozinha
    expect((await drenarFila(s.enviar)).bloqueadas).toBe(1)
    expect(s.enviar).toHaveBeenCalledTimes(1)

    s.recusarCliente(null)
    expect(await reabilitarNaFila(uuid_local)).toBe(true)
    expect((await drenarFila(s.enviar)).enviadas).toBe(1)

    marcarFalhaDeRede()
    const outra = await registrarVenda(venda(), s.enviar)
    await descartarDaFila(outra.uuid_local)
    expect(await contarVendasNaoEnviadas()).toBe(0)
  })

  it('duas drenagens ao mesmo tempo não enviam a mesma venda duas vezes', async () => {
    const s = servidorFalso()
    marcarFalhaDeRede()
    await registrarVenda(venda(), s.enviar)
    const [r1, r2] = await Promise.all([drenarFila(s.enviar), drenarFila(s.enviar)])
    expect(r1).toBe(r2)
    expect(s.enviar).toHaveBeenCalledTimes(1)
  })

  it('a fila sobrevive a fechar e abrir o banco (navegador fechado no meio)', async () => {
    const s = servidorFalso()
    marcarFalhaDeRede()
    await registrarVenda(venda(), s.enviar)
    await fecharBancoLocal() // a chave em memória também é esquecida
    const [v] = await lerFilaVendas<Payload>()
    expect(v.payload.cpf).toBe('123.456.789-09')
  })

  it('useFilaVendas: drena sozinha quando a conexão volta e avisa quem enviou', async () => {
    const s = servidorFalso()
    marcarFalhaDeRede()
    await registrarVenda(venda(), s.enviar)
    const aoEnviar = vi.fn()
    const { result, rerender } = renderHook(({ online }) => useFilaVendas({ online, enviar: s.enviar, aoEnviar }), {
      initialProps: { online: false },
    })
    await waitFor(() => expect(result.current.pendentes).toBe(1))
    expect(s.enviar).not.toHaveBeenCalled()

    rerender({ online: true })
    await waitFor(() => expect(result.current.pendentes).toBe(0))
    expect(s.enviar).toHaveBeenCalledTimes(1)
    expect(aoEnviar).toHaveBeenCalledWith(expect.objectContaining({ enviadas: 1 }))
    await act(async () => {
      await result.current.recarregar()
    })
    expect(result.current.itens).toEqual([])
  })
})

describe('DV-04 · espelho da frente de loja', () => {
  const produtos: ProdutoFrente[] = [
    { id: 'p-seda', codigo: '006264', gtin: '7891234567895', nome: 'Seda Zomo King Size Brown', preco: 5, unidade: 'UN', estoque_frente: 3, ativo: true },
    { id: 'p-ess', codigo: '005514', gtin: null, nome: 'Essência Zomo Love 66 50 g', preco: 18, unidade: 'UN', estoque_frente: 1, ativo: true },
    { id: 'p-old', codigo: '000001', gtin: '7890000000017', nome: 'Antigo Zomo', preco: 1, unidade: 'UN', estoque_frente: 9, ativo: false },
  ]

  it('guarda e lê o espelho da loja', async () => {
    await salvarCatalogoFrente('loja-pnz', produtos)
    const c = await lerCatalogoFrente('loja-pnz')
    expect(c?.produtos).toHaveLength(3)
    expect(c?.sincronizado_em).toMatch(/^\d{4}-/)
    expect(await lerCatalogoFrente('loja-lem')).toBeNull()
  })

  it('vende só da frente do último sincronismo menos o que já foi vendido offline', async () => {
    const s = servidorFalso()
    marcarFalhaDeRede()
    await registrarVenda(venda({ itens: [{ produto_id: 'p-seda', quantidade: 2 }] }), s.enviar)
    const fila = await lerFilaVendas()
    expect(saldoFrenteOffline(produtos[0], fila)).toBe(1)
    await registrarVenda(venda({ itens: [{ produto_id: 'p-seda', quantidade: 2 }] }), s.enviar)
    expect(saldoFrenteOffline(produtos[0], await lerFilaVendas())).toBe(0) // nunca negativo
    expect(saldoFrenteOffline(produtos[1], await lerFilaVendas())).toBe(1)
  })

  it('acha pelo código de barras ou pelo cadastro sem zeros; inativo não aparece', () => {
    expect(acharPorCodigo(produtos, '7891234567895')?.id).toBe('p-seda')
    expect(acharPorCodigo(produtos, '6264')?.id).toBe('p-seda')
    expect(acharPorCodigo(produtos, '006264')?.id).toBe('p-seda')
    expect(acharPorCodigo(produtos, '7890000000017')).toBeNull()
    expect(acharPorCodigo(produtos, '1')).toBeNull()
    expect(buscarPorNome(produtos, 'essencia zomo').map((p) => p.id)).toEqual(['p-ess'])
    expect(buscarPorNome(produtos, 'zomo').map((p) => p.id)).toEqual(['p-ess', 'p-seda'])
  })
})

describe('DV-04 · conexão', () => {
  it('erro de rede × erro de regra', () => {
    expect(ehErroDeRede(new TypeError('Failed to fetch'))).toBe(true)
    expect(ehErroDeRede({ message: 'FetchError: fetch failed' })).toBe(true)
    expect(ehErroDeRede({ message: 'x', status: 503 })).toBe(true)
    expect(ehErroDeRede({ message: 'Sem estoque na frente', code: 'P0001' })).toBe(false)
    expect(ehErroDeRede(null)).toBe(false)
  })

  it('a sonda decide a situação e acerta a hora do servidor estimada', async () => {
    configurarSonda(async () => ({ online: true, horaServidor: new Date(Date.now() + 3_600_000).toISOString() }))
    expect(await sondar()).toBe(true)
    const estimada = estimarHoraServidor()!
    expect(Math.abs(estimada.getTime() - Date.now() - 3_600_000)).toBeLessThan(2000)
    configurarSonda(async () => {
      throw erroRede()
    })
    expect(await sondar()).toBe(false)
    expect(estaOnline()).toBe(false)
  })
})
