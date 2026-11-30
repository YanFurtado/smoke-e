// promover
/* Peças das páginas de texto da loja (E13 institucionais, E14 guias): cabeçalho e chamada para o WhatsApp. */
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { IconeWhatsApp } from './Icones'
import { linkWhatsApp, LOJAS, type LojaPublica } from './lojas'

export interface Migalha {
  rotulo: string
  para?: string
}

interface CabecalhoProps {
  migalhas: Migalha[]
  chamada: string
  /** Título em duas partes: a primeira em preto, a segunda em verde (como no site). */
  titulo: [string, string]
  resumo?: ReactNode
  children?: ReactNode
}

export function CabecalhoPagina({ migalhas, chamada, titulo, resumo, children }: CabecalhoProps) {
  return (
    <header>
      <nav aria-label="Você está em" className="text-[13px] leading-5 text-(--pg-apagado)">
        <ol className="flex flex-wrap items-center gap-x-2">
          {migalhas.map((m, i) => (
            <li key={m.rotulo} className="flex items-center gap-x-2">
              {i > 0 && <span aria-hidden="true">/</span>}
              {m.para ? (
                <Link to={m.para} className="text-(--pg-secundario) underline underline-offset-2 hover:text-(--pg-texto)">
                  {m.rotulo}
                </Link>
              ) : (
                <span aria-current="page">{m.rotulo}</span>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <p className="mt-4 text-[11px] font-bold uppercase leading-4 tracking-[0.18em] text-(--pg-verde-escuro) md:mt-5">
        {chamada}
      </p>
      <h1 id="titulo-pagina" className="pg-pincel mt-1.5 text-[34px] leading-[1.1] md:text-[46px] xl:text-[52px]">
        <span>{titulo[0]}</span> <span className="text-(--pg-verde)">{titulo[1]}</span>
      </h1>
      {resumo && <p className="mt-3 text-[15px] leading-6 text-(--pg-secundario) md:text-base md:leading-[26px]">{resumo}</p>}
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
      className="pg-escuro mt-8 flex flex-col gap-4 rounded-xl bg-(--pg-preto) p-[18px] md:flex-row md:items-center md:justify-between md:gap-6 md:p-6"
    >
      <div className="min-w-0">
        <h2 className="text-[17px] font-semibold leading-6 text-white">{titulo}</h2>
        <p className="mt-1.5 text-[13px] leading-5 text-[#c9cac4]">{loja ? texto(loja) : textoSemLoja}</p>
      </div>
      <div className="flex flex-col gap-2 md:shrink-0">
        {lojas.map((l) => (
          <a
            key={l.sigla}
            href={linkWhatsApp(l, mensagem)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-(--pg-verde-botao) px-5 text-[15px] font-medium text-white transition-colors hover:bg-(--pg-verde-escuro) md:min-w-[180px]"
          >
            <IconeWhatsApp />
            {loja ? 'Falar com a loja' : `Falar com a loja ${l.codigo}`}
          </a>
        ))}
      </div>
    </section>
  )
}
