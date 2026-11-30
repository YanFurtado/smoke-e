// Espelho do catálogo da FRENTE DE LOJA para vender sem servidor.
// Trazido de erp-system/src/lib/offline/catalogo.ts, com a regra da Smoke House:
// o caixa só vende o que está na frente (D1: estoque só Frente e Fundo; o
// fundo não entra no caixa). Offline, vale o saldo da frente do último
// sincronismo menos o que este aparelho já vendeu e ainda não subiu.

import { useEffect, useState } from 'react'
import { lerCache, salvarCache } from './banco-local'
import type { VendaNaFila } from './fila-vendas'

export interface ProdutoFrente {
  id: string
  /** Número de cadastro, com zeros (ex.: "006264"). */
  codigo: string
  gtin: string | null
  nome: string
  preco: number
  unidade: string
  /** Saldo da frente de loja no sincronismo. */
  estoque_frente: number
  ativo: boolean
}

export interface CatalogoFrente {
  produtos: ProdutoFrente[]
  /** Quando o espelho foi copiado (relógio do aparelho; só informativo). */
  sincronizado_em: string
}

const chave = (lojaId: string) => `catalogo-frente:${lojaId}`

/** Guarda só o que o caixa usa para vender. Chame sempre que o catálogo chegar do servidor. */
export async function salvarCatalogoFrente(lojaId: string, produtos: ProdutoFrente[]): Promise<void> {
  const enxuto: ProdutoFrente[] = produtos.map((p) => ({
    id: p.id,
    codigo: p.codigo,
    gtin: p.gtin ?? null,
    nome: p.nome,
    preco: Number(p.preco),
    unidade: p.unidade,
    estoque_frente: Number(p.estoque_frente),
    ativo: p.ativo,
  }))
  await salvarCache(chave(lojaId), enxuto)
}

export async function lerCatalogoFrente(lojaId: string): Promise<CatalogoFrente | null> {
  const c = await lerCache<ProdutoFrente[]>(chave(lojaId))
  return c ? { produtos: c.dados, sincronizado_em: c.atualizado_em } : null
}

/**
 * Quanto ainda dá para vender deste produto sem servidor: frente do último
 * sincronismo menos tudo o que está na fila deste aparelho. Conta a fila
 * inteira (a venda só sai da fila quando o servidor confirma); se o servidor
 * já tinha recebido e a resposta se perdeu, desconta duas vezes, o que é o
 * lado seguro (vende a menos, nunca a mais).
 */
export function saldoFrenteOffline(produto: ProdutoFrente, fila: readonly Pick<VendaNaFila, 'itens'>[]): number {
  const naFila = fila.reduce(
    (soma, v) => soma + v.itens.filter((i) => i.produto_id === produto.id).reduce((s, i) => s + i.quantidade, 0),
    0,
  )
  return Math.max(0, produto.estoque_frente - naFila)
}

const semAcento = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

const semZerosAEsquerda = (t: string) => t.replace(/^0+(?=\d)/, '')

/**
 * Produto exato pelo código de barras ou pelo número de cadastro (6264 = 006264),
 * como na busca do caixa. Inativo não aparece.
 */
export function acharPorCodigo(produtos: readonly ProdutoFrente[], codigo: string): ProdutoFrente | null {
  const c = codigo.trim()
  if (!c) return null
  const numerico = /^\d+$/.test(c)
  return (
    produtos.find(
      (p) => p.ativo && ((p.gtin && p.gtin === c) || (numerico && semZerosAEsquerda(p.codigo) === semZerosAEsquerda(c))),
    ) ?? null
  )
}

/** Busca por nome sem acento, em ordem alfabética. Inativo não aparece. */
export function buscarPorNome(produtos: readonly ProdutoFrente[], termo: string, limite = 50): ProdutoFrente[] {
  const t = semAcento(termo)
  if (!t) return []
  const partes = t.split(/\s+/)
  return produtos
    .filter((p) => p.ativo && partes.every((parte) => semAcento(p.nome).includes(parte)))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    .slice(0, limite)
}

/**
 * Mantém o espelho em dia enquanto há conexão e devolve o que usar quando não há.
 * `produtos` é a lista que veio do servidor (vazia quando offline).
 */
export function useCatalogoFrente(lojaId: string | null | undefined, produtos: ProdutoFrente[], online: boolean) {
  const [espelho, setEspelho] = useState<CatalogoFrente | null>(null)

  useEffect(() => {
    if (!lojaId || !online || produtos.length === 0) return
    void salvarCatalogoFrente(lojaId, produtos)
  }, [lojaId, online, produtos])

  useEffect(() => {
    if (!lojaId) return
    let cancelado = false
    void lerCatalogoFrente(lojaId)
      .then((c) => {
        if (!cancelado) setEspelho(c)
      })
      .catch(() => undefined)
    return () => {
      cancelado = true
    }
  }, [lojaId, online, produtos.length])

  const usandoEspelho = !online && produtos.length === 0 && !!espelho && espelho.produtos.length > 0
  return {
    produtos: usandoEspelho ? espelho!.produtos : produtos,
    usandoEspelho,
    sincronizadoEm: espelho?.sincronizado_em ?? null,
    /** Offline e sem cópia: não há como vender, e é melhor dizer isso. */
    semCatalogo: !online && produtos.length === 0 && (!espelho || espelho.produtos.length === 0),
  }
}
