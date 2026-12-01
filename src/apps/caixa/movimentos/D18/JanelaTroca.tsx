// D18 · Troca (P11): a janela registra só os itens devolvidos, pelo valor pago de fato (desconto da venda já aplicado),
// e o banco gera o Crédito de troca na venda aberta (aparece no F3); os produtos novos são lançados na própria venda.
// O ticket (T + número da venda) acha o DAV; com "exigir ticket" ligado só vale o ticket daquela venda. Fora do prazo ou
// com senha ligada o banco pede a senha do supervisor (chave em ErroRpc.detalhe): a janela passa ao passo da senha.
// A sobra sem produto novo vira crédito do cliente ao finalizar, e isso exige cliente identificado (F1).
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Aviso, Botao, Campo, cx, Icone, Janela, Marcacao, reais, useTeclas } from '@/ui'
import { ErroRpc } from '@/lib/rpc'
import { caminhoDaTela, useSessaoCaixa } from '@/apps/caixa/_moldura'
import { IdentificarCliente } from '@/apps/caixa/clientes/D13'
import { CadastroRapido } from '@/apps/caixa/clientes/D14'
import { Passos } from '../D16/Passos'
import { CamposSupervisor, useSupervisor } from '../D16/supervisor'
import type { PropsJanelaVenda } from '../D16/tipos'
import {
  abrirVendaDoTerminal,
  acharDavPorNumero,
  colocarClienteNaVenda,
  lerItens,
  lerRegras,
  lerVenda,
  trocar,
  trocasAbertasDaVenda,
  type ItemTrocavel,
  type RegrasTroca,
  type VendaDetalhe,
} from './banco'
import {
  CODIGOS_INCERTOS,
  CODIGOS_SENHA,
  creditoDaTroca,
  dataDoServidor,
  descontoDaVenda,
  motivoDaSenha,
  numeroDoTicket,
  temParcelaEmAberto,
  ticketDoBanco,
  ticketNaTela,
  trocaGravada,
  type TrocaDaVenda,
} from './regras'

export interface ResultadoTroca {
  trocaId: string
  /** Crédito de troca que entrou na venda aberta. */
  valor: number
  vendaDestinoId: string
  /** Número do DAV de onde vieram os itens. */
  vendaOrigemNumero: number
}

export interface PropsJanelaTroca extends Partial<Pick<PropsJanelaVenda, 'vendaId' | 'aoConcluir'>> {
  aberta: boolean
  aoFechar: () => void
  /**
   * Venda aberta que recebe o crédito (a que está na tela de venda, D04). Sem ela a janela usa a venda vazia do
   * terminal (ou abre uma) e, ao confirmar, leva o operador de volta à venda.
   */
  vendaDestinoId?: string | null
  /** Gravou: o id da troca, o valor e a venda que recebeu o crédito (a venda relê o cupom). */
  aoTrocar?: (resultado: ResultadoTroca) => void
}

const numero6 = (n: number) => String(n).padStart(6, '0')
const mensagem = (e: unknown) => (e instanceof ErroRpc || e instanceof Error ? e.message : 'Erro no servidor. Tente de novo')
const num = (n: number) => reais(n, { simbolo: false })

export function JanelaTroca({ aberta, ...p }: PropsJanelaTroca) {
  if (!aberta) return null
  return <Aberta {...p} />
}

