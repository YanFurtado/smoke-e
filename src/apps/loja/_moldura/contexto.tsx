/*
  Contexto da loja: o que todas as telas da vitrine (E01–E15) compartilham.
  - confirmação de 18+ e loja escolhida (localStorage)
  - loja da URL (/loja/<sigla>/...) com os dados públicos dela e as categorias do site
  - colaborador do link de venda (?colaborador=carla, ou o link antigo #pnz-vendedor-carla)
  - carrinho de cada loja, painel aberto (busca, categorias, carrinho) e o aviso rápido (toast)

  Uso numa tela: const { loja, carrinho, avisar } = useLoja()   (ou useLojaAtual() quando a loja é certa)
  Detalhes e exemplos: README.md desta pasta.
*/
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { apagar, CHAVES, gravarJson, lerJson } from './armazenamento'
import { caminhoLoja, lerHashAntigo, normalizarSlug, siglaDoCaminho } from './caminhos'
import type { IdPainel } from './paineis'
import { ehSigla, vitrineCategorias, vitrineLojas, type CategoriaVitrine, type LojaPublica, type Sigla } from './stub-rpc'

export type { CategoriaVitrine, LojaPublica, Sigla } from './stub-rpc'

/* O "/" do roteador redireciona para /loja e perde o hash. Os links do protótipo (index.html#pnz-vendedor-carla)
   chegam assim, então guardamos o hash com que a página abriu e lemos uma vez só. */
let hashDeEntrada = typeof window !== 'undefined' ? window.location.hash : ''
function consumirHashDeEntrada(): string {
  const h = hashDeEntrada
  hashDeEntrada = ''
  return h
}

export interface ColaboradorDoLink {
  /** Como veio na URL, normalizado: 'carla'. O nome de verdade vem do banco (E15). */
  slug: string
  /** Loja do link. Trocar para outra loja esquece o colaborador. */
  sigla: Sigla
  recebidoEm: string
}

export interface ItemCarrinho {
  produtoId: string
  nome: string
  /** Preço unitário no cartão (o Pix tem 5% sobre ele), em reais. */
  preco: number
  quantidade: number
}

export interface Carrinho {
  itens: ItemCarrinho[]
  /** Soma das quantidades (o número no ícone). */
  quantidade: number
  /** Soma de preço × quantidade, sem promoção nem entrega (o valor embaixo de "Carrinho"). */
  subtotal: number
  /** Soma ao que já houver do produto. */
  adicionar: (item: Omit<ItemCarrinho, 'quantidade'>, quantidade?: number) => void
  /** Define a quantidade; 0 ou menos tira o item. */
  alterar: (produtoId: string, quantidade: number) => void
  remover: (produtoId: string) => void
  limpar: () => void
}

export interface Aviso {
  id: number
  texto: string
}

export interface ContextoLoja {
  idadeConfirmada: boolean
  confirmarIdade: () => void

  lojas: LojaPublica[]
  lojasCarregando: boolean
  lojasErro: string | null
  recarregarLojas: () => void
  /** Loja da URL atual (/loja/<sigla>/...). null na E01, na E02 e nas áreas do colaborador e dos donos. */
  sigla: Sigla | null
  loja: LojaPublica | null
  /** Última loja escolhida neste navegador. */
  siglaSalva: Sigla | null
  /** Salva a loja e vai para o início dela. */
  escolherLoja: (sigla: Sigla) => void

  /** Categorias visíveis no site da loja atual, na ordem do banco. */
  categorias: CategoriaVitrine[]

  colaborador: ColaboradorDoLink | null
  esquecerColaborador: () => void

  carrinho: Carrinho

  painel: IdPainel | null
  abrirPainel: (id: IdPainel) => void
  fecharPainel: () => void
  alternarPainel: (id: IdPainel) => void

  /** Texto do campo de busca do topo (E06 lê para montar as sugestões). */
  busca: string
  definirBusca: (texto: string) => void

  aviso: Aviso | null
  /** Mostra um aviso curto embaixo da tela (some sozinho). */
  avisar: (texto: string) => void
}

const Contexto = createContext<ContextoLoja | null>(null)

const VAZIO: ItemCarrinho[] = []

function itemValido(x: unknown): x is ItemCarrinho {
  const i = x as ItemCarrinho
  return (
    !!i &&
    typeof i.produtoId === 'string' &&
    typeof i.nome === 'string' &&
    typeof i.preco === 'number' &&
    Number.isFinite(i.preco) &&
    Number.isInteger(i.quantidade) &&
    i.quantidade > 0
  )
}

function lerCarrinho(sigla: Sigla): ItemCarrinho[] {
  const salvo = lerJson<unknown>(CHAVES.carrinho(sigla))
  return Array.isArray(salvo) ? salvo.filter(itemValido) : []
}

