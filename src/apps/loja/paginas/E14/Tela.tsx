/*
  E14 · Guias Smoke House.
  /loja/<sigla>/guias: os três guias em cartões (celular: o primeiro em destaque e os outros deitados;
  tablet e computador: três colunas) e a faixa "Ainda em dúvida?" para o WhatsApp da loja.
  /loja/<sigla>/guias/<guia>: o texto do guia, o link para a prateleira dele e os outros guias.
  Esc no guia volta para a lista (computador).
*/
import { useEffect } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AindaEmDuvida, CabecalhoPagina } from './componentes'
import { GUIAS, guiaDoId, type Guia } from './guias'
import { IconeSeta } from './Icones'
import { lojaDaSigla } from './lojas'
import './paginas.css'

/*
  Endereço da prateleira (categoria) na vitrine. A rota da categoria é do eco-vitrine (E04):
  trocar aqui se o formato documentado na moldura for outro.
*/
export const rotaCategoria = (sigla: string, slug: string) => `/loja/${sigla}/categoria/${slug}`

const FUNDOS: Record<Guia['fundo'], string> = {
  amarelo: 'bg-(--pg-amarelo)',
  verde: 'bg-(--pg-verde)',
  preto: 'bg-(--pg-preto)',
}

type Forma = 'em-pe' | 'deitado-no-celular' | 'deitado'

/* Classes de cada forma do cartão: link, bloco da imagem, imagem, corpo e título */
const FORMAS: Record<Forma, { link: string; bloco: string; img: string; corpo: string; titulo: string }> = {
  'em-pe': {
    link: 'flex-col',
    bloco: 'w-full h-[176px] md:h-[190px] xl:h-[220px]',
    img: 'w-[46%]',
    corpo: 'p-5',
    titulo: 'text-lg leading-[26px]',
  },
  /* lista no celular: imagem à esquerda; do tablet para cima fica em pé como os outros */
  'deitado-no-celular': {
    link: 'flex-row md:flex-col',
    bloco: 'w-32 self-stretch md:w-full md:self-auto md:h-[190px] xl:h-[220px]',
    img: 'w-[80%] md:w-[46%]',
    corpo: 'p-4 md:p-5',
    titulo: 'text-[15px] leading-[22px] md:text-lg md:leading-[26px]',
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
        'group flex overflow-hidden rounded-xl border border-(--pg-linha) bg-(--pg-cartao) transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[0_16px_30px_rgba(0,0,0,0.12)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 ' +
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
        <span className="text-[11px] font-bold uppercase leading-4 tracking-[0.16em] text-(--pg-verde-escuro)">
          {guia.chamada} · {guia.leitura}
        </span>
        <Titulo className={`mt-2 font-semibold text-(--pg-texto) ${f.titulo}`}>{guia.titulo}</Titulo>
        <span className="mt-2 text-[13px] leading-5 text-(--pg-apagado)">{guia.resumo}</span>
        <span className="mt-auto pt-3.5">
          <span className="inline-flex items-center gap-1 border-b-2 border-(--pg-amarelo) pb-0.5 text-[13px] font-semibold leading-5 text-(--pg-texto)">
            Ler guia
            <IconeSeta className="transition-transform group-hover:translate-x-0.5" />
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
    <div className="mx-auto max-w-[1264px] px-4 pt-6 pb-16 md:px-8 md:pt-10">
      <div className="max-w-[720px]">
        <CabecalhoPagina
          migalhas={[{ rotulo: 'Início', para: base }, { rotulo: 'Guias Smoke House' }]}
          chamada="Conteúdo"
          titulo={['Guias', 'Smoke House']}
          resumo="Explicações rápidas para você comprar certo, escritas por quem atende no balcão todos os dias"
        />
        {naoAchou && (
          <p role="status" className="mt-4 rounded-lg bg-(--pg-cartao) px-3.5 py-2.5 text-[13px] leading-5 text-(--pg-secundario)">
            Esse guia não existe ou mudou de endereço. Escolha um dos guias abaixo.
          </p>
        )}
      </div>
      <ul aria-label="Guias" className="mt-8 grid gap-3 md:grid-cols-3 md:gap-4 xl:gap-6">
        {GUIAS.map((g, i) => (
          <li key={g.id} className="flex [&>a]:flex-1">
            <CartaoGuia guia={g} para={`${base}/guias/${g.id}`} forma={i > 0 ? 'deitado-no-celular' : 'em-pe'} />
          </li>
        ))}
      </ul>
      <AindaEmDuvida loja={loja} mensagem="Olá! Vim pelos guias do site e queria uma indicação." />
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
    <div className="mx-auto max-w-[1264px] px-4 pt-6 pb-16 md:px-8 md:pt-10">
      <article className="mx-auto max-w-[760px]" aria-labelledby="titulo-pagina">
        <CabecalhoPagina
          migalhas={[{ rotulo: 'Início', para: base }, { rotulo: 'Guias', para: `${base}/guias` }, { rotulo: guia.titulo }]}
          chamada={guia.chamada}
          titulo={[guia.titulo]}
        >
          <p className="mt-2 text-[12px] leading-4 text-(--pg-apagado)">Leitura de {guia.leitura} · Equipe Smoke House</p>
        </CabecalhoPagina>
        <div className="pg-texto mt-6">
          <Conteudo />
        </div>
        {loja && (
          <Link
            to={rotaCategoria(sigla, guia.categoria.slug)}
            className="mt-6 inline-flex h-11 items-center gap-2 rounded-lg bg-(--pg-preto) px-5 text-[15px] font-medium text-white hover:bg-[#262925]"
          >
            Ver {guia.categoria.nome} na loja {loja.codigo}
            <IconeSeta />
          </Link>
        )}
        <AindaEmDuvida loja={loja} mensagem={`Olá! Li o guia "${guia.titulo}" no site e queria uma indicação.`} />
        <section aria-labelledby="outros-guias" className="mt-10">
          <h2 id="outros-guias" className="text-[15px] font-semibold leading-[22px]">
            Outros guias
          </h2>
          <ul className="mt-3 grid gap-3 md:grid-cols-2 md:gap-4">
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
    <div className="pg-loja min-h-full" data-tela="E14">
      {guia ? <Artigo guia={guia} base={base} /> : <Lista base={base} naoAchou={Boolean(id)} />}
    </div>
  )
}
