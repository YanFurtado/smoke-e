/*
  E12 · Pedido enviado (/loja/<sigla>/pedido/<código>).
  O pedido já está registrado (E11, loja_criar_pedido). Aqui: número, hora do servidor (criado_em), resumo com os
  itens e totais que o servidor gravou, próximos passos e o botão que abre o WhatsApp da loja com a mensagem que o
  servidor montou (interno.mensagem_pedido). "Copiar pedido" para quem prefere colar. Avisa quando o pedido do
  servidor não é o que a tela montou. Guardar nome, WhatsApp e nascimento para a próxima compra só com a caixa marcada.
  Sem o pedido neste aparelho (link aberto em outro lugar), mostra o número e o WhatsApp da loja.
*/
import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Icone, useTamanho, useTeclas, type NomeIcone } from '@/ui'
import { reais } from '@/ui/formato'
import { BotaoLoja, LinkBotaoLoja, TituloPincel, classesBotaoLoja } from '@/ui/loja'
import { caminhoLoja } from '@/apps/loja/_moldura/caminhos'
import { useLojaAtual } from '@/apps/loja/_moldura/contexto'
import { IconeWhatsApp } from '@/apps/loja/_moldura/Icones'
import { rotuloPagamento } from '../_comum/pagamento'
import { lerPedidoEnviado, type PedidoEnviado } from '../_comum/pedido'
import { esquecerClienteSalvo, gravarClienteSalvo, lerClienteSalvo } from '../_comum/rascunho'

/** As duas lojas ficam em UTC-3 sem horário de verão (PE e BA). */
const FUSO = 'America/Recife'

/** "01/12/2026 às 15:20" na hora da loja; null se o servidor mandou uma data que não dá para ler. */
export function dataHoraDoPedido(iso: string): string | null {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const data = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric' }).format(d)
  const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d)
  return `${data} às ${hora}`
}

export const linkWhatsAppPedido = (whatsapp: string, mensagem: string) => `https://wa.me/${whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(mensagem)}`

/** *negrito* do WhatsApp em <b>, uma linha por vez. */
function MensagemFormatada({ texto }: { texto: string }) {
  return (
    <>
      {texto.split('\n').map((linha, i) => (
        <span key={i} className="block min-h-[1em]">
          {linha.split(/(\*[^*]+\*)/g).map((pedaco, j) =>
            /^\*[^*]+\*$/.test(pedaco) ? (
              <b key={j} className="font-semibold">
                {pedaco.slice(1, -1)}
              </b>
            ) : (
              pedaco
            ),
          )}
        </span>
      ))}
    </>
  )
}

function Passo({ icone, titulo, children }: { icone: NomeIcone | 'whats'; titulo: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-app-suave text-loja-verde-escuro">
        {icone === 'whats' ? <IconeWhatsApp tamanho={16} /> : <Icone nome={icone} tamanho={16} />}
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold">{titulo}</p>
        <p className="text-[13px] leading-5 text-loja-secundario">{children}</p>
      </div>
    </li>
  )
}

function textoPagamento(p: PedidoEnviado): string {
  if (p.conferir?.pagamentoDiferente) return 'Pela forma de pagamento escrita na mensagem do pedido'
  const onde = p.entrega.tipo === 'entrega' ? 'na entrega' : 'na retirada'
  switch (p.pagamento.forma) {
    case 'pix':
      return 'A loja manda a chave Pix pelo WhatsApp'
    case 'credito':
      return `Link seguro do cartão no WhatsApp ou maquininha ${onde}`
    case 'debito':
    case 'carteira':
      return `Na maquininha, ${onde}`
    default:
      return p.pagamento.troco_para ? `Em dinheiro ${onde}, com troco para ${reais(p.pagamento.troco_para)}` : `Em dinheiro ${onde}`
  }
}

