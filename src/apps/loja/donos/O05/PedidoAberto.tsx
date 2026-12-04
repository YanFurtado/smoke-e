/*
  O05 · Pedido aberto (prévias: smokehouse-ecommerce/design/figcraft/previas/O05_*): janela no tablet e no computador,
  folha de baixo no celular. Tudo do donosPedido (itens, valores, histórico). Mudar a situação e o responsável é sempre
  pela RPC atualizar_pedido: o pedido é uma venda aberta com reserva da Frente, e concluir dá baixa no estoque e fecha
  a venda, cancelar solta a reserva. O banco recusa o que não vale (pedido já fechado, etapa que já passou) e a tela
  mostra o texto que ele devolve.
*/
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { atualizarPedido, donosPedido } from '@/lib/rpc'
import { Botao, cx, Janela, reais, SimNao } from '@/ui'
import { BotaoLoja, LinkBotaoLoja } from '@/ui/loja'
import { useSessao } from '@/lib/sessao'
import { PERMISSAO } from '../_comum/acesso'
import { comissaoDoPedido, listarEquipe, type ColaboradorEquipe, type ComissaoDoPedido, type PedidoSite } from '../_comum/dados'
import { quando, telefone } from '../_comum/formato'
import { respostaIncerta, useAcao } from '../_comum/gravacao'
import { avisarMudanca } from '../_comum/mudancas'
import { enderecoDoPedido, formaDePagamento, linkWhatsAppCliente, pedidoFechado, proximaEtapa } from '../_comum/pedido'
import { nomeDoCanal, SituacaoDoPedido } from '../_comum/situacao'
import { SelecaoLoja } from '../_comum/pecas'
import { useAgora } from '../_comum/useAgora'
import { mensagemDoErro, useDados } from '../_comum/useDados'

interface Props {
  pedidoId: string
  aoFechar: () => void
}

type Pergunta = { tipo: 'etapa'; para: 'concluido'; rotulo: string } | { tipo: 'cancelar' } | null

