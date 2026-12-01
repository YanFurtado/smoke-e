/*
  E06 · Busca com sugestões. Painel da moldura (painel.tsx) que abre ao focar ou digitar no campo do topo
  (e no "Buscar" da barra de baixo, no celular).
  - Campo vazio: "Buscas recentes" (as 5 últimas digitadas, neste navegador) e "Mais procurados".
  - Com texto: categorias com resultado, até 6 produtos (5 no celular) com o trecho digitado em destaque,
    preço e "Esgotado", e "Ver todos os N resultados". Erro de digitação: "Mostrando resultados para ...".
    Sem resultado: "Nenhum produto encontrado" e buscas para tentar.
  - Teclado: setas andam pelas opções, Enter abre a marcada (sem marca, Enter busca o texto, como o campo
    do topo faz), Esc fecha. O foco fica no campo.
  - Tablet e computador: caixa embaixo do campo, com véu na página. Celular: a tela toda abaixo do topo
    (que vira só a busca) e acima da barra de baixo (--loja-base).
  Acessibilidade: o campo do topo é um combobox (role, aria-autocomplete, aria-controls); as opções ficam num
  listbox (#loja-painel-busca) com grupos (Categorias, Produtos...), e a opção marcada vai em aria-activedescendant
  e aria-selected. Mensagens, carregando e erro ficam fora do listbox.
  A busca roda no navegador sobre o catálogo da loja (busca.ts, catalogo.ts): sinônimos e tolerância a erro de
  digitação, com cache de um minuto e complemento do servidor se o catálogo passar de 1000 produtos.
*/
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icone } from '@/ui/Icone'
import { reais } from '@/ui/formato'
import { FotoMarca } from '@/ui/loja'
import { useTamanho } from '@/ui/useTamanho'
import { useTeclas } from '@/ui/useTeclas'
import { caminhoLoja } from '../../_moldura/caminhos'
import { useLojaAtual } from '../../_moldura/contexto'
import type { PropsPainel } from '../../_moldura/paineis'
import type { ProdutoVitrine } from '../../_moldura/produtos'
import { BUSCAS_POPULARES, categoriasDosResultados, destacar, normalizar, rotuloDaMarca } from './busca'
import { useBuscaNoCatalogo } from './catalogo'
import { limparBuscasRecentes, lerBuscasRecentes, registrarBusca } from './recentes'

/** O listbox das sugestões: é o que o campo do topo aponta em aria-controls. */
export const ID_PAINEL_BUSCA = 'loja-painel-busca'
const SELETOR_CAMPO = `input[aria-controls="${ID_PAINEL_BUSCA}"]`
/** Quantos produtos aparecem nas sugestões. */
const MAX_PRODUTOS = 6
const MAX_PRODUTOS_CELULAR = 5

/** O que cada opção navegável recebe: papel, id (aria-activedescendant) e a marca da opção ativa. */
interface PropsOpcao {
  id: string
  role: 'option'
  'aria-selected': boolean
  'data-ativo'?: true
}

/** Grupo de opções com o nome lido pelo leitor de tela; o título à vista não é lido duas vezes. */
function Grupo({ nome, titulo, acao, children, className }: { nome: string; titulo?: ReactNode; acao?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div role="group" aria-label={nome} className={className}>
      {(titulo || acao) && (
        <div className="flex items-center justify-between gap-3 px-1 pb-2 pt-1">
          <span aria-hidden className="text-[13px] font-semibold text-loja-apagado">
            {titulo}
          </span>
          {acao}
        </div>
      )}
      {children}
    </div>
  )
}

/** Título solto (fora do listbox): carregando, mensagens. */
function Titulo({ children }: { children: ReactNode }) {
  return <h3 className="px-1 pb-2 pt-1 text-[13px] font-semibold text-loja-apagado">{children}</h3>
}

const classeChip =
  'inline-flex h-9 items-center gap-2 rounded-full border border-loja-linha-forte bg-loja-cartao px-4 text-sm text-loja-texto transition-colors hover:border-loja-texto data-[ativo]:border-loja-texto data-[ativo]:bg-loja-campo'

function Chip({ para, aoClicar, children, ...opcao }: PropsOpcao & { para: string; aoClicar: () => void; children: ReactNode }) {
  return (
    <Link to={para} onClick={aoClicar} className={classeChip} {...opcao}>
      {children}
    </Link>
  )
}

function Miniatura({ produto }: { produto: ProdutoVitrine }) {
  if (produto.imagem) return <img src={produto.imagem} alt="" loading="lazy" className="size-11 shrink-0 rounded-controle bg-loja-campo object-cover" />
  return <FotoMarca marca={rotuloDaMarca(produto.marca || produto.categoria || 'Smoke')} className="size-11 shrink-0 rounded-controle" />
}