function lerColaborador(): ColaboradorDoLink | null {
  const c = lerJson<ColaboradorDoLink>(CHAVES.colaborador, 'sessao')
  return c && ehSigla(c.sigla) && normalizarSlug(c.slug) ? c : null
}

export function ProvedorLoja({ children }: { children: ReactNode }) {
  const local = useLocation()
  const navegar = useNavigate()
  const sigla = siglaDoCaminho(local.pathname)

  // 18+
  const [idadeConfirmada, setIdadeConfirmada] = useState(() => !!lerJson<{ confirmadaEm?: string }>(CHAVES.idade)?.confirmadaEm)
  const confirmarIdade = useCallback(() => {
    gravarJson(CHAVES.idade, { confirmadaEm: new Date().toISOString() })
    setIdadeConfirmada(true)
  }, [])

  // lojas
  const [lojas, setLojas] = useState<LojaPublica[]>([])
  const [lojasCarregando, setLojasCarregando] = useState(true)
  const [lojasErro, setLojasErro] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)
  useEffect(() => {
    let vivo = true
    setLojasCarregando(true)
    setLojasErro(null)
    vitrineLojas()
      .then((l) => vivo && setLojas(l))
      .catch(() => vivo && setLojasErro('Não foi possível carregar as lojas.'))
      .finally(() => vivo && setLojasCarregando(false))
    return () => {
      vivo = false
    }
  }, [tentativa])
  const recarregarLojas = useCallback(() => setTentativa((t) => t + 1), [])
  const loja = useMemo(() => (sigla ? lojas.find((l) => l.sigla === sigla) ?? null : null), [lojas, sigla])

  // loja salva: a escolhida na E02 ou a última aberta pela URL
  const [siglaSalva, setSiglaSalva] = useState<Sigla | null>(() => {
    const s = lerJson<string>(CHAVES.sigla)
    return ehSigla(s) ? s : null
  })
  const salvarSigla = useCallback((s: Sigla) => {
    gravarJson(CHAVES.sigla, s)
    setSiglaSalva(s)
  }, [])
  useEffect(() => {
    if (sigla && loja && sigla !== siglaSalva) salvarSigla(sigla)
  }, [sigla, loja, siglaSalva, salvarSigla])

  // colaborador do link
  const [colaborador, setColaborador] = useState<ColaboradorDoLink | null>(lerColaborador)
  const guardarColaborador = useCallback((slug: string, s: Sigla) => {
    setColaborador((atual) => {
      if (atual && atual.slug === slug && atual.sigla === s) return atual
      const novo = { slug, sigla: s, recebidoEm: new Date().toISOString() }
      gravarJson(CHAVES.colaborador, novo, 'sessao')
      return novo
    })
  }, [])
  const esquecerColaborador = useCallback(() => {
    apagar(CHAVES.colaborador, 'sessao')
    setColaborador(null)
  }, [])

  const hashLido = useRef(false)
  useEffect(() => {
    const entrada = hashLido.current ? '' : consumirHashDeEntrada()
    hashLido.current = true
    const antigo = lerHashAntigo(local.hash || entrada)
    if (antigo) {
      if (antigo.tipo === 'area') {
        navegar(antigo.para, { replace: true })
      } else {
        if (antigo.colaborador) guardarColaborador(antigo.colaborador, antigo.sigla)
        navegar(antigo.colaborador ? caminhoLoja.linkColaborador(antigo.sigla, antigo.colaborador) : caminhoLoja.inicio(antigo.sigla), {
          replace: true,
        })
      }
      return
    }
    const slug = normalizarSlug(new URLSearchParams(local.search).get('colaborador'))
    if (slug && sigla) {
      guardarColaborador(slug, sigla)
    } else if (sigla) {
      // abrir outra loja esquece o colaborador da loja anterior (como no protótipo)
      setColaborador((atual) => {
        if (!atual || atual.sigla === sigla) return atual
        apagar(CHAVES.colaborador, 'sessao')
        return null
      })
    }
  }, [local.pathname, local.search, local.hash, sigla, navegar, guardarColaborador])

  const escolherLoja = useCallback(
    (s: Sigla) => {
      salvarSigla(s)
      const manter = colaborador && colaborador.sigla === s
      if (colaborador && !manter) esquecerColaborador()
      navegar(caminhoLoja.inicio(s))
    },
    [colaborador, esquecerColaborador, navegar, salvarSigla],
  )

  // categorias da loja atual
  const [categoriasPorLoja, setCategoriasPorLoja] = useState<Partial<Record<Sigla, CategoriaVitrine[]>>>({})
  useEffect(() => {
    if (!sigla || categoriasPorLoja[sigla]) return
    let vivo = true
    vitrineCategorias(sigla)
      .then((c) => vivo && setCategoriasPorLoja((atual) => ({ ...atual, [sigla]: c })))
      .catch(() => {
        /* sem categorias: a barra fica só com "Todas categorias" e "Ofertas" */
      })
    return () => {
      vivo = false
    }
  }, [sigla, categoriasPorLoja])
  const categorias = useMemo(() => (sigla ? categoriasPorLoja[sigla] ?? [] : []), [sigla, categoriasPorLoja])

  // carrinho, um por loja
  const [carrinhos, setCarrinhos] = useState<Partial<Record<Sigla, ItemCarrinho[]>>>({})
  const itens = sigla ? carrinhos[sigla] ?? lerCarrinho(sigla) : VAZIO
  const mudarCarrinho = useCallback(
    (fn: (itens: ItemCarrinho[]) => ItemCarrinho[]) => {
      if (!sigla) return
      setCarrinhos((atual) => {
        const novo = fn(atual[sigla] ?? lerCarrinho(sigla))
        gravarJson(CHAVES.carrinho(sigla), novo)
        return { ...atual, [sigla]: novo }
      })
    },
    [sigla],
  )
  const carrinho = useMemo<Carrinho>(() => {
    const alterar = (produtoId: string, quantidade: number) =>
      mudarCarrinho((lista) =>
        quantidade <= 0
          ? lista.filter((i) => i.produtoId !== produtoId)
          : lista.map((i) => (i.produtoId === produtoId ? { ...i, quantidade: Math.floor(quantidade) } : i)),
      )
    return {
      itens,
      quantidade: itens.reduce((s, i) => s + i.quantidade, 0),
      subtotal: Math.round(itens.reduce((s, i) => s + i.preco * i.quantidade, 0) * 100) / 100,
      adicionar: (item, quantidade = 1) =>
        mudarCarrinho((lista) => {
          const q = Math.max(1, Math.floor(quantidade))
          const ja = lista.find((i) => i.produtoId === item.produtoId)
          return ja
            ? lista.map((i) => (i.produtoId === item.produtoId ? { ...i, ...item, quantidade: i.quantidade + q } : i))
            : [...lista, { ...item, quantidade: q }]
        }),
      alterar,
      remover: (produtoId) => alterar(produtoId, 0),
      limpar: () => mudarCarrinho(() => []),
    }
  }, [itens, mudarCarrinho])

  // painéis
  const [painel, setPainel] = useState<IdPainel | null>(null)
  const abrirPainel = useCallback((id: IdPainel) => setPainel(id), [])
  const fecharPainel = useCallback(() => setPainel(null), [])
  const alternarPainel = useCallback((id: IdPainel) => setPainel((p) => (p === id ? null : id)), [])
  useEffect(() => {
    setPainel(null)
  }, [local.pathname])

  // busca do topo: na página de resultados, o campo mostra o que foi buscado
  const [busca, definirBusca] = useState('')
  useEffect(() => {
    if (/^\/loja\/[^/]+\/busca\/?$/.test(local.pathname)) definirBusca(new URLSearchParams(local.search).get('q') ?? '')
  }, [local.pathname, local.search])

  // aviso rápido
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const relogio = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const avisar = useCallback((texto: string) => {
    clearTimeout(relogio.current)
    setAviso({ id: Date.now(), texto })
    relogio.current = setTimeout(() => setAviso(null), 2600)
  }, [])
  useEffect(() => () => clearTimeout(relogio.current), [])

  const valor = useMemo<ContextoLoja>(
    () => ({
      idadeConfirmada,
      confirmarIdade,
      lojas,
      lojasCarregando,
      lojasErro,
      recarregarLojas,
      sigla,
      loja,
      siglaSalva,
      escolherLoja,
      categorias,
      colaborador,
      esquecerColaborador,
      carrinho,
      painel,
      abrirPainel,
      fecharPainel,
      alternarPainel,
      busca,
      definirBusca,
      aviso,
      avisar,
    }),
    [
      idadeConfirmada,
      confirmarIdade,
      lojas,
      lojasCarregando,
      lojasErro,
      recarregarLojas,
      sigla,
      loja,
      siglaSalva,
      escolherLoja,
      categorias,
      colaborador,
      esquecerColaborador,
      carrinho,
      painel,
      abrirPainel,
      fecharPainel,
      alternarPainel,
      busca,
      aviso,
      avisar,
    ],
  )

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>
}

/** Contexto da loja. Só funciona dentro da moldura da loja (rotas /loja/...). */
export function useLoja(): ContextoLoja {
  const c = useContext(Contexto)
  if (!c) throw new Error('useLoja: use dentro da moldura da loja (ProvedorLoja)')
  return c
}

/** Para as telas da vitrine com a sigla na URL: a moldura só mostra a tela quando a loja existe. */
export function useLojaAtual(): ContextoLoja & { loja: LojaPublica; sigla: Sigla } {
  const c = useLoja()
  if (!c.loja || !c.sigla) throw new Error('useLojaAtual: esta rota não tem loja (/loja/<sigla>/...)')
  return c as ContextoLoja & { loja: LojaPublica; sigla: Sigla }
}