function Aberta({ vendaId, vendaDestinoId = null, aoFechar, aoConcluir, aoTrocar }: Omit<PropsJanelaTroca, 'aberta'>) {
  const idForm = useId()
  const navegar = useNavigate()
  const sessao = useSessaoCaixa()
  const sup = useSupervisor()
  const campoTicket = useRef<HTMLInputElement>(null)
  const campoSenha = useRef<HTMLInputElement>(null)
  const destinoGarantido = useRef<string | null>(vendaDestinoId)
  // Trava síncrona contra duplo envio (Enter duas vezes, clique + Enter): o estado `enviando` só vale no próximo render.
  const emVoo = useRef(false)
  // A mesma troca em todas as tentativas: mesmo uuid (idempotência no banco) e as trocas abertas de antes do primeiro envio.
  const uuidLocal = useRef<string | null>(null)
  const trocasDeAntes = useRef<TrocaDaVenda[] | null>(null)
  const lojaId = sessao.loja?.id ?? null

  const [regras, setRegras] = useState<RegrasTroca | null>(null)
  const [origemId, setOrigemId] = useState<string | null>(vendaId ?? null)
  const [venda, setVenda] = useState<VendaDetalhe | null>(null)
  const [itens, setItens] = useState<ItemTrocavel[]>([])
  const [qtds, setQtds] = useState<Record<string, number>>({})
  const [ticket, setTicket] = useState('')
  const [erroTicket, setErroTicket] = useState<string | undefined>()
  const [erro, setErro] = useState<string | null>(null)
  const [buscando, setBuscando] = useState(false)
  const [passo, setPasso] = useState<1 | 2>(1)
  const [enviando, setEnviando] = useState(false)
  // Sem resposta do servidor: a troca pode ter sido gravada. O botão só volta depois de conferir.
  const [incerto, setIncerto] = useState<{ destinoId: string; credito: number } | null>(null)
  const [clienteDestino, setClienteDestino] = useState<{ id: string; nome: string } | null>(null)
  const [f1, setF1] = useState(false)
  const [f2, setF2] = useState<string | null>(null)

  useEffect(() => {
    if (!lojaId) return
    lerRegras(lojaId)
      .then(setRegras)
      .catch((e) => setErro(mensagem(e)))
  }, [lojaId])

  // Venda de origem: itens, preço de tabela, cliente e data limite.
  const carregar = useCallback(async (id: string) => {
    try {
      const [v, i] = await Promise.all([lerVenda(id), lerItens(id)])
      setVenda(v)
      setItens(i)
      setQtds({})
      setErro(null)
      uuidLocal.current = null
      trocasDeAntes.current = null
    } catch (e) {
      setErro(mensagem(e))
    }
  }, [])
  useEffect(() => {
    if (origemId) void carregar(origemId)
  }, [origemId, carregar])

  // Cliente que já está na venda aberta (vem da tela de venda).
  useEffect(() => {
    if (!vendaDestinoId) return
    lerVenda(vendaDestinoId)
      .then((v) => setClienteDestino(v.cliente ? { id: v.cliente.id, nome: v.cliente.nome } : null))
      .catch(() => setClienteDestino(null))
  }, [vendaDestinoId])

  async function procurar() {
    const n = numeroDoTicket(ticket)
    if (n == null) {
      setErroTicket('Informe o ticket: T + número da venda')
      campoTicket.current?.focus()
      return
    }
    if (!lojaId) return
    setBuscando(true)
    setErroTicket(undefined)
    try {
      const achada = await acharDavPorNumero(lojaId, n)
      if (!achada) setErroTicket('Ticket não encontrado')
      else if (achada.situacao === 'cancelada') setErroTicket('Este DAV foi cancelado: não pode ser trocado')
      else if (achada.situacao !== 'finalizada' && achada.situacao !== 'importada') setErroTicket('Este DAV não está finalizado')
      else {
        setTicket(ticketNaTela(achada.numero))
        setOrigemId(achada.id)
      }
    } catch (e) {
      setErroTicket(mensagem(e))
    } finally {
      setBuscando(false)
    }
  }

  const escolhidos = itens.filter((i) => (qtds[i.itemId] ?? 0) > 0)
  const credito = creditoDaTroca(escolhidos.map((i) => ({ valorUnitario: i.valorUnitario, quantidade: qtds[i.itemId] })))
  const aPrazo = venda ? temParcelaEmAberto(venda.titulos) : false
  const semCliente = !!venda && !venda.cliente && !clienteDestino && !!regras?.sobraViraCredito
  const quem = venda?.cliente?.nome ?? clienteDestino?.nome ?? null
  const pronto = !!venda && !!regras && escolhidos.length > 0 && !aPrazo && !enviando && !incerto

  async function garantirDestino(): Promise<string> {
    if (destinoGarantido.current) return destinoGarantido.current
    if (!sessao.terminal) throw new ErroRpc('sem_terminal', 'Este aparelho não tem terminal')
    destinoGarantido.current = await abrirVendaDoTerminal(sessao.terminal.id)
    return destinoGarantido.current
  }

  function concluir(trocaId: string, destinoId: string, valor: number) {
    aoTrocar?.({ trocaId, valor, vendaDestinoId: destinoId, vendaOrigemNumero: venda?.numero as number })
    aoConcluir?.(`Troca registrada: crédito de ${reais(valor)} na venda aberta`)
    aoFechar()
    if (!vendaDestinoId) navegar(caminhoDaTela('D04'))
  }

  /** Depois de um erro sem resposta: a troca saiu? Compara as trocas abertas da venda com as de antes do envio. */
  async function conferirGravacao(destinoId: string, valor: number) {
    try {
      const depois = await trocasAbertasDaVenda(destinoId)
      const achada = trocaGravada(trocasDeAntes.current ?? [], depois, valor)
      if (achada) {
        setIncerto(null)
        concluir(achada.id, destinoId, valor)
        return
      }
      setIncerto(null)
      setErro('Sem resposta do servidor. A troca não foi registrada: confirme de novo')
    } catch {
      setIncerto({ destinoId, credito: valor })
      setErro('Sem conexão. Ainda não dá para saber se a troca foi registrada')
    }
  }

  async function executar() {
    if (emVoo.current || !pronto || !venda || !regras) return
    emVoo.current = true
    setErro(null)
    setEnviando(true)
    let destinoId: string | null = null
    let enviada = false
    try {
      const r = await sup.conferir(motivoDaSenha(sup.acao, venda.numero as number))
      if (!r.ok) {
        // A senha é pedida no passo 2: quem voltou ao passo 1 (Esc) com a senha pendente vai para lá de novo.
        setPasso(2)
        requestAnimationFrame(() => campoSenha.current?.focus())
        return
      }
      destinoId = await garantirDestino()
      if (trocasDeAntes.current == null) trocasDeAntes.current = await trocasAbertasDaVenda(destinoId)
      uuidLocal.current ??= crypto.randomUUID()
      const n = numeroDoTicket(ticket)
      enviada = true
      const trocaId = await trocar({
        origemId: venda.id,
        destinoId,
        itens: escolhidos.map((i) => ({ itemId: i.itemId, quantidade: qtds[i.itemId] })),
        ticket: n != null ? ticketDoBanco(n) : undefined,
        token: r.token,
        uuidLocal: uuidLocal.current,
      })
      concluir(trocaId, destinoId, credito)
    } catch (e) {
      const codigo = e instanceof ErroRpc ? e.codigo : ''
      if (CODIGOS_SENHA.includes(codigo)) {
        sup.exigir(e instanceof ErroRpc ? e.detalhe : undefined)
        setPasso(2)
        requestAnimationFrame(() => campoSenha.current?.focus())
      } else if (codigo === 'ticket_invalido') {
        setPasso(1)
        setErroTicket(mensagem(e))
        campoTicket.current?.focus()
      } else if (codigo === 'nao_implementado') {
        setPasso(1)
        setErro('Troca de venda a prazo ainda não está pronta. Use a Devolução')
      } else if (codigo === 'quantidade_invalida' || codigo === 'lista_vazia') {
        setPasso(1)
        setErro(mensagem(e))
        if (venda) void carregar(venda.id)
      } else if (enviada && destinoId && (!(e instanceof ErroRpc) || CODIGOS_INCERTOS.includes(codigo))) {
        // Pode ter gravado: o botão fica travado até conferir (a troca duplicada creditaria duas vezes).
        setIncerto({ destinoId, credito })
        await conferirGravacao(destinoId, credito)
      } else {
        setErro(mensagem(e))
      }
    } finally {
      emVoo.current = false
      setEnviando(false)
    }
  }

  async function enviar(e?: FormEvent) {
    e?.preventDefault()
    if (passo === 2) return void executar()
    if (!venda) return void procurar()
    if (!pronto) return
    const n = numeroDoTicket(ticket)
    if (ticket.trim() && n == null) {
      setErroTicket('Informe o ticket: T + número da venda')
      return
    }
    if (n != null && n !== venda.numero) {
      setErroTicket('Este ticket é de outra venda')
      return
    }
    if (regras?.exigeTicket && n !== venda.numero) {
      setErroTicket('Informe o número do ticket de troca desta venda')
      campoTicket.current?.focus()
      return
    }
    setErroTicket(undefined)
    await executar()
  }

  function mudarQtd(item: ItemTrocavel, nova: number) {
    // Outra lista de itens é outra troca: novo uuid e novo retrato das trocas abertas.
    uuidLocal.current = null
    trocasDeAntes.current = null
    setQtds((q) => ({ ...q, [item.itemId]: Math.max(0, Math.min(item.disponivel, nova)) }))
    setErro(null)
  }

  const desconto = venda ? descontoDaVenda(venda.subtotal, venda.total) : 0
  const precoDe = (itemId: string) => venda?.itens.find((x) => x.id === itemId)?.preco_unitario
  const ordem = (itemId: string) => Math.max(0, (venda?.itens.filter((x) => !x.cancelado).findIndex((x) => x.id === itemId) ?? 0)) + 1

  return (
    <>
      <Janela
        aberta
        titulo={passo === 1 ? 'Troca' : 'Senha do supervisor'}
        aoFechar={() => (passo === 2 ? setPasso(1) : aoFechar())}
        largura={1040}
        focoInicial={venda ? undefined : campoTicket}
        rodape={
          <>
            {sup.pede && <Passos passos={['Itens', 'Senha do supervisor']} atual={passo} />}
            <Botao type="submit" form={idForm} variante="principal" tecla="Enter" disabled={passo === 1 ? (venda ? !pronto : buscando || !ticket.trim()) : enviando}>
              {passo === 2 ? (enviando ? 'Autorizando' : 'Autorizar') : !venda ? (buscando ? 'Procurando' : 'Procurar venda') : enviando ? 'Trocando' : 'Confirmar e voltar à venda'}
            </Botao>
          </>
        }
      >
        <TeclaF1 ativo={passo === 1 && !f1 && f2 == null && semCliente} aoF1={() => setF1(true)} />
        <form id={idForm} onSubmit={(e) => void enviar(e)} noValidate className="flex flex-col gap-5">
          {erro && <Aviso tom="erro" titulo={erro} />}
          {incerto && (
            <Aviso
              tom="aviso"
              titulo="Conferindo se a troca foi registrada"
              acao={
                <Botao tamanho="compacto" onClick={() => void conferirGravacao(incerto.destinoId, incerto.credito)}>
                  Conferir de novo
                </Botao>
              }
            >
              O servidor não respondeu. O botão volta quando a venda aberta for conferida: não troque de novo antes disso.
            </Aviso>
          )}
          {passo === 2 ? (
            <>
              <div className="rounded-controle bg-campo px-4 py-3">
                <p className="text-corpo font-medium">Troca do DAV {numero6((venda?.numero as number) ?? 0)}</p>
                <p className="text-celula text-secundario">
                  {escolhidos.length} {escolhidos.length === 1 ? 'item' : 'itens'} · crédito de troca {reais(credito)}
                </p>
              </div>
              <Aviso tom="aviso" titulo={sup.acao === 'venda.troca_fora_prazo' ? 'Fora do prazo de troca' : 'Esta troca pede senha'}>
                {sup.acao === 'venda.troca_fora_prazo' ? `Passou de ${regras?.prazoDias ?? ''} dias da venda: só o supervisor libera.` : 'Configurações › Troca e devolução pede a senha do supervisor.'}
              </Aviso>
              <CamposSupervisor s={sup} campoSenha={campoSenha} />
            </>
          ) : (
            <>
              <div className="grid items-start gap-4 tablet:grid-cols-[200px_minmax(0,1fr)]">
                <Campo
                  ref={campoTicket}
                  rotulo={regras?.exigeTicket ? 'Ticket (obrigatório)' : 'Ticket'}
                  mono
                  autoComplete="off"
                  placeholder="T001431"
                  value={ticket}
                  disabled={buscando}
                  erro={erroTicket}
                  onChange={(e) => {
                    setTicket(e.target.value.toUpperCase())
                    setErroTicket(undefined)
                  }}
                />
                <div className="min-w-0 pt-1 tablet:pt-6">
                  {venda ? (
                    <>
                      <p className="text-corpo font-medium">
                        <span className="font-mono">DAV {numero6(venda.numero as number)}</span> · {dataDoServidor(venda.finalizada_em ?? venda.aberta_em)} · {venda.cliente?.nome ?? 'Consumidor não identificado'}
                      </p>
                      <p className="text-celula text-secundario">
                        {[desconto > 0 ? `Desconto da venda ${desconto}%` : null, venda.data_limite_troca ? `troca até ${dataDoServidor(venda.data_limite_troca)}` : null].filter(Boolean).join(' · ')}
                      </p>
                    </>
                  ) : (
                    <p className="text-celula text-secundario">{vendaId ? 'Lendo a venda' : 'Digite ou leia o ticket impresso na venda e aperte Enter'}</p>
                  )}
                </div>
              </div>

              {aPrazo && <Aviso tom="aviso" titulo="Venda a prazo">Troca de venda a prazo ainda não está pronta: use a Devolução, que abate das parcelas em aberto.</Aviso>}

              {venda && (
                <div className="grid gap-5 tablet:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
                  <section aria-label="Itens devolvidos" className="min-w-0">
                    <div className="mb-2 flex items-baseline justify-between">
                      <h3 className="text-destaque font-medium">Itens devolvidos</h3>
                      <span className="font-mono text-celula text-secundario">
                        {escolhidos.length} de {itens.length}
                      </span>
                    </div>
                    <ul className="flex flex-col rounded-cartao border border-linha bg-cartao px-4">
                      {itens.map((i) => {
                        const q = qtds[i.itemId] ?? 0
                        const sem = i.disponivel <= 0
                        const preco = precoDe(i.itemId)
                        return (
                          <li key={i.itemId} className="flex min-h-14 items-center gap-2 border-t border-linha py-2 first:border-t-0">
                            <Marcacao
                              className="min-w-0 flex-1"
                              checked={q > 0}
                              disabled={sem}
                              onChange={(e) => mudarQtd(i, e.target.checked ? i.disponivel : 0)}
                              aria-label={i.descricao}
                              rotulo={
                                <span className="flex min-w-0 flex-1 items-center gap-3">
                                  <span aria-hidden className="font-mono text-meta text-apagado">
                                    {String(ordem(i.itemId)).padStart(3, '0')}
                                  </span>
                                  <span className="flex min-w-0 flex-col">
                                    <span className="truncate text-corpo">{i.descricao}</span>
                                    <span className="font-mono text-meta text-apagado">
                                      {sem ? 'já trocado ou devolvido' : `${i.disponivel} × ${preco != null ? num(preco) : '—'} · pago ${num(i.valorUnitario)}`}
                                    </span>
                                  </span>
                                </span>
                              }
                            />
                            {q > 0 && i.disponivel > 1 && (
                              <span className="flex shrink-0 items-center gap-1" role="group" aria-label={`Quantidade de ${i.descricao}`}>
                                <Botao tamanho="compacto" variante="fantasma" aria-label={`Menos uma unidade de ${i.descricao}`} onClick={() => mudarQtd(i, q - 1)} disabled={q <= 1}>
                                  <Icone nome="menos" />
                                </Botao>
                                <span className="w-6 text-center font-mono text-celula">{q}</span>
                                <Botao tamanho="compacto" variante="fantasma" aria-label={`Mais uma unidade de ${i.descricao}`} onClick={() => mudarQtd(i, q + 1)} disabled={q >= i.disponivel}>
                                  <Icone nome="mais" />
                                </Botao>
                              </span>
                            )}
                            <span className={cx('w-16 shrink-0 text-right font-mono text-corpo', q === 0 && 'text-apagado')}>{num(i.valorUnitario * (q > 0 ? q : i.disponivel))}</span>
                          </li>
                        )
                      })}
                    </ul>
                  </section>

                  <section aria-label="Crédito de troca" className="flex min-w-0 flex-col gap-3">
                    <h3 className="text-destaque font-medium">Crédito de troca</h3>
                    <div className="rounded-cartao border border-linha bg-cartao px-5 py-4">
                      <p className="text-celula text-secundario">Entra na venda aberta{quem ? ` · ${quem}` : ''}</p>
                      <p aria-label="Valor do crédito" className="mt-1 font-mono text-total">
                        {num(credito)}
                      </p>
                    </div>
                    <dl className="flex flex-col text-corpo">
                      <Linha rotulo="Devolvidos (valor pago)" valor={num(credito)} />
                      <Linha rotulo="Volta para" valor={regras?.voltaEstoque === false ? 'Não volta ao estoque' : 'Frente de loja'} />
                      {regras?.sobraViraCredito && <Linha rotulo="Sobra sem produto novo" valor="Crédito do cliente" />}
                    </dl>
                    {semCliente && (
                      <>
                        <Aviso tom="aviso" titulo="Venda sem cliente">
                          A sobra da troca só vira crédito com o cliente identificado
                        </Aviso>
                        <Botao icone="pessoa" tecla="F1" onClick={() => setF1(true)}>
                          Identificar cliente
                        </Botao>
                      </>
                    )}
                  </section>
                </div>
              )}
            </>
          )}
        </form>
      </Janela>

      <IdentificarCliente
        aberta={f1 && f2 == null}
        clienteAtual={clienteDestino}
        aoEscolher={async (c) => {
          if (c) {
            await colocarClienteNaVenda(await garantirDestino(), c.id)
            setClienteDestino({ id: c.id, nome: c.nome })
          }
          setF1(false)
        }}
        aoFechar={() => setF1(false)}
        aoCadastrar={(texto) => setF2(texto)}
      />
      <CadastroRapido
        aberta={f2 != null}
        textoInicial={f2 ?? ''}
        aoSalvar={async (c) => {
          await colocarClienteNaVenda(await garantirDestino(), c.id)
          setClienteDestino({ id: c.id, nome: c.nome })
          setF2(null)
          setF1(false)
        }}
        aoFechar={() => setF2(null)}
      />
    </>
  )
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex h-[26px] items-center justify-between gap-3">
      <dt className="text-secundario">{rotulo}</dt>
      <dd className="font-mono">{valor}</dd>
    </div>
  )
}

/** F1 dentro da janela abre o Identificar cliente (precisa estar dentro da camada da Janela). */
function TeclaF1({ aoF1, ativo }: { aoF1: () => void; ativo: boolean }) {
  useTeclas({ F1: aoF1 }, { ativo })
  return null
}