function SemPedido({ codigo }: { codigo: string }) {
  const { loja, sigla } = useLojaAtual()
  return (
    <div className="mx-auto max-w-[760px] px-4 py-10 tablet:px-8 tablet:py-14" data-tela="E12">
      <TituloPincel como="h1" tamanho="pagina">
        Pedido <em>{codigo}</em>
      </TituloPincel>
      <p className="mt-3 text-[15px] leading-6 text-loja-secundario">
        Os detalhes deste pedido ficam no aparelho em que ele foi feito. Para saber como ele está, fale com a loja {loja.codigo} pelo WhatsApp e diga o número.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <LinkBotaoLoja
          variante="verde"
          tamanho="medio"
          href={linkWhatsAppPedido(loja.whatsapp, `Olá, Smoke House ${loja.codigo}! Quero saber do meu pedido ${codigo}.`)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <IconeWhatsApp tamanho={18} />
          Falar com a loja
        </LinkBotaoLoja>
        <Link to={caminhoLoja.inicio(sigla)} className={classesBotaoLoja({ variante: 'escuro', tamanho: 'medio' })}>
          Voltar para a loja
        </Link>
      </div>
    </div>
  )
}

export default function PedidoEnviadoTela() {
  const { codigo = '' } = useParams()
  const { loja, sigla, avisar, painel } = useLojaAtual()
  const navegar = useNavigate()
  const celular = useTamanho() === 'celular'
  const [pedido] = useState(() => lerPedidoEnviado(codigo))
  const [lembrar, setLembrar] = useState(() => {
    const salvo = lerClienteSalvo()
    return !!salvo && !!pedido && salvo.whatsapp.replace(/\D/g, '') === pedido.cliente.whatsapp.replace(/\D/g, '')
  })

  useTeclas({ Esc: () => navegar(caminhoLoja.inicio(sigla)) }, { ativo: !painel })

  if (!pedido || pedido.sigla !== sigla) return <SemPedido codigo={codigo} />

  const whats = linkWhatsAppPedido(pedido.whatsappLoja || loja.whatsapp, pedido.mensagemWhatsApp)
  const entrega = pedido.entrega
  const entregaDiferente = !!pedido.conferir?.entregaDiferente
  const pagamentoDiferente = !!pedido.conferir?.pagamentoDiferente
  const destino = entregaDiferente ? 'a entrega ou a retirada' : entrega.tipo === 'entrega' ? 'a entrega' : 'a retirada'
  const criadoEm = dataHoraDoPedido(pedido.criadoEm)

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(pedido.mensagemWhatsApp)
      avisar('Pedido copiado. Cole no WhatsApp da loja.')
    } catch {
      avisar('Não foi possível copiar. Selecione a mensagem e copie.')
    }
  }

  const mudarLembrar = (marcado: boolean) => {
    setLembrar(marcado)
    if (marcado) gravarClienteSalvo(pedido.cliente)
    else esquecerClienteSalvo()
  }

  const botaoWhats = (
    <LinkBotaoLoja variante="verde" tamanho={celular ? 'grande' : 'medio'} larguraTotal={celular} href={whats} target="_blank" rel="noopener noreferrer">
      <IconeWhatsApp tamanho={18} />
      Enviar pelo WhatsApp
    </LinkBotaoLoja>
  )

  return (
    <div className="mx-auto max-w-[1264px] px-4 pt-6 pb-12 tablet:px-8 tablet:pt-10" data-tela="E12">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)] lg:gap-10 computador:grid-cols-[minmax(0,660px)_minmax(0,440px)] computador:justify-between">
        <div className="min-w-0">
          <span aria-hidden className="grid size-14 place-items-center rounded-full bg-loja-verde-botao text-white tablet:size-16">
            <Icone nome="ok" tamanho={30} />
          </span>
          <TituloPincel como="h1" tamanho="pagina" className="mt-5">
            Pedido <em>registrado!</em>
          </TituloPincel>
          <p className="mt-3 flex items-center gap-3 text-sm text-loja-secundario">
            Número do pedido
            <span className="rounded-controle bg-loja-amarelo px-2.5 py-1 text-[15px] font-bold text-loja-preto" data-codigo>
              {pedido.codigo}
            </span>
          </p>
          {criadoEm && (
            <p className="mt-1.5 text-[13px] text-loja-secundario">
              Registrado em <time dateTime={pedido.criadoEm}>{criadoEm}</time>
            </p>
          )}
          <p className="mt-3 max-w-[46ch] text-[15px] leading-6">
            Envie o pedido pelo WhatsApp da loja {loja.codigo} para confirmar o pagamento e {destino}
          </p>

          {pedido.chegouAntes && (
            <p role="status" className="mt-5 flex gap-2.5 rounded-controle bg-app-suave px-4 py-3 text-sm text-loja-verde-escuro">
              <Icone nome="ok" tamanho={18} className="mt-0.5 shrink-0" />
              <span>
                <b className="font-semibold">Seu pedido anterior já tinha chegado.</b> Este é o pedido registrado na loja; ele não foi criado de novo.
              </span>
            </p>
          )}

          {pedido.conferir && (
            <div role="alert" className="mt-5 flex gap-2.5 rounded-controle border border-loja-erro/40 bg-[#fbe9e9] px-4 py-3 text-sm text-loja-texto">
              <Icone nome="aviso" tamanho={18} className="mt-0.5 shrink-0 text-loja-erro" />
              <div>
                <p className="font-semibold">Confira antes de enviar</p>
                <p className="mt-0.5 leading-5">
                  {pedido.conferir.totalDiferente && (
                    <>
                      O total deste pedido é {reais(pedido.total)}, e a tela de pagamento mostrava {reais(pedido.conferir.totalNaTela)}.{' '}
                    </>
                  )}
                  {pedido.conferir.itensDiferentes && <>Os itens do pedido registrado não são os do seu carrinho. </>}
                  {pedido.conferir.pagamentoDiferente && <>A forma de pagamento do pedido registrado não é a que você escolheu agora. </>}
                  {pedido.conferir.entregaDiferente && <>A entrega ou retirada do pedido registrado não é a que você escolheu agora. </>}
                  O pedido que vale é o que está registrado na loja, com a mensagem que aparece aqui. Se não for o que você queria, avise a loja pelo WhatsApp.
                </p>
              </div>
            </div>
          )}

          <section aria-label="Resumo do pedido" className="mt-6 rounded-cartao border border-loja-linha bg-loja-cartao p-4 tablet:p-5">
            <ul className="grid gap-2 text-sm">
              {pedido.itens.map((i, n) => (
                <li key={`${n}-${i.produtoId}`} className="flex justify-between gap-4">
                  <span>
                    {i.quantidade}× {i.nome}
                  </span>
                  <span className="shrink-0">{reais(i.total)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-4 grid gap-2 border-t border-loja-linha pt-4 text-sm">
              {pedido.totais.promocao > 0 && (
                <div className="flex justify-between gap-4 text-loja-verde-escuro">
                  <dt>Promoção 3 por 2</dt>
                  <dd>-{reais(pedido.totais.promocao)}</dd>
                </div>
              )}
              {pedido.totais.descontoPix > 0 && (
                <div className="flex justify-between gap-4 text-loja-verde-escuro">
                  <dt>Desconto Pix</dt>
                  <dd>-{reais(pedido.totais.descontoPix)}</dd>
                </div>
              )}
              <div className="flex justify-between gap-4 text-loja-secundario">
                <dt>{entregaDiferente ? 'Entrega ou retirada' : entrega.tipo === 'entrega' ? `Entrega · ${entrega.bairro}` : `Retirada · ${entrega.horario ?? ''}`}</dt>
                <dd className="text-loja-texto">{pedido.totais.taxaEntrega > 0 ? reais(pedido.totais.taxaEntrega) : 'Grátis'}</dd>
              </div>
            </dl>
            <div className="mt-4 flex items-start justify-between gap-4 border-t border-loja-linha pt-4">
              <div>
                <p className="text-base font-semibold">Total</p>
                {!pagamentoDiferente && <p className="text-[13px] text-loja-secundario">{rotuloPagamento(pedido.pagamento, pedido.total)}</p>}
              </div>
              <p className="text-[22px] font-bold">{reais(pedido.total)}</p>
            </div>
          </section>

          <section aria-labelledby="e12-passos" className="mt-6">
            <h2 id="e12-passos" className="text-base font-semibold">
              Próximos passos
            </h2>
            <ol className="mt-3 grid gap-4">
              <Passo icone="whats" titulo="Envie pelo WhatsApp">
                A mensagem já sai pronta para a loja {loja.codigo}
              </Passo>
              <Passo icone="moeda" titulo="A loja confirma o pagamento">
                {textoPagamento(pedido)}
              </Passo>
              {entregaDiferente ? (
                <Passo icone="loja" titulo="Entrega ou retirada">
                  Como está na mensagem do pedido. Tenha um documento com foto de maior de 18 anos
                </Passo>
              ) : entrega.tipo === 'entrega' ? (
                <Passo icone="caminhao" titulo={`Entrega em ${pedido.prazoEntrega}`}>
                  O entregador confere um documento com foto de maior de 18 anos
                </Passo>
              ) : (
                <Passo icone="loja" titulo={`Retirada · ${entrega.horario ?? 'o quanto antes'}`}>
                  Apresente o número do pedido e um documento com foto de maior de 18 anos
                </Passo>
              )}
            </ol>
          </section>

          <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-controle bg-loja-campo px-4 py-3 text-sm">
            <input type="checkbox" checked={lembrar} onChange={(e) => mudarLembrar(e.target.checked)} className="mt-0.5 size-[18px] shrink-0 accent-loja-verde-botao" />
            <span>
              Lembrar meu nome, WhatsApp e data de nascimento neste aparelho para a próxima compra
              <span className="block text-xs text-loja-apagado">Fica só neste navegador. Desmarque para apagar.</span>
            </span>
          </label>

          <div className="mt-6 flex flex-wrap gap-3">
            {!celular && botaoWhats}
            <BotaoLoja variante="contorno" tamanho="medio" onClick={copiar} className={celular ? 'flex-1' : ''}>
              Copiar pedido
            </BotaoLoja>
            <Link to={caminhoLoja.inicio(sigla)} className={`${classesBotaoLoja({ variante: 'escuro', tamanho: 'medio' })} ${celular ? 'flex-1' : ''}`}>
              Voltar para a loja
            </Link>
          </div>
          {celular && <div className="mt-3">{botaoWhats}</div>}
        </div>

        {!celular && (
          <aside aria-label="Mensagem que vai para a loja" className="min-w-0 lg:pt-2">
            <p className="text-[13px] font-semibold text-loja-secundario">Mensagem que vai para a loja</p>
            <div className="mt-3 overflow-hidden rounded-[16px] bg-[#efeae2]">
              <div className="loja-escuro flex items-center gap-3 bg-loja-preto px-4 py-3 text-white">
                <span aria-hidden className="grid size-9 place-items-center rounded-full bg-loja-verde-botao text-[11px] font-bold">
                  {loja.codigo}
                </span>
                <div>
                  <p className="text-sm font-semibold">Smoke House {loja.codigo}</p>
                  <p className="text-[11px] text-white/70">{loja.whatsappRotulo}</p>
                </div>
              </div>
              <div className="p-4 pl-8 tablet:pl-10">
                <div className="rounded-[10px] bg-[#d9fdd3] px-3.5 py-3 text-[13px] leading-[19px] text-loja-texto shadow-[0_1px_1px_rgb(0_0_0/0.08)]" data-mensagem>
                  <MensagemFormatada texto={pedido.mensagemWhatsApp} />
                  <span className="mt-1 block text-right text-[11px] text-loja-apagado">agora</span>
                </div>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  )
}
