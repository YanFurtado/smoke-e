/*
  Leituras da área do colaborador, com a sessão do PIN. Um cache pequeno em memória (por token e por chave) para
  as telas não repetirem a mesma chamada: a moldura da área (Casca) e a C02 pedem o início, a C02 e a C05
  pedem o estoque, e assim por diante. Vale 30 s; depois de uma ação (avançar pedido, marcar tarefa) a tela
  chama `invalidar(...)` e quem está na tela busca de novo, mostrando o que já tinha enquanto isso.

  Tudo que sai daqui vem do servidor (valores, situações, datas). Erro de sessão derruba a sessão local.
  `limparCache()` é para a saída do colaborador e para os testes.
*/
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { colaboradorComissoes, colaboradorEstoque, colaboradorInicio, colaboradorPedidos, ErroRpc } from '@/lib/rpc'
import type { ColaboradorComissoes, ColaboradorInicio, PedidoSite } from '@/lib/rpc'
import { sincronizarRelogio } from './formato'
import { tratarErroDeSessao, useSessaoColaborador } from './sessao'

interface Entrada {
  dados?: unknown
  erro?: Error
  /** Quando chegou (ms). 0 = velho, busca de novo. */
  em?: number
  voando?: Promise<void>
}

const cache = new Map<string, Entrada>()
const ouvintes = new Set<() => void>()
let versao = 0

function notificar() {
  versao++
  ouvintes.forEach((f) => f())
}
const assinar = (f: () => void) => {
  ouvintes.add(f)
  return () => {
    ouvintes.delete(f)
  }
}
const lerVersao = () => versao

export const VALIDADE_MS = 30_000

function iniciar(k: string, token: string, buscar: (token: string) => Promise<unknown>): Promise<void> {
  const atual = cache.get(k)
  if (atual?.voando) return atual.voando
  let fim!: () => void
  const voando = new Promise<void>((r) => (fim = r))
  cache.set(k, { ...atual, voando })
  notificar()
  Promise.resolve()
    .then(() => buscar(token))
    .then(
      (d) => void cache.set(k, { dados: d, em: Date.now() }),
      (e: unknown) => {
        const erro = tratarErroDeSessao(e instanceof Error ? e : new Error(String(e)))
        cache.set(k, { dados: cache.get(k)?.dados, erro, em: Date.now() })
      },
    )
    .finally(() => {
      fim()
      notificar()
    })
  return voando
}

export interface Carregado<T> {
  dados: T | undefined
  /** Última falha da busca (os dados antigos, se houver, continuam em `dados`). */
  erro: Error | undefined
  /** Primeira busca em andamento (ainda sem nada para mostrar). */
  carregando: boolean
  /** Busca em andamento, com ou sem dados antigos. */
  atualizando: boolean
  recarregar: () => Promise<void>
}

/** Busca `buscar(token)` uma vez por `validade` e guarda por chave. Sem sessão não busca nada. */
export function useCarregar<T>(chave: string, buscar: (token: string) => Promise<T>, validade = VALIDADE_MS): Carregado<T> {
  const token = useSessaoColaborador()?.token ?? null
  useSyncExternalStore(assinar, lerVersao, lerVersao)
  const k = token ? `${token}|${chave}` : null
  const entrada = k ? cache.get(k) : undefined
  const buscarRef = useRef(buscar)
  buscarRef.current = buscar

  useEffect(() => {
    if (!k || !token) return
    const e = cache.get(k)
    if (e?.voando) return
    if (e?.em !== undefined && Date.now() - e.em < validade) return
    void iniciar(k, token, buscarRef.current)
  })

  return {
    dados: entrada?.dados as T | undefined,
    erro: entrada?.erro,
    carregando: !!k && entrada?.dados === undefined && !entrada?.erro,
    atualizando: !!entrada?.voando,
    recarregar: () => (k && token ? iniciar(k, token, buscarRef.current) : Promise.resolve()),
  }
}

/** Marca como velho o que começa por `prefixo` (sem prefixo, tudo). Quem está na tela busca de novo. */
export function invalidar(prefixo = '') {
  cache.forEach((e, k) => {
    if (k.slice(k.indexOf('|') + 1).startsWith(prefixo)) cache.set(k, { ...e, em: 0 })
  })
  notificar()
}

/** Troca na hora o que está no cache (para a tela responder já, antes do banco confirmar). */
export function ajustarCache<T>(token: string, chave: string, fn: (antes: T) => T) {
  const k = `${token}|${chave}`
  const e = cache.get(k)
  if (e?.dados === undefined) return
  cache.set(k, { ...e, dados: fn(e.dados as T) })
  notificar()
}

export function limparCache() {
  cache.clear()
  notificar()
}

export const chavesDeDados = {
  inicio: 'inicio',
  estoque: 'estoque',
  comissoes: 'comissoes',
  pedidos: (filtro: FiltroPedidos) => `pedidos:${filtro}`,
} as const

export type FiltroPedidos = 'todos' | 'sem_dono'

export type { ColaboradorComissoes, ColaboradorInicio, PedidoSite }
export type LinhaEstoque = Awaited<ReturnType<typeof colaboradorEstoque>>[number]

/** O início traz a hora do servidor; guardar a diferença aqui deixa "hoje" e "ontem" certos em todas as telas. */
export const useInicio = () =>
  useCarregar<ColaboradorInicio>(chavesDeDados.inicio, async (s) => {
    const d = await colaboradorInicio({ p_sessao: s })
    sincronizarRelogio(d.agora)
    return d
  })
export const useEstoque = () => useCarregar<LinhaEstoque[]>(chavesDeDados.estoque, (s) => colaboradorEstoque({ p_sessao: s }))
export const useComissoes = () => useCarregar<ColaboradorComissoes>(chavesDeDados.comissoes, (s) => colaboradorComissoes({ p_sessao: s }))
/** 'todos' = os pedidos do colaborador (todas as situações); 'sem_dono' = os da loja que ninguém assumiu. */
export const usePedidos = (filtro: FiltroPedidos) =>
  useCarregar<PedidoSite[]>(chavesDeDados.pedidos(filtro), async (s) => (await colaboradorPedidos({ p_sessao: s, p_filtro: filtro })) as unknown as PedidoSite[])

/** Mensagem para a tela a partir de um erro qualquer. */
export function textoDoErro(e: unknown, padrao = 'Não foi possível carregar. Confira a internet e tente de novo'): string {
  return e instanceof ErroRpc ? e.message : padrao
}
