/*
  Cartão de um pedido (C03): cabeçalho que abre e fecha, linha do tempo, itens e totais (os do servidor),
  dados do cliente, comissão e as ações. Concluir e cancelar pedem uma segunda confirmação no botão.
*/
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PedidoSite } from '@/lib/rpc'
import { cx, Icone, reais } from '@/ui'
import { BotaoLoja, LinkBotaoLoja } from '@/ui/loja'
import { PilulaDaSituacao, ROTULO_DA_SITUACAO } from '../_comum/Pilula'
import { quando } from '../_comum/formato'
import {
  ACAO_DO_PASSO,
  etapasDoPedido,
  linkDoWhatsApp,
  mensagemParaOCliente,
  ORIGEM_DO_PEDIDO,
  posicaoDaEtapa,
  proximaSituacao,
  quantidadeDeItens,
  rotuloDoPagamento,
  telefoneLegivel,
  type SituacaoDeDestino,
} from './regras'

export interface ComissaoDoPedido {
  comissao: number
  situacao: 'paga' | 'a_receber' | 'prevista'
}

const ROTULO_COMISSAO: Record<ComissaoDoPedido['situacao'], string> = { paga: 'paga', a_receber: 'a receber', prevista: 'prevista' }

export interface CartaoDoPedidoProps {
  pedido: PedidoSite
  aberto: boolean
  aoAlternar: () => void
  /** Pedido da loja sem atendente: o botão é "Assumir este pedido". */
  assumir?: boolean
  comissao?: ComissaoDoPedido | null
  comissaoCarregando?: boolean
  quemAtende: string
  agora: Date
  /** Faz a ação no banco; devolve o texto de erro (ou null se deu certo). */
  aoAvancar: (pedido: PedidoSite, para: SituacaoDeDestino) => Promise<string | null>
  aoAssumir: (pedido: PedidoSite) => Promise<string | null>
  destacar?: boolean
}

function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-semibold leading-4 text-loja-secundario">{rotulo}</p>
      <p className="mt-0.5 text-sm leading-5 [overflow-wrap:anywhere]">{children}</p>
    </div>
  )
}

