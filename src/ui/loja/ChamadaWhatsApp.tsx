import type { ReactNode } from 'react'
import { Icone } from '../Icone'
import { LinkBotaoLoja } from './BotaoLoja'

/** Um botão para o WhatsApp de uma loja: quem chama monta o link wa.me com a mensagem pronta. */
export interface ContatoWhatsApp {
  chave: string
  /** Ex.: "Falar com a loja" ou, sem loja escolhida, "Falar com a loja PNZ". */
  rotulo: string
  href: string
}

export interface ChamadaWhatsAppProps {
  titulo: string
  texto: ReactNode
  /** Um por loja (as duas, quando o cliente ainda não escolheu). */
  contatos: ContatoWhatsApp[]
}

/** Caixa preta no fim das páginas de ajuda: fala com a loja pelo WhatsApp. Promovido do E13 na junção DS-02. */
export function ChamadaWhatsApp({ titulo, texto, contatos }: ChamadaWhatsAppProps) {
  return (
    <section
      aria-label={titulo}
      className="loja-escuro mt-8 flex flex-col gap-4 rounded-cartao bg-loja-preto p-4.5 tablet:flex-row tablet:items-center tablet:justify-between tablet:gap-6 tablet:p-6"
    >
      <div className="min-w-0">
        <h2 className="text-[17px] font-semibold leading-6 text-white">{titulo}</h2>
        <p className="mt-1.5 text-[13px] leading-5 text-[#c9cac4]">{texto}</p>
      </div>
      <div className="flex flex-col gap-2 tablet:shrink-0">
        {contatos.map((c) => (
          <LinkBotaoLoja key={c.chave} href={c.href} target="_blank" rel="noopener noreferrer" variante="verde" tamanho="medio" className="tablet:min-w-45">
            <Icone nome="whats" tamanho={18} />
            {c.rotulo}
          </LinkBotaoLoja>
        ))}
      </div>
    </section>
  )
}
