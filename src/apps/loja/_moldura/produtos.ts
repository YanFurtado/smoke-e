/*
  Produtos da vitrine (E03, E04, E06, E08): lê lojaCatalogo() (ECO-01: preço, foto e disponível na Frente de
  loja, P6) e põe no formato do cartão: preço no Pix (desconto da loja), preço no cartão e parcelas.
  Regras de preço do site de hoje (smokehouse-ecommerce/src/app.js): Pix = preço − desconto Pix da loja;
  cartão em até 3x sem juros a partir de R$ 60, parcela mínima de R$ 30. O valor final do pedido é sempre
  recalculado no servidor (loja_criar_pedido).
*/
import { useEffect, useState } from 'react'
import { lojaCatalogo, type Args, type Retorno } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import type { LojaPublica } from './dados'
import { descontoPixEmCentavos, emCentavos } from './totais'

type LinhaCatalogo = Retorno<'loja_catalogo'>[number]

export interface ProdutoVitrine {
  id: string
  nome: string
  marca: string
  categoriaId: string | null
  categoria: string | null
  /** Preço de venda (cartão), em reais. */
  preco: number
  precoPix: number
  /** Só quando dá para parcelar (3x a partir de R$ 60). */
  parcelas?: { vezes: number; valor: number }
  /** Disponível na Frente de loja (frente − reservado). 0 = esgotado nesta loja. */
  disponivel: number
  destaque: boolean
  promo3por2: boolean
  imagem?: string
  /** Tamanho da seda ("King Size", "KS Slim"...), do cadastro. Só preenchido quando loja_catalogo devolver (E05 pede). */
  tamanho?: string
  /** Tipo de papel ("Brown", "Branca", "Hemp"...), do cadastro. Idem. */
  papel?: string
}

/** Texto opcional de uma coluna que o loja_catalogo ainda pode não ter (E05: tamanho e tipo_papel). */
function colunaTexto(linha: LinhaCatalogo, coluna: string): string | undefined {
  const v = (linha as unknown as Record<string, unknown>)[coluna]
  return typeof v === 'string' && v.trim() ? v.trim() : undefined
}

const centavos = (v: number) => Math.round(v * 100) / 100

/** Até 3x sem juros a partir de R$ 60, parcela mínima de R$ 30 (maxParc do site de hoje). */
export function parcelasDe(preco: number): { vezes: number; valor: number } | undefined {
  if (preco < 60) return undefined
  const vezes = Math.min(3, Math.floor(preco / 30))
  return vezes > 1 ? { vezes, valor: centavos(preco / vezes) } : undefined
}

/** Preço no Pix: o do cartão menos o desconto, em centavos inteiros e meio para cima, como `loja_criar_pedido` (totais.ts). */
export function precoNoPix(preco: number, descontoPixPct: number): number {
  const c = emCentavos(preco)
  return (c - descontoPixEmCentavos(c, descontoPixPct)) / 100
}

function urlDaFoto(caminho: string | null | undefined): string | undefined {
  if (!caminho) return undefined
  if (/^https?:\/\//.test(caminho)) return caminho
  try {
    return supabase.storage.from('produtos').getPublicUrl(caminho).data.publicUrl
  } catch {
    return undefined
  }
}

export function paraProdutoVitrine(l: LinhaCatalogo, loja: Pick<LojaPublica, 'descontoPixPct'>): ProdutoVitrine {
  const preco = Number(l.preco)
  return {
    id: l.id,
    nome: l.descricao,
    marca: l.marca ?? '',
    categoriaId: l.categoria_id ?? null,
    categoria: l.categoria ?? null,
    preco,
    precoPix: precoNoPix(preco, loja.descontoPixPct),
    parcelas: parcelasDe(preco),
    disponivel: Math.max(0, Number(l.disponivel) || 0),
    destaque: !!l.destaque,
    promo3por2: !!l.promocao_3por2,
    imagem: urlDaFoto(l.foto_path),
    tamanho: colunaTexto(l, 'tamanho'),
    papel: colunaTexto(l, 'tipo_papel'),
  }
}

export interface EstadoCatalogo {
  produtos: ProdutoVitrine[]
  carregando: boolean
  erro: string | null
  recarregar: () => void
}

/** Produtos da loja (filtros opcionais da RPC: categoria, busca, ids, limite). */
export function useCatalogo(loja: LojaPublica, filtro: Omit<Args<'loja_catalogo'>, 'p_loja'> = {}): EstadoCatalogo {
  const [produtos, setProdutos] = useState<ProdutoVitrine[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)
  const chave = JSON.stringify(filtro)

  useEffect(() => {
    let vivo = true
    setCarregando(true)
    setErro(null)
    lojaCatalogo({ p_loja: loja.codigo, ...filtro })
      .then((linhas) => vivo && setProdutos(linhas.map((l) => paraProdutoVitrine(l, loja))))
      .catch(() => vivo && setErro('Não foi possível carregar os produtos.'))
      .finally(() => vivo && setCarregando(false))
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loja.codigo, loja.descontoPixPct, chave, tentativa])

  return { produtos, carregando, erro, recarregar: () => setTentativa((t) => t + 1) }
}
