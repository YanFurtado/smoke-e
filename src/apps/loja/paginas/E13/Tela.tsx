/*
  E13 · Páginas institucionais da loja: entrega e retirada, trocas e devoluções, formas de pagamento,
  regras de promoção, privacidade e cookies, termos de uso e quem somos.
  Computador e tablet: menu lateral das páginas de ajuda. Celular: a lista "Outras páginas de ajuda" no fim.
  A chamada do fim abre o WhatsApp da loja escolhida com a mensagem pronta.
*/
import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Icone } from '@/ui'
import { CabecalhoPagina, ChamadaWhatsApp, TextoCorrido, type ContatoWhatsApp } from '@/ui/loja'
import { PAGINAS, paginaDoSlug, type PaginaInstitucional } from './conteudo'
import { linkWhatsApp, lojaDaSigla, LOJAS, type LojaPublica } from './lojas'

/** Um botão de WhatsApp por loja: a escolhida, ou as duas quando o cliente ainda não escolheu. */
function contatosWhatsApp(loja: LojaPublica | null, mensagem: string): ContatoWhatsApp[] {
  return (loja ? [loja] : Object.values(LOJAS)).map((l) => ({
    chave: l.sigla,
    rotulo: loja ? 'Falar com a loja' : `Falar com a loja ${l.codigo}`,
    href: linkWhatsApp(l, mensagem),
  }))
}

interface ItemMenu {
  chave: string
  rotulo: string
  para: string
}

function itensDoMenu(base: string): ItemMenu[] {
  return [
    ...PAGINAS.map((p) => ({ chave: p.slug, rotulo: p.menu, para: `${base}/ajuda/${p.slug}` })),
    { chave: 'guias', rotulo: 'Guias', para: `${base}/guias` },
  ]
}

function MenuLateral({ itens, ativo }: { itens: ItemMenu[]; ativo: string }) {
  return (
    <nav aria-label="Ajuda e institucional">
      <p className="text-[13px] font-semibold leading-5 text-loja-secundario">Ajuda e institucional</p>
      <ul className="mt-3 grid gap-1">
        {itens.map((it) => {
          const on = it.chave === ativo
          return (
            <li key={it.chave}>
              <Link
                to={it.para}
                aria-current={on ? 'page' : undefined}
                className={
                  'relative flex h-10 items-center rounded-controle px-3.5 text-[14px] leading-5 transition-colors ' +
                  (on
                    ? 'bg-loja-cartao font-semibold text-loja-texto'
                    : 'text-loja-secundario hover:bg-loja-cartao/60 hover:text-loja-texto')
                }
              >
                {on && <span aria-hidden="true" className="absolute top-2 left-0 h-6 w-[3px] rounded-sm bg-loja-verde" />}
                {it.rotulo}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

function ListaPaginas({ itens, titulo, className = '' }: { itens: ItemMenu[]; titulo: string; className?: string }) {
  return (
    <nav aria-label={titulo} className={className}>
      <h2 className="text-[15px] font-semibold leading-[22px]">{titulo}</h2>
      <ul className="mt-3 overflow-hidden rounded-cartao border border-loja-linha bg-loja-cartao">
        {itens.map((it, i) => (
          <li key={it.chave} className={i > 0 ? 'border-t border-loja-linha' : ''}>
            <Link
              to={it.para}
              className="flex min-h-12 items-center justify-between gap-3 px-4 py-3 text-[14px] leading-5 hover:bg-loja-fundo"
            >
              {it.rotulo}
              <Icone nome="seta-direita" className="text-loja-apagado" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

function AvisoRevisaoJuridica() {
  return (
    <p
      role="note"
      className="mt-4 rounded-controle border border-[#e7c66b] bg-[#fff6dc] px-3.5 py-2.5 text-[13px] leading-5 text-[#5c4a18]"
    >
      <b className="font-semibold">Revisão jurídica pendente.</b> Este texto ainda passa pela revisão do jurídico antes da
      publicação.
    </p>
  )
}

function Pagina({ pagina, base, itens }: { pagina: PaginaInstitucional; base: string; itens: ItemMenu[] }) {
  const { sigla } = useParams()
  const loja = lojaDaSigla(sigla)
  const { Conteudo, contato } = pagina
  return (
    <div className="mx-auto max-w-[1264px] px-4 pt-6 pb-16 tablet:px-8 tablet:pt-10 lg:flex lg:gap-10 computador:gap-[72px]">
      <aside className="hidden shrink-0 pt-[38px] lg:block lg:w-[232px] computador:w-[248px]">
        <MenuLateral itens={itens} ativo={pagina.slug} />
      </aside>
      <article className="min-w-0 max-w-[760px] flex-1">
        <CabecalhoPagina
          migalhas={[{ rotulo: 'Início', para: base }, { rotulo: pagina.menu }]}
          chamada={pagina.chamada}
          titulo={pagina.titulo}
          resumo={pagina.resumo}
        >
          {pagina.revisaoJuridicaPendente && <AvisoRevisaoJuridica />}
        </CabecalhoPagina>
        <TextoCorrido className="mt-7">
          <Conteudo loja={loja} />
        </TextoCorrido>
        <ChamadaWhatsApp
          titulo={contato.titulo}
          texto={loja ? contato.texto(loja) : contato.textoSemLoja}
          contatos={contatosWhatsApp(loja, contato.mensagem)}
        />
        <ListaPaginas
          titulo="Outras páginas de ajuda"
          itens={itens.filter((it) => it.chave !== pagina.slug)}
          className="mt-8 lg:hidden"
        />
      </article>
    </div>
  )
}

function Indice({ base, itens, naoAchou }: { base: string; itens: ItemMenu[]; naoAchou: boolean }) {
  return (
    <div className="mx-auto max-w-[1264px] px-4 pt-6 pb-16 tablet:px-8 tablet:pt-10">
      <article className="max-w-[760px]">
        <CabecalhoPagina
          migalhas={[{ rotulo: 'Início', para: base }, { rotulo: 'Ajuda' }]}
          chamada="Ajuda"
          titulo={naoAchou ? ['Página não', 'encontrada'] : ['Ajuda e', 'institucional']}
          resumo={
            naoAchou
              ? 'Esta página não existe ou mudou de endereço. Escolha uma das páginas abaixo'
              : 'Entrega, trocas, pagamento, promoções e as regras do site, num lugar só'
          }
        />
        <ListaPaginas titulo="Páginas de ajuda" itens={itens} className="mt-8" />
      </article>
    </div>
  )
}

export default function PaginasInstitucionais() {
  const { sigla = '', pagina: slug } = useParams()
  const base = `/loja/${sigla}`
  const pagina = paginaDoSlug(slug)
  const itens = itensDoMenu(base)

  useEffect(() => {
    document.title = `${pagina ? pagina.menu : 'Ajuda'} · Smoke House`
    try {
      window.scrollTo({ top: 0 })
    } catch {
      /* jsdom */
    }
  }, [pagina])

  return (
    <div className="loja" data-tela="E13">
      {pagina ? (
        <Pagina pagina={pagina} base={base} itens={itens} />
      ) : (
        <Indice base={base} itens={itens} naoAchou={Boolean(slug)} />
      )}
    </div>
  )
}
