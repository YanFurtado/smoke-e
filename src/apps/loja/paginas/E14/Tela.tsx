/*
  E14 · Guias Smoke House.
  /loja/<sigla>/guias: os três guias em cartões (celular: o primeiro em destaque e os outros deitados;
  tablet e computador: três colunas) e a faixa "Ainda em dúvida?" para o WhatsApp da loja.
  /loja/<sigla>/guias/<guia>: o texto do guia, o link para a prateleira dele e os outros guias.
  Esc no guia volta para a lista (computador).
*/
import { useEffect } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Icone } from '@/ui'
import { AindaEmDuvida, CabecalhoPagina, TextoCorrido, type ContatoWhatsApp } from '@/ui/loja'
import { GUIAS, guiaDoId, type Guia } from './guias'
import { linkWhatsApp, lojaDaSigla, LOJAS, type LojaPublica } from './lojas'

/** Um botão de WhatsApp por loja: a escolhida, ou as duas quando o cliente ainda não escolheu. */
function contatosWhatsApp(loja: LojaPublica | null, mensagem: string): ContatoWhatsApp[] {
  return (loja ? [loja] : Object.values(LOJAS)).map((l) => ({
    chave: l.sigla,
    rotulo: loja ? 'Falar com a loja' : `Falar com a loja ${l.codigo}`,
    href: linkWhatsApp(l, mensagem),
  }))
}

function Duvida({ loja, mensagem }: { loja: LojaPublica | null; mensagem: string }) {
  const texto = loja
    ? `Conte para a equipe da loja ${loja.codigo} o que você procura e o seu orçamento. A gente indica pelo WhatsApp`
    : 'Conte para a equipe da loja o que você procura e o seu orçamento. A gente indica pelo WhatsApp'
  return <AindaEmDuvida texto={texto} contatos={contatosWhatsApp(loja, mensagem)} />
}

/*
  Endereço da prateleira (categoria) na vitrine. A rota da categoria é do eco-vitrine (E04):
  trocar aqui se o formato documentado na moldura for outro.
*/
export const rotaCategoria = (sigla: string, slug: string) => `/loja/${sigla}/categoria/${slug}`

const FUNDOS: Record<Guia['fundo'], string> = {
  amarelo: 'bg-loja-amarelo',
  verde: 'bg-loja-verde',
  preto: 'bg-loja-preto',
}

type Forma = 'em-pe' | 'deitado-no-celular' | 'deitado'

/* Classes de cada forma do cartão: link, bloco da imagem, imagem, corpo e título */
const FORMAS: Record<Forma, { link: string; bloco: string; img: string; corpo: string; titulo: string }> = {
  'em-pe': {
    link: 'flex-col',
    bloco: 'w-full h-[176px] tablet:h-[190px] computador:h-[220px]',
    img: 'w-[46%]',
    corpo: 'p-5',
    titulo: 'text-lg leading-[26px]',
  },
  /* lista no celular: imagem à esquerda; do tablet para cima fica em pé como os outros */
  'deitado-no-celular': {
    link: 'flex-row tablet:flex-col',
    bloco: 'w-32 self-stretch tablet:w-full tablet:self-auto tablet:h-[190px] computador:h-[220px]',
    img: 'w-[80%] tablet:w-[46%]',
    corpo: 'p-4 tablet:p-5',
    titulo: 'text-[15px] leading-[22px] tablet:text-lg tablet:leading-[26px]',
  },
  deitado: {
    link: 'flex-row',
    bloco: 'w-32 self-stretch',
    img: 'w-[80%]',
    corpo: 'p-4',
    titulo: 'text-[15px] leading-[22px]',
  },
}

interface CartaoProps {
  guia: Guia
  para: string
  forma?: Forma
  titulo?: 'h2' | 'h3'
}

function CartaoGuia({ guia, para, forma = 'em-pe', titulo: Titulo = 'h2' }: CartaoProps) {
  const f = FORMAS[forma]
  return (
    <Link
      to={para}
      className={
        'group flex overflow-hidden rounded-cartao border border-loja-linha bg-loja-cartao transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[0_16px_30px_rgba(0,0,0,0.12)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 ' +
        f.link
      }
    >
      <span aria-hidden="true" className={`grid shrink-0 place-items-center overflow-hidden ${FUNDOS[guia.fundo]} ${f.bloco}`}>
        <img
          src={guia.imagem}
          alt=""
          className={`h-auto object-contain drop-shadow-[0_10px_16px_rgba(0,0,0,0.35)] transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-105 motion-reduce:transition-none ${f.img}`}
        />
      </span>
      <span className={`flex min-w-0 flex-1 flex-col ${f.corpo}`}>
        <span className="text-[11px] font-bold uppercase leading-4 tracking-[0.16em] text-loja-verde-escuro">
          {guia.chamada} · {guia.leitura}
        </span>
        <Titulo className={`mt-2 font-semibold text-loja-texto ${f.titulo}`}>{guia.titulo}</Titulo>
        <span className="mt-2 text-[13px] leading-5 text-loja-apagado">{guia.resumo}</span>
        <span className="mt-auto pt-3.5">
          <span className="inline-flex items-center gap-1 border-b-2 border-loja-amarelo pb-0.5 text-[13px] font-semibold leading-5 text-loja-texto">
            Ler guia
            <Icone nome="seta-direita" className="transition-transform group-hover:translate-x-0.5" />
          </span>
        </span>
      </span>
    </Link>
  )
}

