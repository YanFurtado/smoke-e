/*
  Itens do carrinho com o que o resumo precisa e o carrinho não guarda: etiqueta "3 por 2", marca (foto
  da marca) e disponível na Frente (P6). Vem de loja_catalogo (anon). Sem resposta do banco, o resumo
  mostra os itens sem promoção e avisa que os descontos são conferidos no fim (o servidor recalcula tudo).
*/
import { useEffect, useMemo, useState } from 'react'
import { lojaCatalogo } from '@/lib/rpc'
import type { ItemCarrinho } from '@/apps/loja/_moldura/contexto'

export interface InfoProduto {
  marca: string
  promocao3por2: boolean
  disponivel: number
}

export interface ItemResumo extends ItemCarrinho {
  info: InfoProduto | null
}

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
        for (const l of linhas ?? []) mapa[l.id] = { marca: l.marca, promocao3por2: !!l.promocao_3por2, disponivel: Number(l.disponivel) || 0 }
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

  const comInfo: ItemResumo[] = itens.map((i) => ({ ...i, info: info[i.produtoId] ?? null }))
  return { itens: comInfo, estado }
}
