/*
  E03 · Início da loja (prévias: smokehouse-ecommerce/design/figcraft/previas/E03_*). Referência de marca.
  Herói com a foto da loja, faixa de confiança, círculos de categoria e as prateleiras "Mais vendidos"
  (produtos em destaque no cadastro) e "Ofertas da semana" (produtos no 3 por 2), com preço no Pix e no cartão.
  Produtos: lojaCatalogo() da loja da URL (disponível na Frente de loja, P6). Topo, rodapé e barra de baixo: moldura.
*/
import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icone } from '@/ui/Icone'
import { BotaoLoja, TituloPincel } from '@/ui/loja'
import { useTamanho } from '@/ui/useTamanho'
import { CartaoDaVitrine } from '../../_moldura/CartaoDaVitrine'
import { caminhoLoja } from '../../_moldura/caminhos'
import { useLojaAtual, type CategoriaVitrine } from '../../_moldura/contexto'
import { hora } from '../../_moldura/horario'
import { STICKERS, type NomeSticker } from '../../_moldura/marca'
import { useCatalogo, type ProdutoVitrine } from '../../_moldura/produtos'
import banner from './banner-loja.webp'

/** Slugs de "Mais vendidos" e "Ofertas" na E04 (/loja/<sigla>/categoria/<slug>). */
export const SLUG_MAIS_VENDIDOS = 'mais-vendidos'
export const SLUG_OFERTAS = 'ofertas'

const POR_PRATELEIRA = 4

// sticker de cada categoria (círculos do site de hoje); a ordem dos seis primeiros é a da prévia
const STICKER_CATEGORIA: Record<string, NomeSticker> = {
  sedas: 'seda',
  isqueiros: 'zippo',
  'tattoo-supply': 'coroa',
  acessorios: 'grafite',
  presentes: 'trevo',
  atacado: 'etiqueta',
  piteiras: 'charuto',
  narguile: 'narguile',
  vinhos: 'bloco',
}
const ORDEM_CIRCULOS = ['sedas', 'isqueiros', 'tattoo-supply', 'acessorios', 'presentes', 'atacado']

/** Os seis círculos: os da prévia que existirem na loja, completados pelas outras categorias com produto. */
export function categoriasDosCirculos(categorias: CategoriaVitrine[]): CategoriaVitrine[] {
  const comProduto = categorias.filter((c) => c.quantidade > 0)
  const preferidas = ORDEM_CIRCULOS.map((s) => comProduto.find((c) => c.slug === s)).filter((c): c is CategoriaVitrine => !!c)
  const resto = comProduto.filter((c) => !preferidas.includes(c))
  return [...preferidas, ...resto].slice(0, 6)
}

/** Com estoque primeiro, sem mudar a ordem do banco entre eles. */
function disponiveisPrimeiro(lista: ProdutoVitrine[]): ProdutoVitrine[] {
  return [...lista.filter((p) => p.disponivel > 0), ...lista.filter((p) => p.disponivel <= 0)]
}

export function prateleiras(produtos: ProdutoVitrine[], promo3por2Ligado: boolean) {
  const destaque = produtos.filter((p) => p.destaque)
  const maisVendidos = disponiveisPrimeiro(destaque.length ? destaque : produtos).slice(0, POR_PRATELEIRA)
  // ofertas: primeiro as que não estão em "Mais vendidos"; só repete se faltar produto para a prateleira
  const emPromo = promo3por2Ligado ? produtos.filter((p) => p.promo3por2 && p.disponivel > 0) : []
  const ofertas = [...emPromo.filter((p) => !maisVendidos.includes(p)), ...emPromo.filter((p) => maisVendidos.includes(p))].slice(0, POR_PRATELEIRA)
  return { maisVendidos, ofertas }
}