function Lista({ base, naoAchou }: { base: string; naoAchou: boolean }) {
  const { sigla } = useParams()
  const loja = lojaDaSigla(sigla)
  return (
    <div className="mx-auto max-w-[1264px] px-4 pt-6 pb-16 tablet:px-8 tablet:pt-10">
      <div className="max-w-[720px]">
        <CabecalhoPagina
          migalhas={[{ rotulo: 'Início', para: base }, { rotulo: 'Guias Smoke House' }]}
          chamada="Conteúdo"
          titulo={['Guias', 'Smoke House']}
          resumo="Explicações rápidas para você comprar certo, escritas por quem atende no balcão todos os dias"
        />
        {naoAchou && (
          <p role="status" className="mt-4 rounded-controle bg-loja-cartao px-3.5 py-2.5 text-[13px] leading-5 text-loja-secundario">
            Esse guia não existe ou mudou de endereço. Escolha um dos guias abaixo.
          </p>
        )}
      </div>
      <ul aria-label="Guias" className="mt-8 grid gap-3 tablet:grid-cols-3 tablet:gap-4 computador:gap-6">
        {GUIAS.map((g, i) => (
          <li key={g.id} className="flex [&>a]:flex-1">
            <CartaoGuia guia={g} para={`${base}/guias/${g.id}`} forma={i > 0 ? 'deitado-no-celular' : 'em-pe'} />
          </li>
        ))}
      </ul>
      <Duvida loja={loja} mensagem="Olá! Vim pelos guias do site e queria uma indicação." />
    </div>
  )
}

function Artigo({ guia, base }: { guia: Guia; base: string }) {
  const { sigla = '' } = useParams()
  const loja = lojaDaSigla(sigla)
  const navegar = useNavigate()
  const outros = GUIAS.filter((g) => g.id !== guia.id)
  const { Conteudo } = guia

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) navegar(`${base}/guias`)
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [navegar, base])

  return (
    <div className="mx-auto max-w-[1264px] px-4 pt-6 pb-16 tablet:px-8 tablet:pt-10">
      <article className="mx-auto max-w-[760px]">
        <CabecalhoPagina
          migalhas={[{ rotulo: 'Início', para: base }, { rotulo: 'Guias', para: `${base}/guias` }, { rotulo: guia.titulo }]}
          chamada={guia.chamada}
          titulo={[guia.titulo]}
        >
          <p className="mt-2 text-[12px] leading-4 text-loja-apagado">Leitura de {guia.leitura} · Equipe Smoke House</p>
        </CabecalhoPagina>
        <TextoCorrido className="mt-6">
          <Conteudo />
        </TextoCorrido>
        {loja && (
          <Link
            to={rotaCategoria(sigla, guia.categoria.slug)}
            className="mt-6 inline-flex h-11 items-center gap-2 rounded-controle bg-loja-preto px-5 text-[15px] font-medium text-white hover:bg-loja-preto-3"
          >
            Ver {guia.categoria.nome} na loja {loja.codigo}
            <Icone nome="seta-direita" />
          </Link>
        )}
        <Duvida loja={loja} mensagem={`Olá! Li o guia "${guia.titulo}" no site e queria uma indicação.`} />
        <section aria-labelledby="outros-guias" className="mt-10">
          <h2 id="outros-guias" className="text-[15px] font-semibold leading-[22px]">
            Outros guias
          </h2>
          <ul className="mt-3 grid gap-3 tablet:grid-cols-2 tablet:gap-4">
            {outros.map((g) => (
              <li key={g.id} className="flex [&>a]:flex-1">
                <CartaoGuia guia={g} para={`${base}/guias/${g.id}`} forma="deitado" titulo="h3" />
              </li>
            ))}
          </ul>
        </section>
      </article>
    </div>
  )
}

export default function Guias() {
  const { sigla = '', guia: id } = useParams()
  const base = `/loja/${sigla}`
  const guia = guiaDoId(id)

  useEffect(() => {
    document.title = `${guia ? guia.titulo : 'Guias'} · Smoke House`
    try {
      window.scrollTo({ top: 0 })
    } catch {
      /* jsdom */
    }
  }, [guia])

  return (
    <div className="loja" data-tela="E14">
      {guia ? <Artigo guia={guia} base={base} /> : <Lista base={base} naoAchou={Boolean(id)} />}
    </div>
  )
}
