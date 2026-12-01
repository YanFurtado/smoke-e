/*
  E07 · Menu de categorias. Painel da moldura (painel.tsx) que abre em "Todas categorias" (tablet e computador) e
  em "Categorias" da barra de baixo (celular). Prévias: smokehouse-ecommerce/design/figcraft/previas/E07_*.
  - Tablet e computador: caixa larga logo abaixo da barra de categorias, com as categorias em quatro colunas,
    "Mais vendidos" e o cartão "Ofertas da semana" à direita; véu na página (clicar nele, Esc ou o X do botão fecham).
  - Celular: a tela toda entre o topo e a barra de baixo, com o título, o cartão de ofertas, a lista de
    categorias (ícone, nome, quantos produtos) e "Mais vendidos".
  Categorias e quantidade de produtos: as do contexto da moldura (loja_categorias). Ao abrir, o foco vai para a
  primeira categoria; ao fechar, volta para onde estava.
*/
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icone } from '@/ui/Icone'
import { classesBotaoLoja, TituloPincel } from '@/ui/loja'
import { useTamanho } from '@/ui/useTamanho'
import { useTeclas } from '@/ui/useTeclas'
import { caminhoLoja } from '../../_moldura/caminhos'
import { useLojaAtual, type CategoriaVitrine, type LojaPublica } from '../../_moldura/contexto'
import { STICKERS, stickerDaCategoria } from '../../_moldura/marca'
import type { PropsPainel } from '../../_moldura/paineis'

export const ID_PAINEL_CATEGORIAS = 'loja-painel-categorias'
const SLUG_MAIS_VENDIDOS = 'mais-vendidos'

export const rotuloProdutos = (n: number) => `${n} ${n === 1 ? 'produto' : 'produtos'}`

/** O que a loja realmente oferece hoje (3 por 2 e desconto no Pix), sem inventar percentual. */
export function textoDasOfertas(loja: Pick<LojaPublica, 'promo3por2' | 'descontoPixPct'>): string {
  const pix = loja.descontoPixPct > 0 ? `${loja.descontoPixPct.toLocaleString('pt-BR')}% off pagando no Pix` : ''
  if (loja.promo3por2) return pix ? `Leve 3 e pague 2 nos produtos marcados, e ${pix}.` : 'Leve 3 e pague 2 nos produtos marcados.'
  return pix ? `${pix[0].toUpperCase()}${pix.slice(1)} em todo o site.` : 'Confira os produtos em oferta nesta loja.'
}

