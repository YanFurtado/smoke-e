// Fila de vendas offline. Trazido de erp-system/src/lib/offline/fila-vendas.ts.
//
// A venda offline não é rascunho: é um fato que já aconteceu no balcão. Por
// isso ela entra na fila ANTES de qualquer tentativa de envio e só sai quando o
// servidor confirma. Se o navegador fechar no meio, ela continua lá.
//
// O reenvio é seguro porque a chave de idempotência (uuid_local) nasce no
// caixa: o servidor devolve a mesma venda em vez de criar outra. É o que deixa
// reenviar sem medo quando não se sabe se a primeira tentativa chegou.
//
// Diferenças do erp-system:
// - o envio é injetado (`enviar`), sem RPC fixa: a RPC é do contrato do pdv-banco;
// - venda com PRAZO, Crédito do cliente ou Crédito de troca nunca entra na
//   fila (01-arquitetura.md): sem servidor, ela é recusada;
// - os itens ficam guardados (cifrados) para baixar do espelho da frente;
// - a drenagem segue a ordem em que as vendas aconteceram e não roda duas vezes.

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  apagarRegistro,
  cifrarLocal,
  decifrarLocal,
  ehCifrado,
  gravarRegistro,
  lerRegistro,
  lerTodos,
  LOJA_FILA,
} from './banco-local'
import type { Cifrado } from './cifra'
import { ehErroDeRede, estaOnline, estimarHoraServidor, marcarFalhaDeRede, marcarSucessoDeRede, TEXTO_CONEXAO } from './conexao'
import { vendaExigeServidor } from './regras'

export interface ItemEstoque {
  produto_id: string
  quantidade: number
}

export interface NovaVenda<P> {
  /** Mantenha o mesmo uuid enquanto a venda está na tela: o reenvio não duplica. */
  uuid_local?: string
  loja_id: string
  terminal_id: string
  caixa_id: string
  tipo: 'dav' | 'nfce'
  /** Tipos das formas de pagamento usadas ('dinheiro', 'pix', 'prazo', 'credito_cliente'…). */
  formas: string[]
  /** Itens vendidos, para descontar do espelho da frente enquanto a venda não sobe. */
  itens: ItemEstoque[]
  /** Dados que vão para a RPC, no formato do contrato do pdv-banco. */
  payload: P
}

export type SituacaoNaFila = 'pendente' | 'bloqueada'

export interface VendaNaFila<P = unknown> {
  uuid_local: string
  loja_id: string
  terminal_id: string
  caixa_id: string
  tipo: 'dav' | 'nfce'
  /** Relógio do aparelho. Só ordena a fila: o servidor grava a própria hora ao receber. */
  criada_em_local: string
  /** Hora do servidor estimada no momento da venda (última sonda), quando havia. */
  hora_servidor_estimada: string | null
  payload: P
  itens: ItemEstoque[]
  tentativas: number
  ultimo_erro: string | null
  /** 'pendente' volta a ser tentada sozinha; 'bloqueada' espera decisão de alguém. */
  status: SituacaoNaFila
}

/** O que a fila manda para a RPC. */
export interface EnvioVenda<P> {
  uuid_local: string
  /** true quando a venda foi feita sem conexão (o servidor aceita saldo da frente negativo). */
  origem_offline: boolean
  criada_em_local: string
  hora_servidor_estimada: string | null
  payload: P
}

export type EnviarVenda<P, R> = (envio: EnvioVenda<P>) => Promise<R>

export type ResultadoRegistro<R> =
  | { enviada: true; uuid_local: string; resultado: R }
  | { enviada: false; uuid_local: string }

export class ErroSemServidor extends Error {
  readonly codigo = 'exige_servidor'
  constructor(mensagem = TEXTO_CONEXAO.offline) {
    super(mensagem)
    this.name = 'ErroSemServidor'
  }
}

interface Registro {
  uuid_local: string
  loja_id: string
  terminal_id: string
  caixa_id: string
  tipo: 'dav' | 'nfce'
  criada_em_local: string
  hora_servidor_estimada: string | null
  tentativas: number
  ultimo_erro: string | null
  status: SituacaoNaFila
  /**
   * payload e itens cifrados (cliente, CPF, valores). Os campos de controle
   * ficam claros. Sem WebCrypto (página fora de HTTPS) a venda é guardada em
   * claro: perder a venda seria pior.
   */
  conteudo: Cifrado | { __claro: true; valor: { payload: unknown; itens: ItemEstoque[] } }
}

export function novoUuid(): string {
  const c: Crypto = globalThis.crypto
  if (typeof c.randomUUID === 'function') return c.randomUUID()
  // navegador sem randomUUID (http em rede local)
  const b = c.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x: number) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

const mensagemDe = (e: unknown) => (e as { message?: string })?.message ?? String(e)