function LinhaProduto({
  produto,
  consulta,
  para,
  aoClicar,
  ...opcao
}: PropsOpcao & { produto: ProdutoVitrine; consulta: string; para: string; aoClicar: () => void }) {
  const esgotado = produto.disponivel <= 0
  const sub = [produto.categoria, produto.marca].filter(Boolean).join(' · ')
  return (
    <Link
      to={para}
      onClick={aoClicar}
      className="flex items-center gap-3 rounded-controle px-2 py-2 transition-colors hover:bg-loja-campo data-[ativo]:bg-loja-campo"
      {...opcao}
    >
      <Miniatura produto={produto} />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-snug text-loja-texto">
          {destacar(produto.nome, consulta).map((t, i) =>
            t.destaque ? (
              <mark key={i} className="rounded-[3px] bg-loja-amarelo/50 px-px text-inherit">
                {t.texto}
              </mark>
            ) : (
              <Fragment key={i}>{t.texto}</Fragment>
            ),
          )}
        </span>
        {sub && <small className="block text-[13px] leading-snug text-loja-apagado">{sub}</small>}
      </span>
      {esgotado ? (
        <span className="shrink-0 self-start pt-0.5 text-xs font-medium text-loja-apagado">Esgotado</span>
      ) : (
        <span className="shrink-0 self-start text-[15px] font-bold tabular-nums">{reais(produto.preco)}</span>
      )}
    </Link>
  )
}

