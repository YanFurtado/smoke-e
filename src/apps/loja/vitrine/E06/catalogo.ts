/*
  Catálogo completo da loja para a busca (E06 sugestões e E04 resultado da busca).
  - Um cache em memória por loja, com validade curta (VALIDADE_MS): o painel de sugestões e a página de resultado
    reaproveitam a mesma resposta, e abrir a busca de novo não baixa tudo outra vez. Pedidos em andamento são
    compartilhados. O disponível na Frente muda com as vendas: por isso a validade é de um minuto, não mais.
  - A RPC devolve no máximo 1000 produtos. Se o catálogo vier com 1000 linhas, pode haver mais: aí cada busca
    também pede ao servidor (`p_busca`) e junta o que faltar (o servidor só acha o texto como está, sem sinônimo
    nem correção de digitação; esses valem para a parte que já está no navegador).
*/
import { useCallback, useEffect, useMemo, useState } from 'react'
import { lojaCatalogo, type Retorno } from '@/lib/rpc'
import type { LojaPublica } from '../../_moldura/dados'
import { paraProdutoVitrine, type ProdutoVitrine } from '../../_moldura/produtos'
import { buscar, indexar, normalizar, type ResultadoBusca } from './busca'

/** Máximo de linhas que a loja_catalogo devolve. */
export const LIMITE_CATALOGO = 1000
/** Quanto tempo o catálogo em memória vale. */
export const VALIDADE_MS = 60_000
/** Espera depois da última tecla antes de completar a busca no servidor. */
const ESPERA_SERVIDOR_MS = 300

type Linhas = Retorno<'loja_catalogo'>

const guardado = new Map<string, { linhas: Linhas; em: number }>()
const voando = new Map<string, Promise<Linhas>>()

/** Esvazia o cache (testes e "Tentar de novo"). */
export function limparCacheCatalogo(codigo?: string): void {
  if (codigo) {
    guardado.delete(codigo)
    voando.delete(codigo)
  } else {
    guardado.clear()
    voando.clear()
  }
}

function lerCache(codigo: string): Linhas | null {
  const e = guardado.get(codigo)
  return e && Date.now() - e.em < VALIDADE_MS ? e.linhas : null
}

/** O catálogo todo da loja: do cache enquanto vale, senão uma consulta só, mesmo com vários pedindo ao mesmo tempo. */
export function catalogoCompleto(codigo: string): Promise<Linhas> {
  const fresco = lerCache(codigo)
  if (fresco) return Promise.resolve(fresco)
  const andando = voando.get(codigo)
  if (andando) return andando
  const pedido = lojaCatalogo({ p_loja: codigo, p_limite: LIMITE_CATALOGO })
    .then((linhas) => {
      guardado.set(codigo, { linhas, em: Date.now() })
      return linhas
    })
    .finally(() => {
      if (voando.get(codigo) === pedido) voando.delete(codigo)
    })
  voando.set(codigo, pedido)
  return pedido
}

export interface CatalogoCompleto {
  produtos: ProdutoVitrine[]
  carregando: boolean
  erro: string | null
  recarregar: () => void
  /** Veio com 1000 linhas: pode haver mais produtos no servidor. */
  incompleto: boolean
}

export function useCatalogoCompleto(loja: Pick<LojaPublica, 'codigo' | 'descontoPixPct'>): CatalogoCompleto {
  const [linhas, setLinhas] = useState<Linhas | null>(() => lerCache(loja.codigo))
  const [erro, setErro] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)

  useEffect(() => {
    let vivo = true
    const fresco = lerCache(loja.codigo)
    if (fresco) {
      setLinhas(fresco)
      setErro(null)
      return
    }
    setLinhas(null)
    setErro(null)
    catalogoCompleto(loja.codigo)
      .then((l) => vivo && setLinhas(l))
      .catch(() => vivo && setErro('Não foi possível carregar os produtos.'))
    return () => {
      vivo = false
    }
  }, [loja.codigo, tentativa])

  const recarregar = useCallback(() => {
    limparCacheCatalogo(loja.codigo)
    setTentativa((t) => t + 1)
  }, [loja.codigo])

  const produtos = useMemo(() => (linhas ? linhas.map((l) => paraProdutoVitrine(l, loja)) : []), [linhas, loja.descontoPixPct]) // eslint-disable-line react-hooks/exhaustive-deps
  return { produtos, carregando: linhas === null && !erro, erro, recarregar, incompleto: (linhas?.length ?? 0) >= LIMITE_CATALOGO }
}

/** Os produtos de `extras` que ainda não estão em `base`. */
export function mesclar(base: ProdutoVitrine[], extras: ProdutoVitrine[]): ProdutoVitrine[] {
  if (!extras.length) return base
  const ids = new Set(base.map((p) => p.id))
  const novos = extras.filter((p) => !ids.has(p.id))
  return novos.length ? [...base, ...novos] : base
}

/** O que o servidor acha para o texto, só quando o catálogo do navegador está incompleto (ver o alto do arquivo). */
function useAchadosDoServidor(loja: Pick<LojaPublica, 'codigo' | 'descontoPixPct'>, texto: string, ligado: boolean): ProdutoVitrine[] {
  const [achados, setAchados] = useState<{ chave: string; produtos: ProdutoVitrine[] } | null>(null)
  const chave = `${loja.codigo}|${texto}`
  useEffect(() => {
    if (!ligado || !normalizar(texto)) return
    let vivo = true
    const espera = setTimeout(() => {
      lojaCatalogo({ p_loja: loja.codigo, p_busca: texto, p_limite: LIMITE_CATALOGO })
        .then((l) => vivo && setAchados({ chave, produtos: l.map((x) => paraProdutoVitrine(x, loja)) }))
        .catch(() => {
          /* sem o complemento, vale o que já está no navegador */
        })
    }, ESPERA_SERVIDOR_MS)
    return () => {
      vivo = false
      clearTimeout(espera)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ligado, chave, loja.descontoPixPct])
  return ligado && achados?.chave === chave ? achados.produtos : []
}

export interface BuscaNoCatalogo {
  /** null enquanto não há texto para buscar. */
  resultado: ResultadoBusca | null
  carregando: boolean
  erro: string | null
  recarregar: () => void
}

/** A busca da vitrine: catálogo completo em cache, completado pelo servidor quando passa de 1000 produtos. */
export function useBuscaNoCatalogo(loja: Pick<LojaPublica, 'codigo' | 'descontoPixPct'>, texto: string): BuscaNoCatalogo {
  const catalogo = useCatalogoCompleto(loja)
  const achados = useAchadosDoServidor(loja, texto, catalogo.incompleto)
  const todos = useMemo(() => mesclar(catalogo.produtos, achados), [catalogo.produtos, achados])
  const indice = useMemo(() => indexar(todos), [todos])
  const resultado = useMemo(() => (normalizar(texto) ? buscar(indice, texto) : null), [indice, texto])
  return { resultado, carregando: catalogo.carregando, erro: catalogo.erro, recarregar: catalogo.recarregar }
}