async function gravar<P>(v: VendaNaFila<P>) {
  const { payload, itens, ...controle } = v
  const semCifra = typeof globalThis.crypto?.subtle === 'undefined'
  const conteudo: Registro['conteudo'] = semCifra
    ? { __claro: true, valor: { payload, itens } }
    : await cifrarLocal({ payload, itens })
  const registro: Registro = { ...controle, conteudo }
  await gravarRegistro(LOJA_FILA, registro)
}

async function abrirRegistro<P>(r: Registro): Promise<VendaNaFila<P>> {
  const { conteudo, ...controle } = r
  if (conteudo && '__claro' in conteudo && conteudo.__claro) {
    return { ...controle, payload: conteudo.valor.payload as P, itens: conteudo.valor.itens }
  }
  if (!ehCifrado(conteudo)) {
    return { ...controle, payload: null as P, itens: [], status: 'bloqueada', ultimo_erro: 'Registro sem conteúdo' }
  }
  try {
    const { payload, itens } = await decifrarLocal<{ payload: P; itens: ItemEstoque[] }>(conteudo)
    return { ...controle, payload, itens }
  } catch {
    // Chave perdida (perfil limpo pela metade): melhor aparecer bloqueada com
    // motivo do que sumir em silêncio.
    return { ...controle, payload: null as P, itens: [], status: 'bloqueada', ultimo_erro: 'Venda cifrada ilegível neste aparelho' }
  }
}

/** Vendas guardadas neste aparelho que ainda não chegaram ao servidor, na ordem em que aconteceram. */
export async function lerFilaVendas<P = unknown>(): Promise<VendaNaFila<P>[]> {
  const brutos = await lerTodos<Registro>(LOJA_FILA)
  const abertos = await Promise.all(brutos.map((r) => abrirRegistro<P>(r)))
  return abertos.sort((a, b) => a.criada_em_local.localeCompare(b.criada_em_local))
}

export async function contarVendasNaoEnviadas(): Promise<number> {
  try {
    return (await lerTodos<Registro>(LOJA_FILA)).length
  } catch {
    return 0
  }
}

/**
 * Registra a venda. Online, vai direto; sem conexão (ou se a rede cair no meio),
 * fica na fila e sobe sozinha depois. Nos dois casos a venda existe para o
 * caixa: o retorno diz só onde ela está.
 *
 * Venda com PRAZO, Crédito do cliente ou Crédito de troca não entra na fila:
 * sem servidor, lança `ErroSemServidor` e a venda continua na tela.
 * Erro de regra do servidor (estoque, pagamento) também volta como exceção e a
 * venda não fica guardada: o operador corrige e confirma de novo.
 */
export async function registrarVenda<P, R>(venda: NovaVenda<P>, enviar: EnviarVenda<P, R>): Promise<ResultadoRegistro<R>> {
  const uuid_local = venda.uuid_local ?? novoUuid()
  const criada_em_local = new Date().toISOString()
  const hora = estimarHoraServidor()
  const envio: EnvioVenda<P> = {
    uuid_local,
    origem_offline: false,
    criada_em_local,
    hora_servidor_estimada: hora ? hora.toISOString() : null,
    payload: venda.payload,
  }

  if (vendaExigeServidor(venda.formas)) {
    if (!estaOnline()) throw new ErroSemServidor()
    try {
      const resultado = await enviar(envio)
      marcarSucessoDeRede()
      return { enviada: true, uuid_local, resultado }
    } catch (e) {
      if (ehErroDeRede(e)) {
        marcarFalhaDeRede()
        throw new ErroSemServidor()
      }
      throw e
    }
  }

  // Entra na fila primeiro. Se o envio der certo, sai logo em seguida: custa uma
  // escrita local e garante que nunca há um momento em que a venda não está em lugar nenhum.
  await gravar<P>({
    uuid_local,
    loja_id: venda.loja_id,
    terminal_id: venda.terminal_id,
    caixa_id: venda.caixa_id,
    tipo: venda.tipo,
    criada_em_local,
    hora_servidor_estimada: envio.hora_servidor_estimada,
    payload: venda.payload,
    itens: venda.itens,
    tentativas: 0,
    ultimo_erro: null,
    status: 'pendente',
  })

  if (!estaOnline()) return { enviada: false, uuid_local }

  try {
    const resultado = await enviar(envio)
    marcarSucessoDeRede()
    await apagarRegistro(LOJA_FILA, uuid_local)
    return { enviada: true, uuid_local, resultado }
  } catch (e) {
    if (ehErroDeRede(e)) {
      marcarFalhaDeRede()
      return { enviada: false, uuid_local }
    }
    // Erro de regra com o servidor respondendo: a venda NÃO aconteceu e o
    // operador está vendo o erro. Guardar cópia "recusada" criaria fantasmas
    // (no erp-system a loja ficou com vendas recusadas de tentativas já
    // refeitas). Recusada na fila só fica a venda feita sem internet.
    await apagarRegistro(LOJA_FILA, uuid_local)
    throw e
  }
}

