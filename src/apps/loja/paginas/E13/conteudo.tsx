/*
  Textos das páginas institucionais, vindos de smokehouse-ecommerce/src/app.js (PAGES e PAYMENTS).
  Mudanças em relação ao protótipo:
  - Formas de pagamento sem boleto (decisão P7: boleto sai do site).
  - Privacidade e cookies: texto mantido e marcado "revisão jurídica pendente" (PENDENCIAS, Jurídico).
  - Termos e Regras de promoção ganharam uma linha de resumo, como as outras páginas.
*/
import { useState, type ReactNode } from 'react'
import { BotaoLoja } from '@/ui/loja'
import { horarioTexto, LOJAS, type LojaPublica } from './lojas'

export type SlugPagina = 'entrega' | 'trocas' | 'pagamento' | 'promocoes' | 'privacidade' | 'termos' | 'sobre'

export interface PaginaInstitucional {
  slug: SlugPagina
  menu: string
  chamada: string
  titulo: [string, string]
  resumo: string
  revisaoJuridicaPendente?: boolean
  Conteudo: (props: { loja: LojaPublica | null }) => ReactNode
  contato: {
    titulo: string
    texto: (loja: LojaPublica) => string
    textoSemLoja: string
    mensagem: string
  }
}

const faleCom = (loja: LojaPublica, fim: string) => `Fale com a loja ${loja.codigo} pelo WhatsApp ${loja.whatsappRotulo} ${fim}`

/* Prazos de troca em destaque: os números do texto, para achar de relance */
const PRAZOS = [
  { prazo: '7 dias', texto: 'para desistir de compra feita pelo site ou WhatsApp' },
  { prazo: '30 dias', texto: 'para reclamar de defeito em produto não durável' },
  { prazo: '90 dias', texto: 'para reclamar de defeito em produto durável' },
]

function PrazosTroca() {
  return (
    <ul aria-label="Prazos" className="mb-8 grid gap-2.5 tablet:mb-10 tablet:grid-cols-3 tablet:gap-3">
      {PRAZOS.map((p) => (
        <li
          key={p.prazo}
          className="flex items-center gap-4 rounded-cartao border border-loja-linha bg-loja-cartao px-4 py-3 tablet:flex-col tablet:items-start tablet:gap-2 tablet:px-[18px] tablet:py-4"
        >
          <span className="font-pincel w-[88px] uppercase shrink-0 text-2xl leading-7 text-loja-verde tablet:w-auto tablet:text-[30px] tablet:leading-[34px]">
            {p.prazo}
          </span>
          <span className="text-[13px] leading-5 text-loja-secundario">{p.texto}</span>
        </li>
      ))}
    </ul>
  )
}

const FORMAS_PAGAMENTO = [
  {
    nome: 'Pix',
    texto: 'Aprovação na hora. Enviamos o QR code ou a chave Pix pelo WhatsApp da loja assim que o pedido é confirmado.',
  },
  {
    nome: 'Cartão de crédito',
    texto:
      'Até 3x sem juros a partir de R$ 60 (parcela mínima de R$ 30). Pague pelo link seguro enviado no WhatsApp ou na maquininha, na entrega ou na retirada. Aceitamos Visa, Mastercard, Elo, Hipercard, American Express e Diners.',
  },
  { nome: 'Cartão de débito', texto: 'Na maquininha, na entrega ou na retirada. Aceitamos Visa Débito, Maestro e Elo Débito.' },
  {
    nome: 'Carteira digital',
    texto:
      'Apple Pay, Google Pay e Samsung Pay por aproximação na maquininha. PicPay e Mercado Pago pelo QR code enviado no WhatsApp.',
  },
  { nome: 'Dinheiro', texto: 'Na entrega ou na retirada. Informe no checkout se precisa de troco.' },
]
const BANDEIRAS = ['Pix', 'Visa', 'Mastercard', 'Elo', 'Hipercard', 'Amex', 'Diners', 'Apple Pay', 'Google Pay', 'PicPay', 'Mercado Pago']

/** Evento que a moldura da loja escuta para abrir de novo o aviso de cookies. */
export const EVENTO_REVER_COOKIES = 'loja:rever-cookies'