export function CartaoDoPedido({ pedido: p, aberto, aoAlternar, assumir, comissao, comissaoCarregando, quemAtende, agora, aoAvancar, aoAssumir, destacar }: CartaoDoPedidoProps) {
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [confirmando, setConfirmando] = useState<'concluido' | 'cancelado' | null>(null)
  const raiz = useRef<HTMLElement>(null)

  // a confirmação some sozinha se o colaborador não terminar
  useEffect(() => {
    if (!confirmando) return
    const t = setTimeout(() => setConfirmando(null), 6000)
    return () => clearTimeout(t)
  }, [confirmando])
  useEffect(() => {
    if (!aberto) {
      setConfirmando(null)
      setErro(null)
    }
  }, [aberto])
  useEffect(() => {
    if (destacar) raiz.current?.scrollIntoView?.({ block: 'center', behavior: 'auto' })
  }, [destacar])

  const etapas = etapasDoPedido(p)
  const pos = posicaoDaEtapa(p)
  const proxima = proximaSituacao(p)
  const idCorpo = `corpo-${p.id}`
  const itens = quantidadeDeItens(p)
  const retirada = p.tipo_entrega === 'retirada'

  async function executar(para: SituacaoDeDestino) {
    if (enviando) return
    setEnviando(true)
    setErro(null)
    setConfirmando(null)
    const falha = await aoAvancar(p, para)
    setErro(falha)
    setEnviando(false)
  }

  async function tomar() {
    if (enviando) return
    setEnviando(true)
    setErro(null)
    setErro(await aoAssumir(p))
    setEnviando(false)
  }

  function passo() {
    if (!proxima) return
    // concluir baixa o estoque e gera a comissão: não tem volta, então pede de novo
    if (proxima === 'concluido' && confirmando !== 'concluido') return setConfirmando('concluido')
    void executar(proxima)
  }

  return (
    <article
      ref={raiz}
      data-pedido={p.codigo}
      className={cx('min-w-0 overflow-hidden rounded-cartao border bg-loja-cartao', aberto ? 'border-loja-linha-forte' : 'border-loja-linha', destacar && 'ring-2 ring-loja-amarelo')}
    >
      <button
        type="button"
        onClick={aoAlternar}
        aria-expanded={aberto}
        aria-controls={idCorpo}
        className="grid w-full gap-x-4 gap-y-2 px-4 py-3.5 text-left tablet:grid-cols-[minmax(0,1fr)_auto] tablet:px-[18px]"
      >
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-2">
            <b className="text-[15px] font-bold">{p.codigo}</b>
            <span className="rounded-md bg-loja-campo px-2 py-0.5 text-[11px] font-semibold text-loja-secundario">{ORIGEM_DO_PEDIDO[p.origem]}</span>
            <span className="tablet:hidden">
              <PilulaDaSituacao situacao={p.situacao} />
            </span>
          </span>
          <span className="mt-1 block text-sm text-loja-secundario">
            {p.cliente_nome} · {quando(p.criado_em, agora)} · {itens} {itens === 1 ? 'item' : 'itens'} · {retirada ? 'Retirada' : 'Entrega'}
          </span>
        </span>
        <span className="flex items-center justify-between gap-3 tablet:flex-col tablet:items-end tablet:justify-start tablet:gap-1.5">
          <span className="hidden tablet:block">
            <PilulaDaSituacao situacao={p.situacao} />
          </span>
          <span className="flex items-center gap-2 font-bold tabular-nums">
            {reais(p.total)}
            <Icone nome={aberto ? 'seta-cima' : 'seta-baixo'} tamanho={18} className="text-loja-secundario" />
          </span>
        </span>
      </button>

      {aberto && (
        <div id={idCorpo} className="border-t border-loja-linha px-4 py-4 tablet:px-[18px] tablet:py-5">
          {pos >= 0 && (
            <>
              <ol aria-label="Etapas do pedido" className="relative mb-5 hidden grid-cols-5 tablet:grid">
                <span aria-hidden="true" className="absolute left-[10%] right-[10%] top-[6px] h-0.5 bg-loja-linha" />
                <span aria-hidden="true" className="absolute left-[10%] top-[6px] h-0.5 bg-loja-verde" style={{ width: `${(pos / 4) * 80}%` }} />
                {etapas.map((e, i) => (
                  <li key={e.chave} aria-current={i === pos ? 'step' : undefined} className="relative grid justify-items-center gap-2 text-xs">
                    <span className={cx('z-10 size-3.5 rounded-full', i <= pos ? 'bg-loja-verde' : 'bg-loja-linha')} />
                    <span className={i === pos ? 'font-bold text-loja-texto' : 'text-loja-apagado'}>{e.rotulo}</span>
                  </li>
                ))}
              </ol>
              <div className="mb-4 tablet:hidden">
                <div aria-hidden="true" className="grid grid-cols-5 gap-1.5">
                  {etapas.map((e, i) => (
                    <span key={e.chave} className={cx('h-1.5 rounded-full', i <= pos ? 'bg-loja-verde' : 'bg-loja-linha')} />
                  ))}
                </div>
                <p className="mt-2 flex justify-between gap-3 text-xs">
                  <b>
                    Etapa {pos + 1} de 5 · {etapas[pos].rotulo}
                  </b>
                  {proxima && <span className="text-loja-secundario">Próxima: {ROTULO_DA_SITUACAO[proxima]}</span>}
                </p>
              </div>
            </>
          )}

          <div className="grid gap-5 tablet:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="min-w-0">
              <ul className="grid gap-2 rounded-controle bg-loja-fundo p-3.5 text-sm">
                {p.itens.map((i, n) => (
                  <li key={`${i.produto_id}-${n}`} className="flex justify-between gap-4">
                    <span className="min-w-0">
                      {i.quantidade}× {i.descricao}
                    </span>
                    <span className="shrink-0 tabular-nums">{reais(i.total)}</span>
                  </li>
                ))}
                {p.desconto_promocao > 0 && (
                  <li className="flex justify-between gap-4 text-loja-verde-escuro">
                    <span>Promoção 3 por 2</span>
                    <span className="tabular-nums">-{reais(p.desconto_promocao)}</span>
                  </li>
                )}
                {p.desconto_pix > 0 && (
                  <li className="flex justify-between gap-4 text-loja-verde-escuro">
                    <span>Desconto Pix</span>
                    <span className="tabular-nums">-{reais(p.desconto_pix)}</span>
                  </li>
                )}
                {!retirada && (
                  <li className="flex justify-between gap-4">
                    <span>Entrega</span>
                    <span className="tabular-nums">{p.taxa_entrega > 0 ? reais(p.taxa_entrega) : 'Grátis'}</span>
                  </li>
                )}
                <li className="flex justify-between gap-4 border-t border-loja-linha-forte pt-2 font-bold">
                  <span>Total</span>
                  <span className="tabular-nums">{reais(p.total)}</span>
                </li>
              </ul>
            </div>
            <div className="grid min-w-0 grid-cols-2 content-start gap-x-4 gap-y-4">
              <Linha rotulo="Cliente">
                {p.cliente_nome}
                <br />
                {telefoneLegivel(p.cliente_whatsapp)}
              </Linha>
              {retirada ? (
                <Linha rotulo="Retirada">{p.horario || 'Na loja'}</Linha>
              ) : (
                <Linha rotulo="Endereço">
                  {p.rua}, {p.numero_endereco}
                  {p.complemento ? ` · ${p.complemento}` : ''}
                  <br />
                  {p.bairro}
                  {p.referencia ? ` · ${p.referencia}` : ''}
                </Linha>
              )}
              <Linha rotulo="Pagamento">{rotuloDoPagamento(p)}</Linha>
              <Linha rotulo="Sua comissão">
                {p.situacao === 'cancelado' ? '—' : comissao ? `${reais(comissao.comissao)} · ${ROTULO_COMISSAO[comissao.situacao]}` : comissaoCarregando ? '…' : '—'}
              </Linha>
              {p.observacao && (
                <div className="col-span-2">
                  <Linha rotulo="Observações">{p.observacao}</Linha>
                </div>
              )}
            </div>
          </div>

          {erro && (
            <p role="alert" className="mt-4 rounded-controle bg-[#fbe3e3] px-3.5 py-2.5 text-[13px] font-medium text-[#7d1a1f]">
              {erro}
            </p>
          )}
          {confirmando === 'concluido' && (
            <p role="status" className="mt-4 text-[13px] text-loja-secundario">
              Concluir baixa o estoque da Frente e gera a sua comissão. Não dá para desfazer: toque de novo para confirmar.
            </p>
          )}

          <div className="mt-4 grid grid-cols-2 gap-2 tablet:flex tablet:flex-wrap">
            {assumir ? (
              <BotaoLoja variante="verde" tamanho="medio" icone="pessoa" disabled={enviando} onClick={() => void tomar()} className="col-span-2">
                Assumir este pedido
              </BotaoLoja>
            ) : (
              <>
                {proxima && (
                  <BotaoLoja
                    variante="verde"
                    tamanho="medio"
                    icone="ok"
                    disabled={enviando}
                    onClick={passo}
                    className={cx('col-span-2', confirmando === 'concluido' && 'ring-2 ring-loja-amarelo ring-offset-2')}
                  >
                    {confirmando === 'concluido' ? 'Confirmar: concluir pedido' : (ACAO_DO_PASSO[proxima] ?? 'Avançar')}
                  </BotaoLoja>
                )}
                <LinkBotaoLoja
                  href={linkDoWhatsApp(p.cliente_whatsapp, mensagemParaOCliente(p, quemAtende))}
                  target="_blank"
                  rel="noopener noreferrer"
                  variante="escuro"
                  tamanho="medio"
                  icone="whats"
                >
                  <span className="tablet:hidden">WhatsApp</span>
                  <span className="hidden tablet:inline">Avisar no WhatsApp</span>
                </LinkBotaoLoja>
                {proxima && (
                  <BotaoLoja
                    variante="contorno"
                    tamanho="medio"
                    disabled={enviando}
                    onClick={() => (confirmando === 'cancelado' ? void executar('cancelado') : setConfirmando('cancelado'))}
                    className={cx('border-loja-erro! text-loja-erro!', confirmando === 'cancelado' && 'bg-loja-erro! text-white!')}
                  >
                    {confirmando === 'cancelado' ? 'Confirmar cancelamento' : 'Cancelar'}
                  </BotaoLoja>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </article>
  )
}