function Esqueleto() {
  return (
    <ul aria-hidden className="grid gap-1">
      {[0, 1, 2].map((i) => (
        <li key={i} className="flex items-center gap-3 px-2 py-2">
          <span className="size-11 shrink-0 animate-pulse rounded-controle bg-loja-campo" />
          <span className="grid flex-1 gap-1.5">
            <span className="h-3.5 w-3/4 animate-pulse rounded bg-loja-campo" />
            <span className="h-3 w-1/3 animate-pulse rounded bg-loja-campo" />
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Onde pôr a caixa de sugestões no tablet e no computador: logo abaixo do campo de busca do topo. */
function usePosicaoDoCampo(ligado: boolean) {
  const [posicao, setPosicao] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    if (!ligado) return
    const medir = () => {
      const r = document.querySelector<HTMLElement>(SELETOR_CAMPO)?.getBoundingClientRect()
      if (r) setPosicao({ left: Math.round(r.left), top: Math.round(r.bottom) + 8 })
    }
    medir()
    window.addEventListener('scroll', medir, { passive: true })
    window.addEventListener('resize', medir)
    return () => {
      window.removeEventListener('scroll', medir)
      window.removeEventListener('resize', medir)
    }
  }, [ligado])
  return posicao
}

export default function Sugestoes({ fechar }: PropsPainel) {
  const { loja, sigla, busca, categorias } = useLojaAtual()
  const tamanho = useTamanho()
  const celular = tamanho === 'celular'
  const posicao = usePosicaoDoCampo(!celular)
  const texto = busca.trim()
  const consultando = normalizar(texto).length > 0

  const catalogo = useBuscaNoCatalogo(loja, texto)
  const resultado = consultando ? catalogo.resultado : null
  const [recentes, setRecentes] = useState(() => lerBuscasRecentes())

  // opção marcada pelas setas (-1 = nenhuma). Cada opção pede o número dela em `opcao()`, na ordem da tela.
  const [ativo, setAtivo] = useState(-1)
  const base = 'loja-sugestao'
  const total = useRef(0)
  const ativoAgora = useRef(-1)
  ativoAgora.current = ativo
  useEffect(() => setAtivo(-1), [texto])

  useEffect(() => {
    const campo = document.querySelector<HTMLInputElement>(SELETOR_CAMPO)
    if (!campo) return
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!total.current) return
        e.preventDefault()
        const passo = e.key === 'ArrowDown' ? 1 : -1
        setAtivo((a) => (a < 0 ? (passo > 0 ? 0 : total.current - 1) : (a + passo + total.current) % total.current))
      } else if (e.key === 'Enter' && ativoAgora.current >= 0) {
        const opcao = document.getElementById(`${base}-${ativoAgora.current}`)
        if (opcao) {
          e.preventDefault()
          opcao.click()
        }
      }
    }
    campo.addEventListener('keydown', aoTeclar)
    return () => {
      campo.removeEventListener('keydown', aoTeclar)
      campo.removeAttribute('aria-activedescendant')
    }
  }, [])
  useEffect(() => {
    const campo = document.querySelector<HTMLInputElement>(SELETOR_CAMPO)
    if (!campo) return
    if (ativo >= 0) {
      campo.setAttribute('aria-activedescendant', `${base}-${ativo}`)
      document.getElementById(`${base}-${ativo}`)?.scrollIntoView?.({ block: 'nearest' })
    } else campo.removeAttribute('aria-activedescendant')
  }, [ativo])

  // Esc com o foco fora do campo (o campo trata o dele)
  useTeclas({ Esc: fechar })

  let n = 0
  const opcao = (): PropsOpcao => {
    const i = n++
    return { id: `${base}-${i}`, role: 'option', 'aria-selected': ativo === i, ...(ativo === i ? { 'data-ativo': true as const } : {}) }
  }

  const irParaBusca = (termo: string) => caminhoLoja.busca(sigla, termo)
  /** Buscas que a pessoa digitou (e só elas) entram nas recentes. */
  const buscaDigitada = () => {
    registrarBusca(texto)
    fechar()
  }
  const produtos = resultado ? resultado.produtos.slice(0, celular ? MAX_PRODUTOS_CELULAR : MAX_PRODUTOS) : []
  const totalResultados = resultado?.produtos.length ?? 0
  const categoriasComResultado = resultado ? categoriasDosResultados(resultado.produtos, categorias) : []
  const rotuloVerTodos =
    totalResultados === 1 ? 'Ver o resultado' : celular ? `Ver os ${totalResultados} resultados` : `Ver todos os ${totalResultados} resultados para “${texto}”`

  const chipsDeBusca = (termos: string[]) => (
    <div className="flex flex-wrap gap-2 px-1 pb-1">
      {termos.map((t) => (
        <Chip key={t} para={irParaBusca(t)} aoClicar={fechar} {...opcao()}>
          {t}
        </Chip>
      ))}
    </div>
  )
  const listbox = (children: ReactNode, rotulo = 'Sugestões de busca') => (
    <div id={ID_PAINEL_BUSCA} role="listbox" aria-label={rotulo}>
      {children}
    </div>
  )

  let corpo: ReactNode
  let comBordas = false // o resultado tem faixas com divisórias; os outros estados têm só um respiro
  if (!consultando) {
    corpo = listbox(
      <>
        {recentes.length > 0 && (
          <Grupo
            nome="Buscas recentes"
            titulo="Buscas recentes"
            className="pb-3"
            acao={
              <button
                type="button"
                aria-label="Limpar buscas recentes"
                {...opcao()}
                onClick={() => {
                  limparBuscasRecentes()
                  setRecentes([])
                  setAtivo(-1)
                }}
                className="text-[13px] font-semibold text-loja-verde-escuro hover:underline data-[ativo]:underline"
              >
                Limpar
              </button>
            }
          >
            {chipsDeBusca(recentes)}
          </Grupo>
        )}
        <Grupo nome="Mais procurados" titulo="Mais procurados">
          {chipsDeBusca(BUSCAS_POPULARES)}
        </Grupo>
      </>,
    )
  } else if (catalogo.carregando) {
    corpo = (
      <div aria-busy>
        <Titulo>Produtos</Titulo>
        <Esqueleto />
      </div>
    )
  } else if (catalogo.erro) {
    corpo = (
      <div role="alert" className="grid justify-items-start gap-3 px-1 py-2">
        <p className="text-sm text-loja-secundario">Não foi possível carregar as sugestões. Confira a internet e tente de novo.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={catalogo.recarregar} className={classeChip}>
            Tentar de novo
          </button>
          <Link to={irParaBusca(texto)} onClick={buscaDigitada} className={classeChip}>
            Buscar “{texto}”
          </Link>
        </div>
      </div>
    )
  } else if (!resultado || resultado.produtos.length === 0) {
    corpo = (
      <>
        <p className="px-1 pb-3 pt-1 text-sm">
          Nenhum produto encontrado para <b>“{texto}”</b>.
        </p>
        {listbox(
          <Grupo nome="Experimente" titulo="Experimente">
            {chipsDeBusca(BUSCAS_POPULARES.slice(0, 6))}
          </Grupo>,
        )}
      </>
    )
  } else {
    comBordas = true
    // as opções são numeradas na ordem em que opcao() é chamado: aviso, categorias, produtos e por último "ver todos"
    const aviso = resultado.corrigido && (
      <p className="px-1 pb-3 text-[13px] text-loja-secundario">
        Mostrando resultados para{' '}
        <Link
          to={irParaBusca(resultado.corrigido)}
          onClick={fechar}
          aria-label={`Mostrando resultados para ${resultado.corrigido}`}
          className="font-bold text-loja-verde-escuro underline data-[ativo]:bg-loja-campo"
          {...opcao()}
        >
          {resultado.corrigido}
        </Link>
      </p>
    )
    const blocoCategorias = categoriasComResultado.length > 0 && (
      <Grupo nome="Categorias" titulo="Categorias">
        <div className="flex flex-wrap gap-2 px-1 pb-1">
          {categoriasComResultado.map((c) => (
            <Chip key={c.id} para={caminhoLoja.categoria(sigla, c.slug)} aoClicar={fechar} {...opcao()}>
              {c.nome}
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-loja-campo px-1.5 text-xs tabular-nums text-loja-secundario">{c.quantidade}</span>
            </Chip>
          ))}
        </div>
      </Grupo>
    )
    const blocoProdutos = (
      <Grupo nome="Produtos" titulo="Produtos">
        <div className={celular ? 'grid overflow-hidden rounded-cartao border border-loja-linha bg-loja-cartao p-1' : 'grid'}>
          {produtos.map((p) => (
            <LinhaProduto key={p.id} produto={p} consulta={resultado.corrigido ?? texto} para={irParaBusca(p.nome)} aoClicar={fechar} {...opcao()} />
          ))}
        </div>
      </Grupo>
    )
    const verTodos = (
      <Link
        to={irParaBusca(texto)}
        onClick={buscaDigitada}
        className={
          celular
            ? 'mt-4 flex h-12 w-full items-center justify-center rounded-controle bg-loja-verde-botao px-4 text-[15px] font-medium text-white transition-colors hover:bg-loja-verde-escuro data-[ativo]:bg-loja-verde-escuro'
            : 'flex items-center justify-between gap-3 border-t border-loja-linha px-5 py-4 text-sm font-semibold text-loja-verde-escuro transition-colors hover:bg-loja-campo data-[ativo]:bg-loja-campo'
        }
        {...opcao()}
      >
        {rotuloVerTodos}
        {!celular && <Icone nome="seta-direita" tamanho={18} />}
      </Link>
    )
    corpo = listbox(
      celular ? (
        <>
          {aviso}
          {blocoCategorias && <div className="pb-4">{blocoCategorias}</div>}
          {blocoProdutos}
          {verTodos}
        </>
      ) : (
        <>
          <div className="px-4 pt-4">
            {aviso}
            {blocoCategorias && <div className="pb-3">{blocoCategorias}</div>}
          </div>
          <div className="border-t border-loja-linha px-2 pb-2 pt-3 first:border-t-0">
            <div className="px-2">{blocoProdutos}</div>
          </div>
          {verTodos}
        </>
      ),
    )
  }
  total.current = n

  const anuncio = !consultando
    ? ''
    : catalogo.carregando
      ? 'Buscando'
      : catalogo.erro
        ? 'Não foi possível carregar as sugestões'
        : totalResultados
          ? `${totalResultados} ${totalResultados === 1 ? 'resultado' : 'resultados'} para ${texto}`
          : `Nenhum produto encontrado para ${texto}`

  if (celular)
    return (
      <section
        id="loja-caixa-busca"
        aria-label="Sugestões de busca"
        className="fixed inset-x-0 z-30 overflow-y-auto overscroll-contain bg-loja-fundo px-4 pb-6 pt-4"
        style={{ top: 'var(--loja-topo)', bottom: 'var(--loja-base, 0px)' }}
      >
        <p role="status" className="sr-only">
          {anuncio}
        </p>
        {corpo}
      </section>
    )

  return (
    <>
      <div aria-hidden onClick={fechar} className="fixed inset-x-0 bottom-0 z-30 bg-loja-veu" style={{ top: 'var(--loja-topo)' }} />
      {posicao && (
        <section
          id="loja-caixa-busca"
          aria-label="Sugestões de busca"
          className="fixed z-[45] overflow-y-auto overscroll-contain rounded-cartao bg-loja-cartao pb-0 shadow-[0_16px_40px_rgb(0_0_0/0.28)]"
          style={{
            left: posicao.left,
            top: posicao.top,
            width: tamanho === 'computador' ? 560 : 500,
            maxWidth: `calc(100vw - ${posicao.left}px - 16px)`,
            maxHeight: `calc(100dvh - ${posicao.top}px - 16px)`,
          }}
        >
          <p role="status" className="sr-only">
            {anuncio}
          </p>
          <div className={comBordas ? '' : 'p-4'}>{corpo}</div>
        </section>
      )}
    </>
  )
}
