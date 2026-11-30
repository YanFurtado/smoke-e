import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { TituloPincel } from './TituloPincel'

export interface Migalha {
  rotulo: string
  /** Rota interna. Sem ela, a migalha é a página atual. */
  para?: string
}

export interface CabecalhoPaginaProps {
  migalhas: Migalha[]
  /** Linha pequena em verde acima do título (ex.: "Ajuda", "Conteúdo"). */
  chamada: string
  /** Título em duas partes: a primeira em preto, a segunda (opcional) em verde, como no site. */
  titulo: [string, string?]
  resumo?: ReactNode
  /** Vai embaixo do resumo (ex.: aviso de revisão, tempo de leitura). */
  children?: ReactNode
}

/**
 * Cabeçalho das páginas de texto da loja (E13 institucionais, E14 guias): migalhas, chamada, título
 * pincelado em duas cores e resumo. Promovido do E13/E14 na junção DS-02.
 */
export function CabecalhoPagina({ migalhas, chamada, titulo, resumo, children }: CabecalhoPaginaProps) {
  return (
    <header>
      <nav aria-label="Você está em" className="text-[13px] leading-5 text-loja-apagado">
        <ol className="flex flex-wrap items-center gap-x-2">
          {migalhas.map((m, i) => (
            <li key={m.rotulo} className="flex items-center gap-x-2">
              {i > 0 && <span aria-hidden="true">/</span>}
              {m.para ? (
                <Link
                  to={m.para}
                  className="relative text-loja-secundario underline underline-offset-2 after:absolute after:-inset-x-1 after:-inset-y-2.5 after:content-[''] hover:text-loja-texto"
                >
                  {m.rotulo}
                </Link>
              ) : (
                <span aria-current="page">{m.rotulo}</span>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <p className="mt-4 text-[11px] font-bold uppercase leading-4 tracking-[0.18em] text-loja-verde-escuro tablet:mt-5">{chamada}</p>
      <TituloPincel como="h1" tamanho="pagina" className="mt-2">
        {titulo[0]}
        {titulo[1] && (
          <>
            {' '}
            <em>{titulo[1]}</em>
          </>
        )}
      </TituloPincel>
      {resumo && <p className="mt-3 text-[15px] leading-6 text-loja-secundario tablet:text-base tablet:leading-6.5">{resumo}</p>}
      {children}
    </header>
  )
}
