// promover
/* Peças das páginas de texto da loja (E13 institucionais, E14 guias): cabeçalho e chamada para o WhatsApp. */
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icone } from '@/ui'
import { TituloPincel } from '@/ui/loja'
import { linkWhatsApp, LOJAS, type LojaPublica } from './lojas'

/** Link com cara de BotaoLoja verde (o BotaoLoja é <button>; aqui o destino é o wa.me). */
export const LINK_BOTAO_VERDE =
  'inline-flex h-11 select-none items-center justify-center gap-2 whitespace-nowrap rounded-controle bg-loja-verde-botao px-5 text-[15px] font-medium text-white transition-[background-color,transform] duration-150 ease-padrao hover:bg-loja-verde-escuro active:scale-[0.98]'

export interface Migalha {
  rotulo: string
  para?: string
}

interface CabecalhoProps {
  migalhas: Migalha[]
  chamada: string
  /** Título em duas partes: a primeira em preto, a segunda (opcional) em verde, como no site. */
  titulo: [string, string?]
  resumo?: ReactNode
  children?: ReactNode
}

export function CabecalhoPagina({ migalhas, chamada, titulo, resumo, children }: CabecalhoProps) {
  return (
    <header>
      <nav aria-label="Você está em" className="text-[13px] leading-5 text-loja-apagado">
        <ol className="flex flex-wrap items-center gap-x-2">
          {migalhas.map((m, i) => (
            <li key={m.rotulo} className="flex items-center gap-x-2">
              {i > 0 && <span aria-hidden="true">/</span>}
              {m.para ? (
                <Link to={m.para} className="text-loja-secundario underline underline-offset-2 hover:text-loja-texto">
                  {m.rotulo}
                </Link>
              ) : (
                <span aria-current="page">{m.rotulo}</span>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <p className="mt-4 text-[11px] font-bold uppercase leading-4 tracking-[0.18em] text-loja-verde-escuro tablet:mt-5">
        {chamada}
      </p>
      <TituloPincel como="h1" tamanho="pagina" className="mt-2 leading-[1.05]">
        {titulo[0]}
        {titulo[1] && <> <em>{titulo[1]}</em></>}
      </TituloPincel>
      {resumo && <p className="mt-3 text-[15px] leading-6 text-loja-secundario tablet:text-base tablet:leading-6.5">{resumo}</p>}
      {children}
    </header>
  )
}

interface ChamadaProps {
  loja: LojaPublica | null
  titulo: string
  /** Texto com a loja escolhida. Sem loja, o texto vira genérico e aparecem as duas lojas. */
  texto: (loja: LojaPublica) => string
  textoSemLoja: string
  mensagem: string
}

/** Caixa preta no fim da página: fala com a loja pelo WhatsApp com a mensagem pronta. */
export function ChamadaWhatsApp({ loja, titulo, texto, textoSemLoja, mensagem }: ChamadaProps) {
  const lojas = loja ? [loja] : Object.values(LOJAS)
  return (
    <section
      aria-label={titulo}
      className="loja-escuro mt-8 flex flex-col gap-4 rounded-cartao bg-loja-preto p-4.5 tablet:flex-row tablet:items-center tablet:justify-between tablet:gap-6 tablet:p-6"
    >
      <div className="min-w-0">
        <h2 className="text-[17px] font-semibold leading-6 text-white">{titulo}</h2>
        <p className="mt-1.5 text-[13px] leading-5 text-[#c9cac4]">{loja ? texto(loja) : textoSemLoja}</p>
      </div>
      <div className="flex flex-col gap-2 tablet:shrink-0">
        {lojas.map((l) => (
          <a
            key={l.sigla}
            href={linkWhatsApp(l, mensagem)}
            target="_blank"
            rel="noopener noreferrer"
            className={`${LINK_BOTAO_VERDE} tablet:min-w-45`}
          >
            <Icone nome="whats" tamanho={18} />
            {loja ? 'Falar com a loja' : `Falar com a loja ${l.codigo}`}
          </a>
        ))}
      </div>
    </section>
  )
}

interface DuvidaProps {
  loja: LojaPublica | null
  mensagem: string
}

/** "Ainda em dúvida?": faixa verde clara que leva ao WhatsApp da loja (fim dos guias). */
export function AindaEmDuvida({ loja, mensagem }: DuvidaProps) {
  const lojas = loja ? [loja] : Object.values(LOJAS)
  return (
    <section
      aria-label="Ainda em dúvida?"
      className="mt-8 flex flex-col gap-4 rounded-cartao bg-app-suave p-5 tablet:mt-10 tablet:flex-row tablet:items-center tablet:justify-between tablet:gap-6"
    >
      <div className="flex min-w-0 gap-4">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-loja-verde-botao text-white">
          <Icone nome="whats" tamanho={18} />
        </span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold leading-[22px]">Ainda em dúvida?</h2>
          <p className="mt-0.5 text-[13px] leading-5 text-loja-secundario">
            {loja
              ? `Conte para a equipe da loja ${loja.codigo} o que você procura e o seu orçamento. A gente indica pelo WhatsApp`
              : 'Conte para a equipe da loja o que você procura e o seu orçamento. A gente indica pelo WhatsApp'}
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-2 tablet:shrink-0">
        {lojas.map((l) => (
          <a
            key={l.sigla}
            href={linkWhatsApp(l, mensagem)}
            target="_blank"
            rel="noopener noreferrer"
            className={`${LINK_BOTAO_VERDE} tablet:min-w-45`}
          >
            {loja ? 'Falar com a loja' : `Falar com a loja ${l.codigo}`}
          </a>
        ))}
      </div>
    </section>
  )
}