export function PedidoAberto({ pedidoId, aoFechar }: Props) {
  const { temPermissao } = useSessao()
  const agora = useAgora()
  const { dados: pedido, erro, carregando, recarregar } = useDados(() => donosPedido({ p_pedido_id: pedidoId }), [pedidoId])
  const [equipe, setEquipe] = useState<ColaboradorEquipe[] | null>(null)
  const [comissao, setComissao] = useState<ComissaoDoPedido | null>(null)
  const { gravando, rodar } = useAcao()
  const [aviso, setAviso] = useState<string | null>(null)
  const [falha, setFalha] = useState<string | null>(null)
  const [pergunta, setPergunta] = useState<Pergunta>(null)
  const [motivo, setMotivo] = useState('')
  const fechar = useRef<HTMLButtonElement>(null)

  const podeEquipe = temPermissao(PERMISSAO.painel)
  useEffect(() => {
    if (!podeEquipe) return
    listarEquipe('mes').then(setEquipe, () => setEquipe(null))
  }, [podeEquipe])
  const situacao = pedido?.situacao
  useEffect(() => {
    if (!pedido || situacao !== 'concluido' || !temPermissao(PERMISSAO.equipe)) {
      setComissao(null)
      return
    }
    comissaoDoPedido(pedido.id).then(setComissao, () => setComissao(null))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedido?.id, situacao])

  async function gravar(args: { situacao?: string; colaboradorId?: string; motivo?: string }, sucesso: string) {
    if (!pedido) return
    setFalha(null)
    setAviso(null)
    const id = pedido.id
    const r = await rodar(async () => {
      try {
        await atualizarPedido({ p_pedido_id: id, p_situacao: args.situacao, p_colaborador_id: args.colaboradorId, p_motivo: args.motivo || undefined })
      } catch (e) {
        if (!respostaIncerta(e)) throw e
        // Resposta perdida: o banco diz se gravou. Repetir é seguro (ele recusa etapa que já passou e pedido fechado).
        const lido = await donosPedido({ p_pedido_id: id }).catch(() => null)
        if (!lido) throw new Error('Sem resposta do servidor. Não foi possível confirmar se o pedido mudou. Confira a situação antes de tentar de novo.')
        const gravou = args.situacao ? lido.situacao === args.situacao : lido.colaborador_id === args.colaboradorId
        if (!gravou) throw new Error('Sem resposta do servidor. O pedido não mudou: tente de novo.')
      }
    })
    if (!r) return // já havia uma gravação em andamento
    setPergunta(null)
    recarregar()
    if (!r.ok) {
      setFalha(mensagemDoErro(r.erro))
      return
    }
    setAviso(sucesso)
    avisarMudanca('pedidos')
    if (args.situacao === 'concluido' || args.colaboradorId) avisarMudanca('comissoes')
  }

  const etapa = pedido ? proximaEtapa(pedido) : null
  const fechado = pedido ? pedidoFechado(pedido) : false
  const link = pedido ? linkWhatsAppCliente(pedido) : null
  const lojaDoPedido = pedido?.loja
  const doTime = useMemo(() => (equipe ?? []).filter((c) => c.ativo && c.loja === lojaDoPedido), [equipe, lojaDoPedido])

  const titulo = pedido ? `Pedido ${pedido.codigo}` : 'Pedido'
  return (
    <>
      <Janela
        aberta
        titulo={titulo}
        aoFechar={aoFechar}
        largura={560}
        fecharNoVeu
        focoInicial={fechar}
        rodape={
          <>
            <Botao ref={fechar} onClick={aoFechar}>
              Fechar
            </Botao>
            {link && (
              <LinkBotaoLoja href={link} target="_blank" rel="noopener noreferrer" variante="escuro" tamanho="normal">
                Falar com o cliente
              </LinkBotaoLoja>
            )}
          </>
        }
      >
        {erro && !pedido ? (
          <div role="alert" className="grid gap-3 text-[14px] text-loja-erro">
            <p className="font-medium">{erro}</p>
            <BotaoLoja variante="contorno" tamanho="compacto" onClick={recarregar} className="justify-self-start">
              Tentar de novo
            </BotaoLoja>
          </div>
        ) : !pedido ? (
          <p role="status" className="text-[14px] text-loja-apagado">
            {carregando ? 'Carregando…' : ''}
          </p>
        ) : (
          <div className={cx('grid gap-5 text-[14px]', carregando && 'opacity-70')}>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-loja-secundario">
              <b className="font-semibold text-loja-texto">
                <SituacaoDoPedido situacao={pedido.situacao} />
              </b>
              <span>
                {quando(pedido.criado_em, agora)} · Loja {pedido.loja} · {nomeDoCanal(pedido.origem)}
              </span>
            </p>

            {(falha || aviso) && (
              <p
                role={falha ? 'alert' : 'status'}
                className={cx('rounded-controle px-3.5 py-2.5 text-[13.5px] font-medium', falha ? 'bg-loja-erro/8 text-loja-erro' : 'bg-loja-verde/10 text-loja-verde-escuro')}
              >
                {falha ?? aviso}
              </p>
            )}

            <ul className="grid gap-2">
              {pedido.itens.map((i, n) => (
                <li key={`${i.produto_id}-${n}`} className="flex justify-between gap-4">
                  <span className="min-w-0">
                    {i.quantidade}× {i.descricao}
                  </span>
                  <span className="shrink-0">{reais(Number(i.total))}</span>
                </li>
              ))}
              <Linha ativa={Number(pedido.desconto_promocao) > 0} rotulo="Promoção 3 por 2" valor={`-${reais(Number(pedido.desconto_promocao))}`} bom />
              <Linha ativa={Number(pedido.desconto_pix) > 0} rotulo="Desconto Pix" valor={`-${reais(Number(pedido.desconto_pix))}`} bom />
              <Linha ativa={Number(pedido.taxa_entrega) > 0} rotulo="Entrega" valor={reais(Number(pedido.taxa_entrega))} />
              <li className="mt-1 flex justify-between gap-4 border-t border-loja-linha pt-3 text-[16px] font-bold">
                <span>Total</span>
                <span>{reais(Number(pedido.total))}</span>
              </li>
            </ul>

            <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
              <Dado rotulo="Cliente">
                {pedido.cliente_nome}
                <br />
                {telefone(pedido.cliente_whatsapp)}
              </Dado>
              <Dado rotulo={pedido.tipo_entrega === 'entrega' ? 'Entrega' : 'Retirada na loja'}>
                {pedido.tipo_entrega === 'entrega' ? (
                  <>
                    {enderecoDoPedido(pedido)}
                    {pedido.referencia && (
                      <>
                        <br />
                        <span className="text-loja-secundario">Ref.: {pedido.referencia}</span>
                      </>
                    )}
                  </>
                ) : (
                  (pedido.horario ?? 'O quanto antes')
                )}
              </Dado>
              <Dado rotulo="Pagamento">{formaDePagamento(pedido)}</Dado>
              {pedido.colaborador && (
                <Dado rotulo={`Comissão de ${pedido.colaborador}`}>
                  {comissao
                    ? `${reais(comissao.valor)} · ${comissao.situacao === 'paga' ? 'paga' : comissao.situacao === 'cancelada' ? 'cancelada' : 'a pagar'}`
                    : pedido.situacao === 'cancelado'
                      ? 'Sem comissão'
                      : 'Prevista, calculada ao concluir'}
                </Dado>
              )}
              {pedido.observacao && (
                <Dado rotulo="Observação" cheio>
                  {pedido.observacao}
                </Dado>
              )}
            </dl>

            <div className="grid gap-1.5">
              {doTime.length > 0 || pedido.colaborador_id ? (
                <SelecaoLoja
                  visivel
                  desativado={fechado || gravando}
                  rotulo="Colaborador responsável"
                  valor={pedido.colaborador_id ?? ''}
                  aoMudar={(v) => v && v !== pedido.colaborador_id && void gravar({ colaboradorId: v }, 'Responsável atualizado')}
                  opcoes={[
                    ...(pedido.colaborador_id ? [] : [{ valor: '', rotulo: 'Sem atendente' }]),
                    ...(pedido.colaborador_id && !doTime.some((c) => c.id === pedido.colaborador_id) ? [{ valor: pedido.colaborador_id, rotulo: pedido.colaborador ?? 'Colaborador' }] : []),
                    ...doTime.map((c) => ({ valor: c.id, rotulo: c.nome })),
                  ]}
                />
              ) : (
                <Dado rotulo="Colaborador responsável">Sem atendente</Dado>
              )}
              {fechado && <span className="sr-only">Pedido fechado: o responsável não muda mais.</span>}
            </div>

            {fechado ? (
              <p className="rounded-controle bg-loja-campo px-3.5 py-3 text-[13.5px] text-loja-secundario">
                {pedido.situacao === 'concluido'
                  ? `Concluído ${pedido.concluido_em ? quando(pedido.concluido_em, agora) : ''}${pedido.venda_numero ? ` · DAV ${pedido.venda_numero}` : ''}. O estoque da Frente já foi baixado.`
                  : 'Pedido cancelado. A reserva do estoque da Frente foi solta.'}
              </p>
            ) : (
              <div className="grid gap-2 rounded-controle bg-loja-campo p-3 tablet:flex tablet:flex-wrap tablet:items-center tablet:justify-between tablet:gap-3">
                <BotaoLoja
                  variante="verde"
                  disabled={gravando || !etapa}
                  onClick={() => etapa && (etapa.confirma ? setPergunta({ tipo: 'etapa', para: 'concluido', rotulo: etapa.rotulo }) : void gravar({ situacao: etapa.para }, `${etapa.rotulo}: feito`))}
                >
                  {etapa?.rotulo}
                </BotaoLoja>
                <button
                  type="button"
                  disabled={gravando}
                  onClick={() => setPergunta({ tipo: 'cancelar' })}
                  className="h-10 rounded-controle px-3 text-[14px] font-semibold text-loja-erro hover:bg-loja-erro/8 disabled:opacity-50"
                >
                  Cancelar pedido
                </button>
              </div>
            )}

            <details className="text-[13px] text-loja-secundario">
              <summary className="cursor-pointer font-semibold text-loja-texto">Histórico</summary>
              <ol className="mt-2 grid gap-1">
                {pedido.eventos.map((e, i) => (
                  <li key={i}>
                    <SituacaoDoPedido situacao={e.para} /> · {quando(e.criado_em, agora)}
                    {e.por ? ` · ${e.por}` : ''}
                  </li>
                ))}
              </ol>
            </details>
          </div>
        )}
      </Janela>

      <SimNao
        aberta={pergunta?.tipo === 'etapa'}
        titulo="Concluir pedido"
        pergunta={`Concluir o pedido ${pedido?.codigo ?? ''}?`}
        detalhe="Baixa o estoque da Frente de loja, fecha a venda (DAV) e gera a comissão do colaborador."
        rotuloSim="Sim, concluir"
        rotuloNao="Voltar"
        aoSim={() => void gravar({ situacao: 'concluido' }, 'Pedido concluído')}
        aoNao={() => setPergunta(null)}
      />
      <SimNao
        aberta={pergunta?.tipo === 'cancelar'}
        titulo="Cancelar pedido"
        pergunta={`Cancelar o pedido ${pedido?.codigo ?? ''}?`}
        detalhe={
          <div className="grid gap-3">
            <p>Solta a reserva do estoque da Frente. Não dá para desfazer.</p>
            <label className="grid gap-1.5 text-[13px] font-medium text-loja-secundario">
              Motivo (opcional)
              <input
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                maxLength={200}
                className="h-11 rounded-controle border-[1.5px] border-loja-linha bg-loja-cartao px-3 text-base text-loja-texto outline-none focus:border-loja-verde-botao"
              />
            </label>
          </div>
        }
        rotuloSim="Sim, cancelar"
        rotuloNao="Voltar"
        perigo
        aoSim={() => void gravar({ situacao: 'cancelado', motivo: motivo.trim() }, 'Pedido cancelado')}
        aoNao={() => setPergunta(null)}
      />
    </>
  )
}

function Linha({ ativa, rotulo, valor, bom }: { ativa: boolean; rotulo: string; valor: string; bom?: boolean }) {
  if (!ativa) return null
  return (
    <li className={cx('flex justify-between gap-4', bom && 'text-loja-verde-escuro')}>
      <span>{rotulo}</span>
      <span>{valor}</span>
    </li>
  )
}

function Dado({ rotulo, children, cheio }: { rotulo: string; children: ReactNode; cheio?: boolean }) {
  return (
    <div className={cx('min-w-0', cheio && 'col-span-2')}>
      <dt className="text-[13px] font-semibold text-loja-secundario">{rotulo}</dt>
      <dd className="mt-0.5 wrap-break-word">{children}</dd>
    </div>
  )
}

export type { PedidoSite }
