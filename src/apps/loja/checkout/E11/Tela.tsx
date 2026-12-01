/*
  E11 · Checkout · pagamento (/loja/<sigla>/checkout/pagamento).
  Pix (com o desconto da loja), cartão de crédito em até 3x sem juros, débito, carteira digital e dinheiro com
  troco. Sem boleto (P7). O Pix com QR depende da API PIX: por enquanto a loja combina o pagamento pelo WhatsApp.
  "Confirmar pedido" cria o pedido em loja_criar_pedido com o uuid_local do rascunho, guarda para a E12 o que o
  servidor devolveu (itens, totais, criado_em), esvazia o carrinho e abre /loja/<sigla>/pedido/<código>.
  Pedido em dobro: depois de falha de rede ou de servidor, antes de enviar de novo a tela pergunta
  loja_pedido_por_uuid; se o pedido já chegou, segue para a E12 com ele. Se o servidor recusar com
  uuid_local_em_uso (mesmo uuid com outros itens, forma ou entrega), faz a mesma pergunta; sem pedido, uuid novo.
  Troco recusado (troco_insuficiente) aparece no campo do troco.
  Preço: vale o do loja_catalogo (useItensDoResumo), não o guardado no carrinho; o botão só libera com ele lido.
*/
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Icone, useTamanho, useTeclas } from '@/ui'
import { reais } from '@/ui/formato'
import { BotaoLoja, CampoLoja, TituloPincel } from '@/ui/loja'
import { lojaCriarPedido, lojaPedidoPorUuid, ErroRpc, type PedidoCriado } from '@/lib/rpc'
import { caminhoLoja } from '@/apps/loja/_moldura/caminhos'
import { useLojaAtual } from '@/apps/loja/_moldura/contexto'
import { IconeWhatsApp } from '@/apps/loja/_moldura/Icones'
import { caminhoCheckout } from '../_comum/caminhos'
import { EtapaFeita, Etapas, MigalhasCheckout } from '../_comum/Etapas'
import { useItensDoResumo } from '../_comum/itens'
import { FORMAS_PAGAMENTO, lerValor, rotuloPagamento } from '../_comum/pagamento'
import { gravarPedidoEnviado, montarPedido, montarPedidoEnviado } from '../_comum/pedido'
import { apagarRascunho, comUuidNovo, falhaIncerta, gravarRascunho, lerRascunho, type FormaPagamento, type PagamentoRascunho, type RascunhoPedido } from '../_comum/rascunho'
import { ResumoLateral, ResumoRecolhido } from '../_comum/Resumo'
import { calcularTotais, parcelasMaximas } from '../_comum/totais'

type Erros = Partial<Record<'troco' | 'maioridade', string>>
const ERROS_DE_CARRINHO = new Set(['sem_estoque', 'produto_indisponivel', 'carrinho_vazio', 'quantidade_invalida'])
const ERROS_DE_TROCO = new Set(['troco_insuficiente', 'troco_invalido'])

/**
  O pedido que já está no servidor com este uuid_local (últimas 24 h) ou null. Sem rede ou com erro do servidor
  a pergunta falha junto (não dá para saber); qualquer outro erro conta como "não achei" e o envio segue, porque
  o loja_criar_pedido recusa com uuid_local_em_uso se houver um pedido diferente com o mesmo uuid.
*/
async function pedidoJaCriado(uuidLocal: string): Promise<PedidoCriado | null> {
  try {
    return await lojaPedidoPorUuid({ p_uuid_local: uuidLocal })
  } catch (erro) {
    if (erro instanceof ErroRpc && falhaIncerta(erro.codigo)) throw erro
    return null
  }
}

