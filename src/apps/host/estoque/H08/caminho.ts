// Endereços do H08 e das telas que ele abre, achados pelo código da tela (nunca caminho fixo de outra pasta).
import { listarTelas } from '@/app/roteador'
import type { RotaTela } from '@/app/tipos'

/** Caminho do H08 no HOST (relativo a /host). `novo` abre o cadastro em branco. */
export const CAMINHO_H08 = 'estoque/produtos/:id'

export type LocalEstoque = 'frente' | 'fundo'

/** URL do cadastro: urlProduto('novo'), urlProduto(id, 'fundo'). O local é o estoque aberto no H06. */
export function urlProduto(id: string | 'novo', local?: LocalEstoque): string {
  const base = `/host/${CAMINHO_H08.replace(':id', encodeURIComponent(id))}`
  return local ? `${base}?local=${local}` : base
}

let cache: RotaTela[] | null = null
function telas(): RotaTela[] {
  if (!cache) cache = listarTelas()
  return cache
}

/** URL de outra tela do HOST pelo código (H06, H09, H11, H24), com a busca. null se a tela ainda não existe. */
export function urlDaTela(codigo: string, busca?: Record<string, string | null | undefined>, lista: RotaTela[] = telas()): string | null {
  const t = lista.find((x) => x.codigo === codigo && x.app === 'host' && !x.caminho.includes(':'))
  if (!t) return null
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(busca ?? {})) if (v) q.set(k, v)
  const s = q.toString()
  return `/host${t.caminho ? `/${t.caminho}` : ''}${s ? `?${s}` : ''}`
}