function Heroi({ aoVerOfertas }: { aoVerOfertas: () => void }) {
  const { colaborador } = useLojaAtual()
  const celular = useTamanho() === 'celular'
  const subtitulo = colaborador
    ? `${colaborador.nome} recebe o seu pedido e acompanha até a retirada ou a entrega`
    : celular
      ? 'Sedas, isqueiros e Tattoo Supply com preço de balcão'
      : 'Sedas, isqueiros, acessórios e a linha Tattoo Supply com preço de balcão, para retirar na loja ou receber em casa'
  return (
    <section aria-labelledby="e03-titulo" className="loja-escuro relative overflow-hidden bg-loja-preto text-white">
      <div className="relative h-[220px] tablet:absolute tablet:inset-0 tablet:h-auto">
        <img src={banner} alt="" className="size-full object-cover object-[78%_50%] tablet:object-center" />
        <div aria-hidden className="absolute inset-0 bg-loja-preto/35" />
      </div>
      <div className="relative px-4 pb-6 pt-4 tablet:mx-auto tablet:grid tablet:h-[400px] tablet:max-w-[620px] tablet:content-center tablet:justify-items-center tablet:px-0 tablet:py-0 tablet:text-center computador:h-[440px]">
        <p className="hidden text-xs font-bold uppercase tracking-[0.2em] text-loja-amarelo tablet:block">Tem muito mais na Smoke House</p>
        <TituloPincel como="h1" claro className="leading-[1.05]! text-[40px]! tablet:mt-3 tablet:text-[56px]! computador:text-[64px]!">
          <span id="e03-titulo">
            Do jeito que você <br className="hidden tablet:block" />
            <em>imagina.</em>
          </span>
        </TituloPincel>
        <p className="mt-3 text-[13px] leading-5 text-white/90 tablet:mt-5 tablet:max-w-[560px] tablet:text-[15px] tablet:leading-6">{subtitulo}</p>
        <BotaoLoja variante="amarelo" tamanho="grande" onClick={aoVerOfertas} className="mt-4 w-full tablet:mt-7 tablet:w-[220px]">
          Ver ofertas da semana
        </BotaoLoja>
      </div>
    </section>
  )
}