export default function CheckoutPagamento() {
  const { loja, sigla, carrinho, colaborador, painel, abrirPainel } = useLojaAtual()
  const navegar = useNavigate()
  const celular = useTamanho() === 'celular'
  const rascunho = useRef<RascunhoPedido | null>(lerRascunho(sigla))
  const r = rascunho.current
  const anterior = r?.pagamento
  const [forma, setForma] = useState<FormaPagamento>(anterior?.forma ?? 'pix')
  const [parcelas, setParcelas] = useState(anterior?.parcelas ?? 1)
  const [troco, setTroco] = useState(anterior?.troco_para ? String(anterior.troco_para).replace('.', ',') : '')
  const [observacao, setObservacao] = useState(r?.observacao ?? '')
  const [maior, setMaior] = useState(false)
  const [erros, setErros] = useState<Erros>({})
  const [falha, setFalha] = useState<{ mensagem: string; carrinho: boolean } | null>(null)
  const [enviando, setEnviando] = useState(false)
  const refTroco = useRef<HTMLInputElement>(null)
  const refMaior = useRef<HTMLInputElement>(null)
  const refFalha = useRef<HTMLDivElement>(null)
  const enviado = useRef(false)

  const taxa = r?.entrega?.tipo === 'entrega' ? r.entrega.taxa : 0
  const { itens, estado } = useItensDoResumo(loja.codigo, carrinho.itens)
  const totais = useMemo(
    () =>
      calcularTotais(
        itens.map((i) => ({ produtoId: i.produtoId, preco: i.preco, quantidade: i.quantidade, promocao3por2: i.info?.promocao3por2 })),
        { promo3por2: loja.promo3por2, descontoPixPct: loja.descontoPixPct },
        { pix: forma === 'pix', taxaEntrega: taxa },
      ),
    [itens, loja.promo3por2, loja.descontoPixPct, forma, taxa],
  )
  // o servidor confere as parcelas sobre os produtos (sem a taxa de entrega)
  const maxParcelas = parcelasMaximas(totais.subtotal - totais.promocao)
  const parcelasValidas = forma === 'credito' ? Math.min(Math.max(1, parcelas), maxParcelas) : 1
  const pagamento: PagamentoRascunho = { forma, parcelas: parcelasValidas, troco_para: forma === 'dinheiro' ? lerValor(troco) : null }

  useEffect(() => {
    const atual = rascunho.current
    if (!atual) return
    const trocoOk = forma !== 'dinheiro' || pagamento.troco_para === null || (Number.isFinite(pagamento.troco_para) && pagamento.troco_para! >= totais.total)
    rascunho.current = gravarRascunho({ ...atual, pagamento, observacao, etapas: { ...atual.etapas, pagamento: trocoOk } })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forma, parcelasValidas, troco, observacao, totais.total])

  useEffect(() => {
    if (falha) refFalha.current?.focus()
  }, [falha])

  useTeclas({ Esc: () => navegar(caminhoLoja.inicio(sigla)) }, { ativo: !painel && !enviando })

  if (enviado.current) return null
  if (carrinho.itens.length === 0 || !r?.cliente || !r.etapas.dados) return <Navigate to={caminhoCheckout.dados(sigla)} replace />
  if (!r.entrega || !r.etapas.entrega) return <Navigate to={caminhoCheckout.entrega(sigla)} replace />

  const validar = (): Erros => {
    const e: Erros = {}
    if (forma === 'dinheiro') {
      const v = pagamento.troco_para
      if (v !== null && v !== undefined && !Number.isFinite(v)) e.troco = 'Digite só o valor, ex.: 100.'
      else if (v !== null && v !== undefined && v < totais.total) e.troco = `O valor para o troco é menor que o total (${reais(totais.total)}).`
    }
    if (!maior) e.maioridade = 'Confirme que você tem 18 anos ou mais.'
    return e
  }

  const confirmar = async (ev: FormEvent) => {
    ev.preventDefault()
    if (enviando || estado === 'carregando') return
    const e = validar()
    setErros(e)
    if (e.troco) return refTroco.current?.focus()
    if (e.maioridade) return refMaior.current?.focus()
    setFalha(null)
    setEnviando(true)
    const salvar = (novo: RascunhoPedido) => (rascunho.current = gravarRascunho(novo))
    let atual = salvar({ ...r, pagamento, observacao, etapas: { ...r.etapas, pagamento: true } })

    /** O servidor devolveu o pedido (novo, repetido ou achado pelo uuid): guarda para a E12, esvazia o carrinho e vai para ela. */
    const concluir = (criado: PedidoCriado, chegouAntes: boolean) => {
      gravarPedidoEnviado(
        montarPedidoEnviado(criado, {
          sigla,
          whatsappLoja: loja.whatsapp,
          entrega: atual.entrega!,
          pagamento,
          cliente: { nome: atual.cliente!.nome, whatsapp: atual.cliente!.whatsapp, nascimento: atual.cliente!.nascimento },
          prazoEntrega: loja.prazoEntrega,
          carrinho: carrinho.itens,
          totalNaTela: totais.total,
          chegouAntes,
        }),
      )
      // primeiro sai da tela, depois esvazia: com o carrinho vazio esta tela mandaria de volta para a E09
      enviado.current = true
      navegar(caminhoCheckout.enviado(sigla, criado.codigo), { replace: true })
      apagarRascunho(sigla)
      carrinho.limpar()
    }

    const mostrarFalha = (er: ErroRpc | null) => {
      setFalha({
        mensagem:
          er?.codigo === 'sem_conexao'
            ? 'Sem conexão com a loja. Confira a internet e toque em Confirmar de novo: o pedido não sai em dobro.'
            : er?.codigo === 'erro_servidor'
              ? 'Erro no servidor. Toque em Confirmar de novo: se o pedido já tiver chegado, ele não sai em dobro.'
              : (er?.message ?? 'Não foi possível registrar o pedido. Tente de novo.'),
        carrinho: !!er && ERROS_DE_CARRINHO.has(er.codigo),
      })
      setEnviando(false)
    }

    try {
      // houve envio sem resposta certa: o pedido pode ter chegado, então pergunta antes de criar outro
      if (atual.envioIncerto) {
        const jaCriado = await pedidoJaCriado(atual.uuidLocal)
        if (jaCriado) return concluir(jaCriado, true)
      }
      atual = salvar({ ...atual, envioIncerto: true }) // vale como incerto até o servidor responder
      concluir(await lojaCriarPedido({ p_loja: loja.codigo, p_pedido: montarPedido(atual, carrinho.itens, observacao) }), false)
    } catch (erro) {
      const er = erro instanceof ErroRpc ? erro : null
      if (er?.codigo === 'uuid_local_em_uso') {
        // este uuid já tem um pedido diferente: se ele existe, é o que vale; senão, uuid novo e a pessoa confirma de novo
        try {
          const jaCriado = await lojaPedidoPorUuid({ p_uuid_local: atual.uuidLocal })
          if (jaCriado) return concluir(jaCriado, true)
        } catch (falhaConsulta) {
          return mostrarFalha(falhaConsulta instanceof ErroRpc ? falhaConsulta : null)
        }
        salvar(comUuidNovo(atual))
        setFalha({ mensagem: 'Não encontramos o seu pedido anterior. Confira o pedido e toque em Confirmar de novo.', carrinho: false })
        return setEnviando(false)
      }
      if (!falhaIncerta(er?.codigo)) salvar({ ...atual, envioIncerto: false }) // recusa de regra: o servidor desfez tudo
      if (er && ERROS_DE_TROCO.has(er.codigo)) {
        setErros((x) => ({ ...x, troco: er.message }))
        setEnviando(false)
        setTimeout(() => refTroco.current?.focus(), 0) // o campo estava desligado enquanto enviava
        return
      }
      mostrarFalha(er)
    }
  }

  const ent = r.entrega
  const resumoEntrega =
    ent.tipo === 'retirada'
      ? `Retirada na loja ${loja.codigo} · ${ent.horario ?? ''}`
      : `Entrega em ${ent.rua}, ${ent.numero}${ent.complemento ? ` · ${ent.complemento}` : ''} · ${ent.bairro} · ${loja.prazoEntrega}`
  const nota =
    forma === 'pix'
      ? `com ${loja.descontoPixPct}% de desconto no Pix`
      : forma === 'credito' && parcelasValidas > 1
        ? `em ${parcelasValidas}x de ${reais(totais.total / parcelasValidas)} sem juros no cartão`
        : rotuloPagamento(pagamento, totais.total)
  const resumo = {
    codigoLoja: loja.codigo,
    itens,
    totais,
    descontoPixPct: loja.descontoPixPct,
    entrega: ent.tipo === 'retirada' ? { rotulo: 'Retirada na loja', valor: 'Grátis' } : { rotulo: `Entrega · ${ent.bairro}`, valor: reais(taxa) },
    semDados: estado === 'sem_dados',
    carregando: estado === 'carregando',
    colaborador: colaborador?.nome ?? null,
    editarCarrinho: () => abrirPainel('carrinho'),
    totalFinal: { valor: totais.total, nota },
  }
  const textoBotao = enviando ? 'Enviando pedido…' : celular ? 'Confirmar pedido' : `Confirmar pedido · ${reais(totais.total)}`

  return (
    <div className="mx-auto max-w-[1264px] px-4 pt-4 pb-12 tablet:px-8 tablet:pt-8" data-tela="E11">
      <MigalhasCheckout inicio={caminhoLoja.inicio(sigla)} />

      <div className="mt-4 grid gap-6 tablet:grid-cols-[minmax(0,1fr)_316px] computador:grid-cols-[minmax(0,1fr)_380px] computador:gap-8">
        <div className="min-w-0">
          <TituloPincel como="h1" tamanho="pagina">
            Finalizar <em>pedido</em>
          </TituloPincel>
          <Etapas atual={3} />

          {celular && (
            <div className="mt-4">
              <ResumoRecolhido {...resumo} />
            </div>
          )}

          <div className="mt-4 grid gap-4 tablet:mt-6">
            <EtapaFeita titulo="1. Seus dados" alterar={caminhoCheckout.dados(sigla)} rotuloAlterar="Alterar seus dados">
              {r.cliente.nome} · {r.cliente.whatsapp}
            </EtapaFeita>
            <EtapaFeita titulo="2. Entrega ou retirada" alterar={caminhoCheckout.entrega(sigla)} rotuloAlterar="Alterar entrega ou retirada">
              {resumoEntrega}
            </EtapaFeita>
          </div>

          <form noValidate onSubmit={confirmar} aria-labelledby="e11-titulo" aria-busy={enviando} className="mt-4 rounded-cartao border-[1.5px] border-loja-verde-botao bg-loja-cartao p-4 tablet:p-6">
            <h2 id="e11-titulo" className="text-lg font-semibold tablet:text-xl">
              3. Pagamento
            </h2>

            <fieldset className="mt-4" disabled={enviando}>
              <legend className="sr-only">Forma de pagamento</legend>
              <div className="grid gap-3 tablet:grid-cols-2">
                {FORMAS_PAGAMENTO.map((f) => {
                  const on = f.forma === forma
                  return (
                    <label
                      key={f.forma}
                      className={`relative flex min-h-[68px] cursor-pointer items-start gap-3 rounded-cartao border-[1.5px] px-4 py-3.5 transition-colors ${
                        on ? 'border-loja-verde-botao bg-app-suave' : 'border-loja-linha bg-loja-cartao hover:border-loja-linha-forte'
                      }`}
                    >
                      <input type="radio" name="forma" value={f.forma} checked={on} onChange={() => setForma(f.forma)} className="mt-1 size-[18px] shrink-0 accent-loja-verde-botao" />
                      <span className="min-w-0 pr-10">
                        <span className="block text-[15px] font-semibold">{f.nome}</span>
                        <span className="mt-0.5 block text-[13px] text-loja-secundario">
                          {f.forma === 'pix' ? `${loja.descontoPixPct}% de desconto · a loja combina o pagamento pelo WhatsApp` : f.detalhe}
                        </span>
                      </span>
                      {f.forma === 'pix' && loja.descontoPixPct > 0 && (
                        <span className="absolute top-3 right-3 rounded-[4px] bg-loja-amarelo px-1.5 py-0.5 text-[11px] font-bold text-loja-preto">-{loja.descontoPixPct}%</span>
                      )}
                    </label>
                  )
                })}
              </div>
            </fieldset>

            {forma === 'credito' && (
              <fieldset className="mt-5" disabled={enviando}>
                <legend className="text-[13px] font-medium text-loja-secundario">Parcelamento</legend>
                <div className="mt-2 grid gap-2 tablet:grid-cols-3">
                  {Array.from({ length: maxParcelas }, (_, i) => i + 1).map((n) => (
                    <label
                      key={n}
                      className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-controle border-[1.5px] px-3.5 text-sm ${
                        parcelasValidas === n ? 'border-loja-verde-botao bg-app-suave font-semibold' : 'border-loja-linha bg-loja-cartao'
                      }`}
                    >
                      <input type="radio" name="parcelas" value={n} checked={parcelasValidas === n} onChange={() => setParcelas(n)} className="accent-loja-verde-botao" />
                      {n}x de {reais(totais.total / n)}
                      {n > 1 ? ' sem juros' : ''}
                    </label>
                  ))}
                </div>
                {maxParcelas === 1 && <p className="mt-2 text-[13px] text-loja-secundario">Parcelamento em até 3x sem juros a partir de R$ 60.</p>}
              </fieldset>
            )}

            {forma === 'dinheiro' && (
              <CampoLoja
                ref={refTroco}
                className="mt-5 tablet:max-w-[260px]"
                rotulo="Troco para quanto?"
                name="troco"
                inputMode="decimal"
                placeholder="Ex.: 100"
                ajuda="Deixe em branco se não precisa de troco"
                value={troco}
                erro={erros.troco}
                disabled={enviando}
                onChange={(e) => setTroco(e.target.value)}
              />
            )}

            <div className="mt-5 flex flex-col gap-1.5">
              <label htmlFor="e11-obs" className="text-[13px] font-medium text-loja-secundario">
                Observações
              </label>
              <textarea
                id="e11-obs"
                name="observacao"
                rows={2}
                maxLength={500}
                placeholder="Opcional"
                value={observacao}
                disabled={enviando}
                onChange={(e) => setObservacao(e.target.value)}
                className="min-h-16 w-full rounded-controle border-[1.5px] border-loja-linha bg-loja-cartao px-3.5 py-3 text-base outline-none placeholder:text-loja-apagado focus:border-loja-verde-botao focus:shadow-[0_0_0_3px_rgb(52_146_94/0.15)] tablet:text-[15px]"
              />
            </div>

            <label className={`mt-5 flex cursor-pointer items-start gap-3 rounded-controle px-4 py-3 text-sm ${erros.maioridade ? 'bg-[#fbe9e9] text-loja-erro' : 'bg-loja-campo'}`}>
              <input
                ref={refMaior}
                type="checkbox"
                checked={maior}
                disabled={enviando}
                aria-invalid={erros.maioridade ? true : undefined}
                aria-describedby={erros.maioridade ? 'e11-maior-erro' : undefined}
                onChange={(e) => {
                  setMaior(e.target.checked)
                  if (e.target.checked) setErros((x) => ({ ...x, maioridade: undefined }))
                }}
                className="mt-0.5 size-[18px] shrink-0 accent-loja-verde-botao"
              />
              <span>Confirmo que tenho 18 anos ou mais e vou apresentar documento com foto</span>
            </label>
            {erros.maioridade && (
              <p id="e11-maior-erro" className="mt-1.5 text-[13px] text-loja-erro">
                {erros.maioridade}
              </p>
            )}

            {falha && (
              <div ref={refFalha} tabIndex={-1} role="alert" className="mt-5 rounded-controle border border-loja-erro/40 bg-[#fbe9e9] px-4 py-3 text-sm text-loja-texto outline-none">
                <p className="flex gap-2">
                  <Icone nome="aviso" tamanho={18} className="mt-0.5 text-loja-erro" />
                  {falha.mensagem}
                </p>
                {falha.carrinho && (
                  <BotaoLoja variante="contorno" tamanho="compacto" className="mt-3" onClick={() => abrirPainel('carrinho')}>
                    Editar carrinho
                  </BotaoLoja>
                )}
              </div>
            )}

            {celular ? (
              <div className="mt-5 border-t border-loja-linha pt-4">
                <p className="flex gap-2 text-xs text-loja-secundario">
                  <IconeWhatsApp tamanho={14} />O pedido vai para o WhatsApp da loja {loja.codigo}, que confirma o pagamento e a entrega
                </p>
                <div className="mt-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs text-loja-apagado">{forma === 'credito' && parcelasValidas > 1 ? `Total · ${parcelasValidas}x de ${reais(totais.total / parcelasValidas)}` : forma === 'pix' ? 'Total no Pix' : 'Total'}</p>
                    <p className="text-2xl font-semibold">{reais(totais.total)}</p>
                  </div>
                  <BotaoLoja type="submit" variante="verde" tamanho="medio" disabled={enviando || estado === 'carregando'} className="min-w-40">
                    {textoBotao}
                  </BotaoLoja>
                </div>
              </div>
            ) : (
              <>
                <BotaoLoja type="submit" variante="verde" tamanho="medio" disabled={enviando || estado === 'carregando'} className="mt-5">
                  {!enviando && <IconeWhatsApp tamanho={18} />}
                  {textoBotao}
                </BotaoLoja>
                <p className="mt-3 flex gap-2 text-xs text-loja-secundario">
                  <IconeWhatsApp tamanho={14} />O pedido vai para o WhatsApp da loja {loja.codigo}, que confirma o pagamento e a entrega
                </p>
              </>
            )}
          </form>
        </div>

        {!celular && (
          <div className="tablet:sticky tablet:top-[calc(var(--loja-topo,0px)+16px)] tablet:self-start">
            <ResumoLateral {...resumo} />
          </div>
        )}
      </div>
    </div>
  )
}
