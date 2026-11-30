import type { ReactNode } from 'react'
import { Icone } from '../Icone'
import { LinkBotaoLoja } from './BotaoLoja'
import type { ContatoWhatsApp } from './ChamadaWhatsApp'

export interface AindaEmDuvidaProps {
  texto: ReactNode
  contatos: ContatoWhatsApp[]
  /** Padrão: "Ainda em dúvida?". */
  titulo?: string
}

/** Faixa verde clara no fim dos guias que leva ao WhatsApp da loja. Promovido do E14 na junção DS-02. */
export function AindaEmDuvida({ texto, contatos, titulo = 'Ainda em dúvida?' }: AindaEmDuvidaProps) {
  return (
    <section
      aria-label={titulo}
      className="mt-8 flex flex-col gap-4 rounded-cartao bg-app-suave p-5 tablet:mt-10 tablet:flex-row tablet:items-center tablet:justify-between tablet:gap-6"
    >
      <div className="flex min-w-0 gap-4">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-loja-verde-botao text-white">
          <Icone nome="whats" tamanho={18} />
        </span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold leading-[22px]">{titulo}</h2>
          <p className="mt-0.5 text-[13px] leading-5 text-loja-secundario">{texto}</p>
        </div>
      </div>
      <div className="flex flex-col gap-2 tablet:shrink-0">
        {contatos.map((c) => (
          <LinkBotaoLoja key={c.chave} href={c.href} target="_blank" rel="noopener noreferrer" variante="verde" tamanho="medio" className="tablet:min-w-45">
            {c.rotulo}
          </LinkBotaoLoja>
        ))}
      </div>
    </section>
  )
}
