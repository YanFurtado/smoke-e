/*
  Itens do carrinho com o que o resumo precisa e o carrinho não guarda: preço de agora, etiqueta "3 por 2",
  marca (foto da marca) e disponível na Frente (P6). Vem de loja_catalogo (anon).
  O preço guardado no carrinho (localStorage) pode estar velho: valem o preço do banco no resumo, no total,
  nas parcelas e no troco. Sem resposta do banco, o resumo usa o preço guardado, mostra os itens sem promoção
  e avisa que os descontos são conferidos no fim (o servidor recalcula tudo).
*/
import { useEffect, useMemo, useState } from 'react'
import { lojaCatalogo } from '@/lib/rpc'
import type { ItemCarrinho } from '@/apps/loja/_moldura/contexto'

export interface InfoProduto {
  marca: string
  /** Preço de agora no banco (loja_catalogo). */
  preco: number
  promocao3por2: boolean
  disponivel: number
}

/** `preco` aqui já é o preço de agora (`info.preco`); o guardado no carrinho só entra quando o banco não respondeu. */
export interface ItemResumo extends ItemCarrinho {
  info: InfoProduto | null
}

/** Preço unitário que vale: o do banco; sem leitura do banco, o guardado no carrinho. */
export const precoVigente = (guardado: number, info: InfoProduto | null | undefined) => (info && Number.isFinite(info.preco) && info.preco > 0 ? info.preco : guardado)

export function useItensDoResumo(codigoLoja: string, itens: ItemCarrinho[]) {
  const ids = useMemo(() => itens.map((i) => i.produtoId).sort().join(','), [itens])
  const [info, setInfo] = useState<Record<string, InfoProduto>>({})
  const [estado, setEstado] = useState<'carregando' | 'pronto' | 'sem_dados'>('carregando')

  useEffect(() => {
    if (!ids) {
      setEstado('pronto')
      return
    }
    let vivo = true
    setEstado('carregando')
    lojaCatalogo({ p_loja: codigoLoja, p_ids: ids.split(',') })
      .then((linhas) => {
        if (!vivo) return
        const mapa: Record<string, InfoProduto> = {}
        for (const l of linhas ?? []) {
          mapa[l.id] = { marca: l.marca, preco: Number(l.preco), promocao3por2: !!l.promocao_3por2, disponivel: Number(l.disponivel) || 0 }
        }
        setInfo(mapa)
        setEstado('pronto')
      })
      .catch(() => {
        if (!vivo) return
        setInfo({})
        setEstado('sem_dados')
      })
    return () => {
      vivo = false
    }
  }, [codigoLoja, ids])

  const comInfo: ItemResumo[] = itens.map((i) => {
    const lido = info[i.produtoId] ?? null
    return { ...i, preco: precoVigente(i.preco, lido), info: lido }
  })
  return { itens: comInfo, estado }
}