export interface ResumoDrenagem<R = unknown> {
  enviadas: number
  falharam: number
  bloqueadas: number
  resultados: Array<{ uuid_local: string; resultado: R }>
}

let drenagemEmCurso: Promise<ResumoDrenagem> | null = null

/** Tenta enviar tudo o que está pendente, na ordem em que as vendas aconteceram. Não roda duas ao mesmo tempo. */
export function drenarFila<P, R>(enviar: EnviarVenda<P, R>): Promise<ResumoDrenagem<R>> {
  if (drenagemEmCurso) return drenagemEmCurso as Promise<ResumoDrenagem<R>>
  const p = (async (): Promise<ResumoDrenagem<R>> => {
    const resumo: ResumoDrenagem<R> = { enviadas: 0, falharam: 0, bloqueadas: 0, resultados: [] }
    for (const item of await lerFilaVendas<P>()) {
      if (item.status === 'bloqueada') {
        resumo.bloqueadas++
        continue
      }
      try {
        // origem_offline = true: a mercadoria saiu quando não havia como conferir no servidor.
        const resultado = await enviar({
          uuid_local: item.uuid_local,
          origem_offline: true,
          criada_em_local: item.criada_em_local,
          hora_servidor_estimada: item.hora_servidor_estimada,
          payload: item.payload,
        })
        marcarSucessoDeRede()
        await apagarRegistro(LOJA_FILA, item.uuid_local)
        resumo.enviadas++
        resumo.resultados.push({ uuid_local: item.uuid_local, resultado })
      } catch (e) {
        if (ehErroDeRede(e)) {
          marcarFalhaDeRede()
          resumo.falharam++
          break // a rede caiu de novo: parar em vez de queimar a fila inteira
        }
        await gravar<P>({ ...item, tentativas: item.tentativas + 1, status: 'bloqueada', ultimo_erro: mensagemDe(e) })
        resumo.bloqueadas++
      }
    }
    return resumo
  })()
  drenagemEmCurso = p as Promise<ResumoDrenagem>
  p.finally(() => {
    drenagemEmCurso = null
  }).catch(() => undefined)
  return p
}

/**
 * Desiste de uma venda travada: some da fila e não volta. Ação de supervisor
 * (a tela deve pedir a senha antes, com conexão).
 */
export async function descartarDaFila(uuid_local: string) {
  await apagarRegistro(LOJA_FILA, uuid_local)
}

/** Volta uma venda bloqueada para pendente depois que a causa foi corrigida. */
export async function reabilitarNaFila(uuid_local: string): Promise<boolean> {
  const bruto = await lerRegistro<Registro>(LOJA_FILA, uuid_local)
  if (!bruto) return false
  const item = await abrirRegistro(bruto)
  if (item.ultimo_erro === 'Venda cifrada ilegível neste aparelho') return false
  await gravar({ ...item, status: 'pendente', ultimo_erro: null })
  return true
}

/**
 * Estado da fila para a tela, com drenagem automática quando a conexão volta
 * (esperar o operador lembrar de apertar um botão é como as vendas se perdem).
 */
export function useFilaVendas<P, R>(opcoes: {
  online: boolean
  enviar: EnviarVenda<P, R>
  /** Chamado depois de cada drenagem com envio: releia caixa e estoque. */
  aoEnviar?: (resumo: ResumoDrenagem<R>) => void
}) {
  const { online } = opcoes
  const enviarRef = useRef(opcoes.enviar)
  enviarRef.current = opcoes.enviar
  const aoEnviarRef = useRef(opcoes.aoEnviar)
  aoEnviarRef.current = opcoes.aoEnviar
  const [itens, setItens] = useState<VendaNaFila<P>[]>([])
  const [drenando, setDrenando] = useState(false)

  const recarregar = useCallback(async () => {
    try {
      setItens(await lerFilaVendas<P>())
    } catch {
      setItens([])
    }
  }, [])

  useEffect(() => {
    void recarregar()
  }, [recarregar])

  const drenar = useCallback(async () => {
    setDrenando(true)
    try {
      const r = await drenarFila<P, R>((envio) => enviarRef.current(envio))
      await recarregar()
      if (r.enviadas > 0) aoEnviarRef.current?.(r)
      return r
    } finally {
      setDrenando(false)
    }
  }, [recarregar])

  useEffect(() => {
    if (!online) return
    let cancelado = false
    void (async () => {
      const fila = await lerFilaVendas<P>().catch(() => [])
      if (cancelado || fila.every((i) => i.status === 'bloqueada')) return
      await drenar()
    })()
    return () => {
      cancelado = true
    }
  }, [online, drenar])

  return {
    itens,
    pendentes: itens.filter((i) => i.status === 'pendente').length,
    bloqueadas: itens.filter((i) => i.status === 'bloqueada').length,
    drenando,
    drenar,
    recarregar,
  }
}