function FaixaConfianca() {
  const { loja } = useLojaAtual()
  const itens: Array<[string, string]> = [
    [`${loja.nota} ★ no Google`, `${loja.avaliacoes} avaliações`],
    [`Aberto até ${hora(loja.horario.semana[1])}`, 'de segunda a sábado'],
    ['Retire na loja', 'sem frete'],
    ['Embalagem discreta', 'em todo pedido'],
  ]
  return (
    <div className="border-b border-loja-linha bg-loja-cartao">
      <ul
        aria-label="Por que comprar aqui"
        className="mx-auto grid max-w-[1200px] grid-cols-2 gap-x-4 gap-y-3 px-4 py-3 tablet:grid-cols-4 tablet:px-8 tablet:py-3.5 computador:px-0"
      >
        {itens.map(([titulo, sub]) => (
          <li key={titulo} className="flex items-start gap-2.5">
            <Icone nome="ok" tamanho={18} className="mt-0.5 text-loja-verde-escuro" />
            <span className="flex flex-col leading-tight">
              <b className="text-[13px] font-semibold">{titulo}</b>
              <small className="text-[11px] text-loja-apagado">{sub}</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Circulos() {
  const { sigla, categorias } = useLojaAtual()
  const circulos = categoriasDosCirculos(categorias)
  if (!circulos.length) return null
  return (
    <section aria-labelledby="e03-categorias" className="mx-auto max-w-[1200px] px-4 pt-8 tablet:px-8 tablet:pt-14 computador:px-0">
      <TituloPincel tamanho="secao">
        <span id="e03-categorias">
          Encontre o produto <em>certo</em>
        </span>
      </TituloPincel>
      <ul className="mt-6 grid grid-cols-3 gap-x-4 gap-y-6 tablet:mt-7 tablet:grid-cols-6">
        {circulos.map((c) => (
          <li key={c.id}>
            <Link to={caminhoLoja.categoria(sigla, c.slug)} className="group grid justify-items-center gap-2 text-center">
              <span className="grid size-23 place-items-center overflow-hidden rounded-full bg-loja-preto transition-transform duration-200 group-hover:-translate-y-1 tablet:size-28 computador:size-30">
                <img src={STICKERS[STICKER_CATEGORIA[c.slug] ?? 'bloco']} alt="" className="w-[72%] object-contain" />
              </span>
              <span className="text-xs font-semibold tablet:text-[13px]">{c.nome}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Prateleira({
  id,
  titulo,
  link,
  produtos,
  carregando,
}: {
  id: string
  titulo: ReactNode
  link: { rotulo: string; para: string }
  produtos: ProdutoVitrine[]
  carregando: boolean
}) {
  return (
    <section id={id} aria-labelledby={`${id}-titulo`} className="mx-auto max-w-[1200px] scroll-mt-[calc(var(--loja-topo,120px)+16px)] px-4 pt-10 tablet:px-8 tablet:pt-14 computador:px-0">
      <div className="flex items-end justify-between gap-4">
        <TituloPincel tamanho="secao">
          <span id={`${id}-titulo`}>{titulo}</span>
        </TituloPincel>
        <Link
          to={link.para}
          className="shrink-0 border-b-2 border-loja-amarelo pb-0.5 text-[13px] font-semibold text-loja-texto hover:text-loja-verde-escuro"
        >
          {link.rotulo}
        </Link>
      </div>
      <ul className="mt-5 grid grid-cols-2 gap-3 tablet:mt-6 tablet:grid-cols-4 tablet:gap-5" aria-busy={carregando}>
        {carregando
          ? Array.from({ length: POR_PRATELEIRA }, (_, i) => (
              <li key={i} aria-hidden className="aspect-[3/5] animate-pulse rounded-cartao border border-black/[0.06] bg-loja-cartao" />
            ))
          : produtos.map((p) => (
              <li key={p.id} className="flex">
                <CartaoDaVitrine produto={p} className="w-full" />
              </li>
            ))}
      </ul>
    </section>
  )
}

export default function InicioDaLoja() {
  const { loja, sigla } = useLojaAtual()
  const { produtos, carregando, erro, recarregar } = useCatalogo(loja)
  const { maisVendidos, ofertas } = prateleiras(produtos, loja.promo3por2)
  const navegar = useNavigate()

  // rola até a prateleira de ofertas; sem ela (3 por 2 desligado), abre a categoria Ofertas
  const verOfertas = () => {
    const alvo = document.getElementById('e03-ofertas')
    if (!alvo) {
      navegar(caminhoLoja.categoria(sigla, SLUG_OFERTAS))
      return
    }
    const suave = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    alvo.scrollIntoView?.({ behavior: suave ? 'smooth' : 'auto' })
  }

  return (
    <div data-tela="E03" className="pb-14 tablet:pb-16">
      <Heroi aoVerOfertas={verOfertas} />
      <FaixaConfianca />
      <Circulos />
      {erro ? (
        <div role="alert" className="mx-auto mt-10 grid max-w-[560px] justify-items-center gap-3 px-4 text-center">
          <p className="text-loja-secundario">{erro} Confira a internet e tente de novo.</p>
          <BotaoLoja variante="verde" onClick={recarregar}>
            Tentar de novo
          </BotaoLoja>
        </div>
      ) : (
        <>
          <Prateleira
            id="e03-mais-vendidos"
            titulo={
              <>
                Mais <em>vendidos</em>
              </>
            }
            link={{ rotulo: 'Ver mais', para: caminhoLoja.categoria(sigla, SLUG_MAIS_VENDIDOS) }}
            produtos={maisVendidos}
            carregando={carregando}
          />
          {(carregando || ofertas.length > 0) && (
            <Prateleira
                id="e03-ofertas"
                titulo={
                  <>
                    Ofertas da <em>semana</em>
                  </>
                }
                link={{ rotulo: 'Confira todas', para: caminhoLoja.categoria(sigla, SLUG_OFERTAS) }}
                produtos={ofertas}
                carregando={carregando}
              />
          )}
        </>
      )}
    </div>
  )
}
