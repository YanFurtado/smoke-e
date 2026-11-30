/*
  Rodapé da vitrine (o mesmo do site de hoje, sem o "Protótipo · Conexão" e sem boleto, decisão P7).
  Links das páginas: E13 (/ajuda/<slug>) e E14 (/guias). Endereço e WhatsApp das duas lojas vêm do banco.
*/
import { Link } from 'react-router-dom'
import { caminhoLoja } from './caminhos'
import { useLojaAtual } from './contexto'
import { logoBranco } from '@/ui/loja'
import { IconeInstagram } from './Icones'

const BANDEIRAS = ['PIX', 'VISA', 'MASTERCARD', 'ELO', 'HIPERCARD', 'AMEX', 'DINERS', 'APPLE PAY', 'GOOGLE PAY', 'PICPAY', 'MERCADO PAGO']

function Coluna({ titulo, itens }: { titulo: string; itens: Array<[string, string]> }) {
  return (
    <div>
      <h2 className="mb-3 text-[13px] font-semibold text-white">{titulo}</h2>
      <ul className="grid gap-2">
        {itens.map(([rotulo, para]) => (
          <li key={rotulo}>
            <Link to={para} className="text-[13px] text-white/75 transition-colors hover:text-white">
              {rotulo}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Rodape({ espacoBarra = false }: { espacoBarra?: boolean }) {
  const { sigla, lojas } = useLojaAtual()
  const ajuda = (slug: string) => caminhoLoja.ajuda(sigla, slug)

  return (
    <footer className={`loja-escuro relative overflow-hidden bg-loja-preto text-white/75 ${espacoBarra ? 'pb-[calc(64px+env(safe-area-inset-bottom))]' : ''}`}>
      <p
        aria-hidden
        className="pointer-events-none absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap font-pincel text-[120px] leading-none text-white/[0.04] tablet:text-[200px] computador:text-[240px]"
      >
        SMOKE HOUSE
      </p>
      <div className="relative mx-auto grid max-w-[1200px] gap-8 px-4 pb-6 pt-10 tablet:grid-cols-[1.4fr_1fr_1fr_1fr] tablet:px-8 computador:grid-cols-[1.4fr_1fr_1fr_1fr_1.3fr] computador:px-0 computador:pt-12">
        <div>
          <img src={logoBranco} alt="Smoke House Tabacaria" className="mb-4 h-24 w-auto" />
          <p className="max-w-xs text-[13px] leading-relaxed">
            Tabacaria, Tattoo Supply e presentes em Luís Eduardo Magalhães (BA) e Petrolina (PE). Venda proibida para menores de 18
            anos.
          </p>
          <a
            href="https://www.instagram.com/smokehouse.tabacaria"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Instagram da Smoke House"
            className="mt-4 grid size-10 place-items-center rounded-full bg-white/8 text-white transition-colors hover:bg-white/14"
          >
            <IconeInstagram tamanho={18} />
          </a>
        </div>
        <div className="grid grid-cols-2 gap-8 tablet:contents">
          <Coluna
            titulo="Institucional"
            itens={[
              ['Quem somos', ajuda('sobre')],
              ['Guias', caminhoLoja.guias(sigla)],
              ['Nossas lojas', ajuda('sobre')],
              ['Privacidade e cookies', ajuda('privacidade')],
              ['Termos de uso', ajuda('termos')],
            ]}
          />
          <Coluna
            titulo="Ajuda"
            itens={[
              ['Entrega e retirada', ajuda('entrega')],
              ['Trocas e devoluções', ajuda('trocas')],
              ['Regras de promoção', ajuda('promocoes')],
              ['Formas de pagamento', ajuda('pagamento')],
            ]}
          />
          <Coluna
            titulo="Para a equipe"
            itens={[
              ['Área do colaborador', caminhoLoja.colaborador],
              ['Painel dos donos', caminhoLoja.donos],
            ]}
          />
        </div>
        <div className="tablet:col-span-4 computador:col-span-1">
          <h2 className="mb-3 text-[13px] font-semibold text-white">Formas de pagamento</h2>
          <ul className="flex flex-wrap gap-1.5" aria-label="Bandeiras aceitas">
            {BANDEIRAS.map((b) => (
              <li key={b} className="rounded-[4px] bg-white px-2 py-1 text-[10px] font-bold text-loja-preto">
                {b}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-white/55">
            Pix com 5% de desconto · até 3x sem juros no cartão.{' '}
            <Link to={ajuda('pagamento')} className="font-semibold text-white underline decoration-loja-amarelo decoration-2 underline-offset-4">
              Ver todas
            </Link>
          </p>
        </div>
      </div>
      <div className="relative mx-auto grid max-w-[1200px] gap-3 border-t border-white/10 px-4 py-5 text-[11px] text-white/55 tablet:px-8 computador:px-0">
        <address className="grid gap-1 not-italic">
          {lojas.map((l) => (
            <span key={l.sigla}>
              <b className="font-semibold text-white/80">Smoke House {l.codigo}</b> · {l.endereco} · WhatsApp {l.whatsappRotulo} · CNPJ{' '}
              {l.cnpj ?? <span className="text-[#ff8a8c]">a informar</span>}
            </span>
          ))}
        </address>
        <span>© Smoke House Tabacaria · Venda proibida para menores de 18 anos</span>
      </div>
    </footer>
  )
}