function IconeDaCategoria({ slug, className }: { slug: string; className: string }) {
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-loja-preto ${className}`}>
      <img src={STICKERS[stickerDaCategoria(slug)]} alt="" className="w-[72%] object-contain" />
    </span>
  )
}

function CartaoOfertas({ loja, para, aoClicar, celular }: { loja: LojaPublica; para: string; aoClicar: () => void; celular: boolean }) {
  return (
    <section aria-label="Ofertas da semana" className={`loja-escuro relative flex flex-col overflow-hidden rounded-cartao bg-loja-preto p-5 text-white computador:p-6 ${celular ? '' : 'min-h-[252px]'}`}
    >
      <img src={STICKERS.cinzeiro} alt="" aria-hidden className="pointer-events-none absolute -bottom-2 -right-2 w-[88px] object-contain opacity-90" />
      <div className="relative flex flex-1 flex-col">
        <TituloPincel como="h3" claro tamanho="folha" className="text-[26px]! [&_em]:text-loja-amarelo!">
          {celular ? (
            <>
              Ofertas da <em>semana</em>
            </>
          ) : (
            <>
              Ofertas da <br />
              <em>semana</em>
            </>
          )}
        </TituloPincel>
        <p className={`mt-3 text-[13px] leading-5 text-white/90 ${celular ? 'max-w-[240px]' : 'mb-5 max-w-[250px]'}`}>{textoDasOfertas(loja)}</p>
        <Link to={para} onClick={aoClicar} className={`${classesBotaoLoja({ variante: 'amarelo', tamanho: 'medio' })} self-start ${celular ? 'mt-4' : 'mt-auto'}`}>
          Ver ofertas
        </Link>
      </div>
    </section>
  )
}

function Esqueleto({ linhas }: { linhas: number }) {
  return (
    <ul aria-hidden className="grid gap-3">
      {Array.from({ length: linhas }, (_, i) => (
        <li key={i} className="flex items-center gap-3">
          <span className="size-12 animate-pulse rounded-full bg-loja-campo" />
          <span className="grid flex-1 gap-1.5">
            <span className="h-3.5 w-1/2 animate-pulse rounded bg-loja-campo" />
            <span className="h-3 w-1/3 animate-pulse rounded bg-loja-campo" />
          </span>
        </li>
      ))}
    </ul>
  )
}

export default function MenuDeCategorias({ fechar }: PropsPainel) {
  const { loja, sigla, categorias, categoriasCarregando } = useLojaAtual()
  const celular = useTamanho() === 'celular'
  const raiz = useRef<HTMLElement>(null)
  const lista: CategoriaVitrine[] = categorias.filter((c) => c.quantidade > 0)

  // Foco na primeira categoria ao abrir; ao fechar sem ter ido a outra página, volta para onde estava.
  // O foco de antes é lido no primeiro render (o efeito roda duas vezes no modo de desenvolvimento).
  const [anterior] = useState<HTMLElement | null>(() => (typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null))
  useEffect(() => {
    raiz.current?.querySelector<HTMLElement>('nav a[href]')?.focus({ preventScroll: true }) // a lista de categorias, não o cartão de ofertas
    return () => {
      const atual = document.activeElement
      if ((!atual || atual === document.body) && anterior && anterior.isConnected) anterior.focus({ preventScroll: true })
    }
  }, [anterior])

  useTeclas({ Esc: fechar })

  const mais = caminhoLoja.categoria(sigla, SLUG_MAIS_VENDIDOS)
  const ofertas = caminhoLoja.ofertas(sigla)
  const cartaoOfertas = <CartaoOfertas loja={loja} para={ofertas} aoClicar={fechar} celular={celular} />

  if (celular) {
    return (
      <section
        ref={raiz}
        id={ID_PAINEL_CATEGORIAS}
        aria-labelledby="loja-categorias-titulo"
        className="fixed inset-x-0 z-20 overflow-y-auto overscroll-contain bg-loja-fundo px-4 pb-6 pt-5"
        style={{ top: 'var(--loja-topo)', bottom: 'var(--loja-base, 0px)' }}
      >
        <TituloPincel como="h2" tamanho="categoria">
          <span id="loja-categorias-titulo">Categorias</span>
        </TituloPincel>
        <div className="mt-4">{cartaoOfertas}</div>
        <nav aria-label="Categorias da loja" className="mt-4 overflow-hidden rounded-cartao border border-loja-linha bg-loja-cartao">
          {categoriasCarregando ? (
            <div className="p-4">
              <Esqueleto linhas={5} />
            </div>
          ) : (
            <ul>
              {lista.map((c) => (
                <li key={c.id} className="relative before:absolute before:left-[76px] before:right-4 before:top-0 before:h-px before:bg-loja-linha first:before:hidden">
                  <Link to={caminhoLoja.categoria(sigla, c.slug)} onClick={fechar} className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-loja-campo focus-visible:bg-loja-campo">
                    <IconeDaCategoria slug={c.slug} className="size-12" />
                    <span className="flex min-w-0 flex-1 flex-col leading-tight">
                      <b className="text-base font-bold">{c.nome}</b>
                      <small className="mt-0.5 text-[13px] text-loja-apagado">{rotuloProdutos(c.quantidade)}</small>
                    </span>
                    <Icone nome="seta-direita" tamanho={20} className="shrink-0 text-loja-secundario" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </nav>
        <Link
          to={mais}
          onClick={fechar}
          className="mt-4 flex items-center gap-3 rounded-cartao border border-loja-linha bg-loja-cartao px-4 py-3.5 transition-colors hover:bg-loja-campo focus-visible:bg-loja-campo"
        >
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <b className="text-base font-bold">Mais vendidos</b>
            <small className="mt-0.5 text-[13px] text-loja-apagado">Os preferidos das duas lojas</small>
          </span>
          <Icone nome="seta-direita" tamanho={20} className="shrink-0 text-loja-secundario" />
        </Link>
      </section>
    )
  }

  return (
    <>
      <div aria-hidden onClick={fechar} className="fixed inset-x-0 bottom-0 z-30 bg-loja-veu" style={{ top: 'var(--loja-topo)' }} />
      <section
        ref={raiz}
        id={ID_PAINEL_CATEGORIAS}
        aria-labelledby="loja-categorias-titulo"
        className="fixed inset-x-0 z-[35] max-h-[calc(100dvh-var(--loja-topo))] overflow-y-auto overscroll-contain bg-loja-cartao shadow-[0_16px_40px_rgb(0_0_0/0.25)]"
        style={{ top: 'var(--loja-topo)' }}
      >
        <div className="mx-auto grid max-w-[1200px] grid-cols-[1fr_280px] items-start gap-8 px-8 py-6 computador:grid-cols-[1fr_300px] computador:gap-10 computador:px-0">
          <div>
            <h2 id="loja-categorias-titulo" className="text-[13px] font-semibold text-loja-apagado">
              Todas as categorias
            </h2>
            <nav aria-label="Categorias da loja">
              {categoriasCarregando ? (
                <div className="mt-3 max-w-md">
                  <Esqueleto linhas={4} />
                </div>
              ) : (
                <ul className="-ml-2 mt-3 grid grid-cols-4">
                  {lista.map((c) => (
                    <li key={c.id}>
                      <Link
                        to={caminhoLoja.categoria(sigla, c.slug)}
                        onClick={fechar}
                        className="flex items-center gap-3 rounded-controle p-3 transition-colors hover:bg-loja-campo focus-visible:bg-loja-campo"
                      >
                        <IconeDaCategoria slug={c.slug} className="size-13" />
                        <span className="flex min-w-0 flex-col leading-tight">
                          <b className="truncate text-base font-bold">{c.nome}</b>
                          <small className="mt-1 text-[13px] text-loja-apagado">{rotuloProdutos(c.quantidade)}</small>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </nav>
            <Link
              to={mais}
              onClick={fechar}
              className="mt-4 inline-flex items-center gap-1.5 border-b-2 border-loja-amarelo pb-0.5 text-base font-bold transition-colors hover:text-loja-verde-escuro"
            >
              Mais vendidos
              <Icone nome="seta-direita" tamanho={18} />
            </Link>
          </div>
          {cartaoOfertas}
        </div>
      </section>
    </>
  )
}