function BotaoReverCookies() {
  const [pedido, setPedido] = useState(false)
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <BotaoLoja
        variante="escuro"
        className="mt-1"
        onClick={() => {
          window.dispatchEvent(new CustomEvent(EVENTO_REVER_COOKIES))
          setPedido(true)
        }}
      >
        Rever minha escolha de cookies
      </BotaoLoja>
      <span role="status" className="text-[13px] text-loja-apagado">
        {pedido ? 'O aviso de cookies abre de novo para você escolher.' : ''}
      </span>
    </p>
  )
}

export const PAGINAS: PaginaInstitucional[] = [
  {
    slug: 'entrega',
    menu: 'Entrega e retirada',
    chamada: 'Ajuda',
    titulo: ['Entrega e', 'retirada'],
    resumo: 'Você escolhe no checkout se prefere retirar na loja ou receber em casa',
    Conteudo: () => (
      <>
        <h2>Retirada na loja</h2>
        <p>
          Gratuita. Escolha o horário no checkout e apresente o número do pedido e um documento com foto. Pedidos marcados
          como "o quanto antes" ficam prontos em até 20 minutos.
        </p>
        <h2>Entrega em Petrolina</h2>
        <p>Prazo de 20 a 60 minutos dentro do horário da loja, com taxa calculada por bairro no checkout.</p>
        <h2>Entrega em Luís Eduardo Magalhães</h2>
        <p>Entrega no mesmo dia, com taxa confirmada pela loja no WhatsApp.</p>
        <div className="pg-destaque pg-atencao">
          <b>Maioridade:</b> o entregador ou o colaborador confere um documento com foto. Sem documento de pessoa maior de 18
          anos, o pedido não é entregue.
        </div>
        <p>Todos os pedidos saem em embalagem discreta, sem identificação do conteúdo.</p>
      </>
    ),
    contato: {
      titulo: 'Dúvida sobre entrega ou retirada?',
      texto: (l) => faleCom(l, 'e confirme a taxa e o prazo para o seu bairro'),
      textoSemLoja: 'Fale com a loja pelo WhatsApp e confirme a taxa e o prazo para o seu bairro',
      mensagem: 'Olá! Tenho uma dúvida sobre entrega e retirada.',
    },
  },
  {
    slug: 'trocas',
    menu: 'Trocas e devoluções',
    chamada: 'Ajuda',
    titulo: ['Trocas e', 'devoluções'],
    resumo: 'Queremos que você saia satisfeito. Estas são as regras para trocar ou devolver um produto',
    Conteudo: () => (
      <>
        <PrazosTroca />
        <h2>Arrependimento em compras pelo site</h2>
        <p>
          Compras feitas pelo site ou pelo WhatsApp podem ser canceladas em até 7 dias corridos após o recebimento, como
          garante o Código de Defesa do Consumidor. O valor pago é devolvido integralmente.
        </p>
        <h2>Produto com defeito</h2>
        <p>
          Avise a loja pelo WhatsApp com foto do problema. O prazo para reclamar é de 30 dias para produtos não duráveis e de
          90 dias para produtos duráveis, contados do recebimento. Fazemos a troca, o conserto ou a devolução do valor.
        </p>
        <h2>Comprou o item errado?</h2>
        <p>
          Se o produto estiver lacrado e sem uso, trocamos por outro da loja. Para materiais de tatuagem, consulte a equipe
          antes da compra: confirmamos a referência certa com você ou com o seu tatuador.
        </p>
        <h2>Itens estéreis e de higiene</h2>
        <p>
          Por segurança sanitária, cartuchos, agulhas e itens de uso pessoal só voltam ao estoque com a embalagem original
          lacrada.
        </p>
        <h2>Como solicitar</h2>
        <p>
          Fale com a loja onde você comprou, informe o número do pedido e o motivo. Respondemos no mesmo dia, dentro do
          horário de funcionamento.
        </p>
      </>
    ),
    contato: {
      titulo: 'Precisa trocar ou devolver?',
      texto: (l) => faleCom(l, 'e tenha o número do pedido em mãos'),
      textoSemLoja: 'Fale com a loja onde você comprou pelo WhatsApp e tenha o número do pedido em mãos',
      mensagem: 'Olá! Preciso trocar ou devolver um produto. Número do pedido: ',
    },
  },
  {
    slug: 'pagamento',
    menu: 'Formas de pagamento',
    chamada: 'Ajuda',
    titulo: ['Formas de', 'pagamento'],
    resumo: 'Aceitamos as principais formas de pagamento do mercado, no site, na entrega e no balcão das duas lojas',
    Conteudo: () => (
      <>
        {FORMAS_PAGAMENTO.map((f) => (
          <section key={f.nome} aria-label={f.nome}>
            <h2>{f.nome}</h2>
            <p>{f.texto}</p>
          </section>
        ))}
        <ul aria-label="Bandeiras aceitas" className="my-5 flex flex-wrap gap-1.5">
          {BANDEIRAS.map((b) => (
            <li
              key={b}
              className="rounded-md border border-loja-linha bg-loja-cartao px-2.5 py-1 text-[11px] font-bold uppercase leading-4 tracking-wide text-loja-texto"
            >
              {b}
            </li>
          ))}
        </ul>
        <div className="pg-destaque">O desconto de 5% vale só para o Pix e é aplicado automaticamente no checkout.</div>
      </>
    ),
    contato: {
      titulo: 'Dúvida sobre pagamento?',
      texto: (l) => faleCom(l, 'e a equipe explica a melhor forma para o seu pedido'),
      textoSemLoja: 'Fale com a loja pelo WhatsApp e a equipe explica a melhor forma para o seu pedido',
      mensagem: 'Olá! Tenho uma dúvida sobre as formas de pagamento.',
    },
  },
  {
    slug: 'promocoes',
    menu: 'Regras de promoção',
    chamada: 'Ajuda',
    titulo: ['Regras de', 'promoção'],
    resumo: 'Como funciona cada desconto do site e quando eles valem juntos',
    Conteudo: () => (
      <>
        <h2>Leve 3, pague 2 em sedas</h2>
        <p>
          Válido para as sedas marcadas com a etiqueta "3 por 2". A cada 3 unidades no carrinho, a de menor valor sai de
          graça. O desconto aparece automaticamente.
        </p>
        <h2>5% no Pix</h2>
        <p>
          Pagando no Pix, você ganha 5% de desconto sobre os produtos. O desconto vale junto com o 3 por 2 e não se aplica à
          taxa de entrega.
        </p>
        <h2>#PRIMEIRACOMPRA</h2>
        <p>5% de desconto na primeira compra pelo site, um uso por CPF. Não cumulativo com o desconto do Pix.</p>
        <p className="pg-nota">Promoções válidas enquanto durar o estoque de cada loja.</p>
      </>
    ),
    contato: {
      titulo: 'Dúvida sobre uma promoção?',
      texto: (l) => faleCom(l, 'e confirme se o desconto vale para o seu pedido'),
      textoSemLoja: 'Fale com a loja pelo WhatsApp e confirme se o desconto vale para o seu pedido',
      mensagem: 'Olá! Tenho uma dúvida sobre as promoções do site.',
    },
  },
  {
    slug: 'privacidade',
    menu: 'Privacidade e cookies',
    chamada: 'LGPD',
    titulo: ['Privacidade e', 'cookies'],
    resumo:
      'Explicamos aqui quais dados coletamos, para quê e como você controla essas informações, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018)',
    revisaoJuridicaPendente: true,
    Conteudo: () => (
      <>
        <h2>Dados que coletamos</h2>
        <ul className="pg-lista">
          <li>
            <b>No pedido:</b> nome, WhatsApp, data de nascimento e, se você escolher entrega, o endereço.
          </li>
          <li>
            <b>Na navegação:</b> páginas visitadas e produtos adicionados ao carrinho, somente se você aceitar os cookies de
            medição.
          </li>
        </ul>
        <h2>Para que usamos</h2>
        <ul className="pg-lista">
          <li>Processar, entregar e dar suporte ao seu pedido.</li>
          <li>Confirmar a maioridade, exigência legal para a venda destes produtos.</li>
          <li>Com a sua permissão, medir o uso do site e mostrar ofertas mais relevantes.</li>
        </ul>
        <h2>Com quem compartilhamos</h2>
        <p>
          Apenas com quem participa do pedido, como o entregador e o meio de pagamento, e com ferramentas de medição quando
          você autoriza. Não vendemos seus dados.
        </p>
        <h2>Cookies</h2>
        <p>
          <b>Essenciais:</b> guardam o carrinho, a loja escolhida e a confirmação de idade. <b>Medição:</b> ferramentas de
          análise e de anúncios, que só são ativadas se você aceitar. Você pode mudar a escolha a qualquer momento abaixo.
        </p>
        <BotaoReverCookies />
        <h2>Seus direitos</h2>
        <p>
          Você pode pedir acesso, correção, portabilidade ou exclusão dos seus dados, e retirar o consentimento, pelo WhatsApp
          da loja.
        </p>
      </>
    ),
    contato: {
      titulo: 'Quer pedir acesso ou exclusão dos seus dados?',
      texto: (l) => faleCom(l, 'e diga o que você precisa'),
      textoSemLoja: 'Fale com a loja pelo WhatsApp e diga o que você precisa',
      mensagem: 'Olá! Quero fazer um pedido sobre os meus dados pessoais (LGPD).',
    },
  },
  {
    slug: 'termos',
    menu: 'Termos de uso',
    chamada: 'Institucional',
    titulo: ['Termos de', 'uso'],
    resumo: 'As regras para usar o site e comprar nas lojas Smoke House',
    Conteudo: () => (
      <>
        <h2>Maioridade</h2>
        <p>
          O site e as compras são exclusivos para maiores de 18 anos. A idade é informada no acesso, validada no checkout e
          conferida com documento na entrega ou retirada.
        </p>
        <h2>Preços e estoque</h2>
        <p>
          Preços e estoque variam entre as lojas de Petrolina e de Luís Eduardo Magalhães. O pedido só é confirmado depois do
          contato da loja pelo WhatsApp.
        </p>
        <h2>Imagens</h2>
        <p>As imagens são ilustrativas. Cores e estampas podem variar conforme o lote do fabricante.</p>
        <h2>Uso responsável</h2>
        <p>Não vendemos cigarros eletrônicos. Produtos de tabacaria fazem mal à saúde.</p>
      </>
    ),
    contato: {
      titulo: 'Ficou com alguma dúvida?',
      texto: (l) => faleCom(l, 'e a equipe responde no horário da loja'),
      textoSemLoja: 'Fale com a loja pelo WhatsApp e a equipe responde no horário da loja',
      mensagem: 'Olá! Tenho uma dúvida sobre os termos de uso do site.',
    },
  },
  {
    slug: 'sobre',
    menu: 'Quem somos',
    chamada: 'Institucional',
    titulo: ['Quem', 'somos'],
    resumo:
      'A Smoke House é uma tabacaria e head shop com duas lojas: no Centro de Petrolina (PE), há 13 anos, e em Luís Eduardo Magalhães (BA)',
    Conteudo: () => (
      <>
        <p>
          Reunimos as linhas tradicionais de tabacaria, acessórios, presentes e a linha <b>Tattoo Supply</b> para tatuadores e
          estúdios. Na loja de LEM, você também encontra uma seleção de vinhos.
        </p>
        <p>
          Nosso jeito de atender é simples: você conta o que procura e um colaborador ajuda a escolher. Pelo site ou pelo
          WhatsApp, você consulta, reserva e retira na loja, ou recebe em casa.
        </p>
        <h2>Nossas lojas</h2>
        <ul aria-label="Nossas lojas" className="grid gap-3 tablet:grid-cols-2">
          {Object.values(LOJAS).map((l) => (
            <li key={l.sigla} className="rounded-cartao border border-loja-linha bg-loja-cartao p-4 text-[13px] leading-5 text-loja-secundario">
              <b className="block text-[15px] leading-6">Smoke House {l.codigo}</b>
              <span className="mt-1 block">{l.endereco}</span>
              <span className="mt-1 block">{horarioTexto(l)}</span>
              <span className="mt-1 block">
                WhatsApp {l.whatsappRotulo} · {l.nota} ★ no Google · {l.avaliacoes} avaliações
              </span>
            </li>
          ))}
        </ul>
      </>
    ),
    contato: {
      titulo: 'Fale com a gente',
      texto: (l) => `A equipe da loja ${l.codigo} responde pelo WhatsApp ${l.whatsappRotulo}, no horário da loja`,
      textoSemLoja: 'A equipe de cada loja responde pelo WhatsApp, no horário da loja',
      mensagem: 'Olá! Vim pelo site da Smoke House.',
    },
  },
]

export function paginaDoSlug(slug: string | undefined) {
  return PAGINAS.find((p) => p.slug === slug) ?? null
}
