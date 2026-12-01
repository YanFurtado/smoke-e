// D19 · Devolução (CX-05, P10): itens da venda de origem pelo valor pago de fato (desconto da venda já aplicado). Venda a
// prazo abate as parcelas em aberto, a mais nova primeiro, sem devolver dinheiro; só o que passa do saldo em aberto volta
// pela forma escolhida (dinheiro, a forma do pagamento ou crédito do cliente, que pede cliente). Pede a senha do
// supervisor quando Configurações liga a senha da devolução ou quando passou do prazo; o banco grava operador e autorizador.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { Aviso, Botao, Campo, cx, Icone, Janela, Opcao, reais } from '@/ui'
import { ErroRpc } from '@/lib/rpc'
import { useSessao } from '@/lib/sessao'
import { FUSO_DA_LOJA, useHoraServidor, useSessaoCaixa } from '@/apps/caixa/_moldura'
import { IdentificarCliente } from '@/apps/caixa/clientes/D13'
import { CadastroRapido } from '@/apps/caixa/clientes/D14'
import { ItensDevolvidos } from '../D18/ItensDevolvidos'
import { numeroDoTicket } from '../D18/regras'
import { CamposSupervisor, useSupervisor } from '../D16/supervisor'
import type { PropsJanelaVenda } from '../D16/tipos'
import { acharDavPorNumero, devolver, lerDevolucoesDaVenda, lerItens, lerRegras, lerVenda, type DevolucaoGravada, type ItemTrocavel, type RegrasDevolucao, type VendaDetalhe } from './banco'
import { abatimentoDasParcelas, acaoDaSenha, CODIGOS_INCERTOS, dataDoServidor, devolucaoGravada, foraDoPrazo, mesmoAbatimento, motivoDaSenha, opcoesDeReembolso, valorDosItens } from './regras'

const CODIGOS_SENHA = ['senha_supervisor', 'senha_administrador']
const numero6 = (n: number) => String(n).padStart(6, '0')
const mensagem = (e: unknown) => (e instanceof ErroRpc || e instanceof Error ? e.message : 'Erro no servidor. Tente de novo')
const num = (n: number) => reais(n, { simbolo: false })
const dataIso = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO_DA_LOJA, year: 'numeric', month: '2-digit', day: '2-digit' })

export interface ResultadoDevolucao {
  devolucaoId: string
  /** Valor devolvido (pago de fato). */
  valor: number
  /** Parte que abateu parcelas a prazo. */
  abatido: number
  /** Parte que voltou ao cliente (forma escolhida). */
  volta: number
}

export interface PropsJanelaDevolucao extends Partial<Pick<PropsJanelaVenda, 'vendaId' | 'aoConcluir'>> {
  aberta: boolean
  aoFechar: () => void
  /** Gravou: o id da devolução e quanto abateu e quanto voltou. */
  aoDevolver?: (resultado: ResultadoDevolucao) => void
}

export function JanelaDevolucao({ aberta, ...p }: PropsJanelaDevolucao) {
  if (!aberta) return null
  return <Aberta {...p} />
}

function Aberta({ vendaId, aoFechar, aoConcluir, aoDevolver }: Omit<PropsJanelaDevolucao, 'aberta'>) {
  const idForm = useId()
  const idForma = useId()
  const sessao = useSessaoCaixa()
  const hora = useHoraServidor()
  const sup = useSupervisor()
  const { temPermissao } = useSessao()
  const campoOrigem = useRef<HTMLInputElement>(null)
  const campoSenha = useRef<HTMLInputElement>(null)
  const botaoCliente = useRef<HTMLButtonElement>(null)
  // Trava síncrona contra duplo envio (o estado `enviando` só vale no próximo render).
  const emVoo = useRef(false)
  // A mesma devolução em todas as tentativas: mesmo uuid (idempotência no banco) e as devoluções de antes do primeiro envio.
  const uuidLocal = useRef<string | null>(null)
  const devolucoesDeAntes = useRef<DevolucaoGravada[] | null>(null)
  const lojaId = sessao.loja?.id ?? null
  const hoje = hora != null ? dataIso.format(new Date(hora)) : null

  const [regras, setRegras] = useState<RegrasDevolucao | null>(null)
  const [origemId, setOrigemId] = useState<string | null>(vendaId ?? null)
  const [numeroDigitado, setNumeroDigitado] = useState('')
  const [erroOrigem, setErroOrigem] = useState<string | undefined>()
  const [buscando, setBuscando] = useState(false)
  const [venda, setVenda] = useState<VendaDetalhe | null>(null)
  const [itens, setItens] = useState<ItemTrocavel[]>([])
  const [qtds, setQtds] = useState<Record<string, number>>({})
  const [forma, setForma] = useState<string>('')
  const [clienteCredito, setClienteCredito] = useState<{ id: string; nome: string } | null>(null)
  const [erroForma, setErroForma] = useState<string | undefined>()
  const [erroCliente, setErroCliente] = useState<string | undefined>()
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  // Sem resposta do servidor: a devolução pode ter sido gravada. O botão só volta depois de conferir.
  const [incerto, setIncerto] = useState<{ valor: number } | null>(null)
  // O que o banco gravou, mostrado quando difere do previsto (ou não deu para ler): quem devolve o dinheiro precisa saber o certo.
  const [registrada, setRegistrada] = useState<{ aviso: string; diferente: string | null } | null>(null)
  const [f1, setF1] = useState(false)
  const [f2, setF2] = useState<string | null>(null)

  useEffect(() => {
    if (!lojaId) return
    lerRegras(lojaId)
      .then(setRegras)
      .catch((e) => setErro(mensagem(e)))
  }, [lojaId])

  const carregar = useCallback(async (id: string) => {
    try {
      const [v, i] = await Promise.all([lerVenda(id), lerItens(id)])
      setVenda(v)
      setItens(i)
      setQtds({})
      setForma('')
      uuidLocal.current = null
      devolucoesDeAntes.current = null
      setNumeroDigitado(numero6(v.numero as number))
      setErro(null)
    } catch (e) {
      setErro(mensagem(e))
    }
  }, [])
  useEffect(() => {
    if (origemId) void carregar(origemId)
  }, [origemId, carregar])

  // A senha que o banco vai pedir já é conhecida: mostra o campo antes de confirmar (fora do prazo ou senha ligada).
  const fora = foraDoPrazo(hoje, venda?.data_limite_troca ?? null)
  const acaoPrevista = acaoDaSenha(fora, !!regras?.pedeSenha)
  // Uma vez por venda, quando já se sabe a hora do servidor: se o banco mandar outra chave depois (exigir com a dele), a dele vale.
  const previstoPara = useRef<string | null>(null)
  const { exigir } = sup
  useEffect(() => {
    if (!venda || !regras || hoje == null || previstoPara.current === venda.id) return
    previstoPara.current = venda.id
    // Quem já tem a permissão da ação não digita senha (o banco confere); a chave do banco, se vier, vale de qualquer jeito.
    if (acaoPrevista && !temPermissao(acaoPrevista)) exigir(acaoPrevista)
  }, [venda, regras, hoje, acaoPrevista, exigir, temPermissao])

  async function procurar() {
    const n = numeroDoTicket(numeroDigitado)
    if (n == null) {
      setErroOrigem('Informe o número do DAV')
      campoOrigem.current?.focus()
      return
    }
    if (!lojaId) return
    setBuscando(true)
    setErroOrigem(undefined)
    try {
      const achada = await acharDavPorNumero(lojaId, n)
      if (!achada) setErroOrigem('DAV não encontrado')
      else if (achada.situacao === 'cancelada') setErroOrigem('Este DAV foi cancelado: não tem devolução')
      else if (achada.situacao !== 'finalizada' && achada.situacao !== 'importada') setErroOrigem('Este DAV não está finalizado')
      else {
        setNumeroDigitado(numero6(achada.numero))
        setOrigemId(achada.id)
      }
    } catch (e) {
      setErroOrigem(mensagem(e))
    } finally {
      setBuscando(false)
    }
  }

  const escolhidos = itens.filter((i) => (qtds[i.itemId] ?? 0) > 0)
  const valor = valorDosItens(escolhidos.map((i) => ({ valorUnitario: i.valorUnitario, quantidade: qtds[i.itemId] })))
  const aPrazo = !!venda && venda.titulos.some((t) => t.situacao === 'aberto')
  const conta = useMemo(() => (venda ? abatimentoDasParcelas(venda.titulos, valor) : { linhas: [], abatido: 0, volta: valor }), [venda, valor])
  const opcoes = useMemo(() => opcoesDeReembolso(venda?.pagamentos ?? [], regras?.formaReembolso ?? 'escolher'), [venda, regras])
  // Configurações pode fixar a forma: com uma só opção, ela já vale.
  const escolhida = opcoes.find((o) => o.id === forma) ?? (opcoes.length === 1 ? opcoes[0] : undefined)
  const pedeCliente = escolhida?.forma === 'credito_cliente' && conta.volta > 0 && !venda?.cliente
  const pronto = !!venda && !!regras && escolhidos.length > 0 && !enviando && !incerto

  const trocoDe = (n: number) => reais(n).replace(/\u00a0/g, ' ')

  /** Fecha o fluxo com o que o banco gravou. Se difere do previsto, a janela fica com o aviso até o operador dar Concluir. */
  function finalizar(id: string, real: DevolucaoGravada | null) {
    const abatido = real?.abatido ?? conta.abatido
    const reembolsado = real?.reembolsado ?? conta.volta
    const total = real?.valorTotal ?? valor
    const forma = escolhida?.rotulo ?? 'Dinheiro'
    aoDevolver?.({ devolucaoId: id, valor: total, abatido, volta: reembolsado })
    const partes = [`Devolução registrada: ${reais(total)}`]
    if (abatido > 0) partes.push(`${reais(abatido)} abatidos das parcelas`)
    if (reembolsado > 0) partes.push(`${reais(reembolsado)} em ${forma}`)
    const aviso = partes.join(' · ')
    aoConcluir?.(aviso)
    const diferente = !real
      ? 'Não deu para ler os valores gravados. Confira o abatimento e o reembolso no DAV antes de devolver qualquer valor.'
      : real.abatido !== conta.abatido || real.reembolsado !== conta.volta
        ? `A devolução saiu diferente do previsto: abatido das parcelas ${trocoDe(real.abatido)} (previsto ${trocoDe(conta.abatido)}); devolver ao cliente ${trocoDe(real.reembolsado)} em ${forma} (previsto ${trocoDe(conta.volta)}).`
        : null
    if (diferente) setRegistrada({ aviso, diferente })
    else aoFechar()
  }

  /** Depois de um erro sem resposta: a devolução saiu? Compara as devoluções da venda com as de antes do envio. */
  async function conferirGravacao(vendaId: string, valorDevolvido: number) {
    try {
      const depois = await lerDevolucoesDaVenda(vendaId)
      const achada = devolucaoGravada(devolucoesDeAntes.current ?? [], depois, valorDevolvido)
      setIncerto(null)
      if (achada) finalizar(achada.id, achada)
      else setErro('Sem resposta do servidor. A devolução não foi registrada: confirme de novo')
    } catch {
      setIncerto({ valor: valorDevolvido })
      setErro('Sem conexão. Ainda não dá para saber se a devolução foi registrada')
    }
  }

  async function executar() {
    if (emVoo.current || !pronto || !venda) return
    setErro(null)
    if (conta.volta > 0 && !escolhida) {
      setErroForma('Escolha a forma de reembolso')
      return
    }
    if (pedeCliente && !clienteCredito) {
      setErroCliente('Informe um cliente cadastrado')
      botaoCliente.current?.focus()
      botaoCliente.current?.scrollIntoView?.({ block: 'center' })
      return
    }
    emVoo.current = true
    setEnviando(true)
    let enviada = false
    try {
      // As parcelas podem ter mudado (baixa em outro terminal) depois que a janela abriu: a conta mostrada precisa ser a de agora.
      if (venda.titulos.length > 0) {
        const fresca = await lerVenda(venda.id)
        if (!mesmoAbatimento(abatimentoDasParcelas(fresca.titulos, valor), conta)) {
          setVenda(fresca)
          setErro('As parcelas mudaram desde que a tela abriu. Confira o novo abatimento e confirme de novo')
          return
        }
      }
      const r = await sup.conferir(motivoDaSenha(sup.acao, venda.numero as number))
      if (!r.ok) {
        campoSenha.current?.focus()
        return
      }
      if (devolucoesDeAntes.current == null) devolucoesDeAntes.current = await lerDevolucoesDaVenda(venda.id)
      uuidLocal.current ??= crypto.randomUUID()
      enviada = true
      const id = await devolver({
        vendaId: venda.id,
        itens: escolhidos.map((i) => ({ itemId: i.itemId, quantidade: qtds[i.itemId] })),
        forma: conta.volta > 0 && escolhida ? escolhida.forma : 'dinheiro',
        formaId: conta.volta > 0 ? escolhida?.formaId : undefined,
        clienteId: pedeCliente ? clienteCredito?.id : undefined,
        terminalId: sessao.terminal?.id,
        token: r.token,
        uuidLocal: uuidLocal.current,
        reembolsoEsperado: conta.volta,
      })
      let real: DevolucaoGravada | null = null
      try {
        real = (await lerDevolucoesDaVenda(venda.id)).find((d) => d.id === id) ?? null
      } catch {
        /* sem conexão agora: finalizar avisa que os valores gravados não foram lidos */
      }
      finalizar(id, real)
    } catch (e) {
      const codigo = e instanceof ErroRpc ? e.codigo : ''
      if (CODIGOS_SENHA.includes(codigo)) {
        sup.exigir(e instanceof ErroRpc ? e.detalhe : undefined)
        setErro('Esta devolução pede a senha do supervisor')
        requestAnimationFrame(() => campoSenha.current?.focus())
      } else if (codigo === 'cliente_obrigatorio') {
        setErroCliente(mensagem(e))
      } else if (codigo === 'forma_invalida') {
        setErroForma(mensagem(e))
      } else if (codigo === 'quantidade_invalida' || codigo === 'lista_vazia') {
        setErro(mensagem(e))
        void carregar(venda.id)
      } else if (codigo === 'reembolso_diferente') {
        // O banco calculou outro reembolso (parcela baixada no meio): relê e mostra a conta nova antes de qualquer envio.
        setErro(mensagem(e))
        void lerVenda(venda.id).then(setVenda)
      } else if (enviada && (!(e instanceof ErroRpc) || CODIGOS_INCERTOS.includes(codigo))) {
        // Pode ter gravado: o botão fica travado até conferir (a devolução duplicada abateria e reembolsaria duas vezes).
        setIncerto({ valor })
        await conferirGravacao(venda.id, valor)
      } else {
        setErro(mensagem(e))
      }
    } finally {
      emVoo.current = false
      setEnviando(false)
    }
  }

  function enviar(e?: FormEvent) {
    e?.preventDefault()
    if (!venda) return void procurar()
    void executar()
  }

  function mudarQtd(item: ItemTrocavel, nova: number) {
    // Outra lista de itens é outra devolução: novo uuid e novo retrato das devoluções.
    uuidLocal.current = null
    devolucoesDeAntes.current = null
    setQtds((q) => ({ ...q, [item.itemId]: Math.max(0, Math.min(item.disponivel, nova)) }))
    setErro(null)
  }

  const desconto = venda ? venda.desconto_itens + venda.desconto_valor : 0
  const precoDe = (itemId: string) => venda?.itens.find((x) => x.id === itemId)?.preco_unitario
  const ordem = (itemId: string) => Math.max(0, venda?.itens.filter((x) => !x.cancelado).findIndex((x) => x.id === itemId) ?? 0) + 1
  const formasDaVenda = venda ? [...new Set(venda.pagamentos.filter((p) => p.ativo).map((p) => p.forma))] : []
  const resumoPagamento = venda ? (aPrazo || venda.titulos.length > 0 ? `PRAZO em ${venda.titulos[0]?.total_parcelas ?? 1}x` : formasDaVenda.join(' + ')) : ''

  return (
    <>
      <Janela
        aberta
        titulo="Devolução"
        aoFechar={aoFechar}
        largura={1040}
        focoInicial={venda ? undefined : campoOrigem}
        rodape={
          registrada ? (
            <Botao variante="principal" tecla="Enter" onClick={aoFechar}>
              Concluir
            </Botao>
          ) : (
            <Botao type="submit" form={idForm} variante="principal" tecla="Enter" disabled={venda ? !pronto : buscando || !numeroDigitado.trim()}>
              {!venda ? (buscando ? 'Procurando' : 'Procurar venda') : enviando ? 'Devolvendo' : 'Confirmar devolução'}
            </Botao>
          )
        }
      >
        <form id={idForm} onSubmit={enviar} noValidate className="flex flex-col gap-5">
          {erro && <Aviso tom="erro" titulo={erro} />}
          {incerto && (
            <Aviso
              tom="aviso"
              titulo="Conferindo se a devolução foi registrada"
              acao={
                <Botao tamanho="compacto" onClick={() => venda && void conferirGravacao(venda.id, incerto.valor)}>
                  Conferir de novo
                </Botao>
              }
            >
              O servidor não respondeu. O botão volta quando as devoluções da venda forem conferidas: não devolva de novo antes disso.
            </Aviso>
          )}
          {registrada && (
            <Aviso tom={registrada.diferente ? 'aviso' : 'positivo'} titulo={registrada.aviso}>
              {registrada.diferente}
            </Aviso>
          )}
          <div className="grid items-start gap-4 tablet:grid-cols-[200px_minmax(0,1fr)]">
            <Campo
              ref={campoOrigem}
              rotulo="Venda de origem"
              mono
              autoComplete="off"
              placeholder="001455"
              value={numeroDigitado}
              disabled={buscando || !!vendaId}
              erro={erroOrigem}
              onChange={(e) => {
                setNumeroDigitado(e.target.value)
                setErroOrigem(undefined)
              }}
            />
            <div className="min-w-0 pt-1 tablet:pt-6">
              {venda ? (
                <>
                  <p className="text-corpo font-medium">
                    <span className="font-mono">DAV {numero6(venda.numero as number)}</span> · {dataDoServidor(venda.finalizada_em ?? venda.aberta_em)} · {venda.cliente?.nome ?? 'Consumidor não identificado'}
                  </p>
                  <p className="text-celula text-secundario">
                    {[resumoPagamento, `subtotal ${num(venda.subtotal)}`, desconto > 0 ? `desconto ${num(desconto)}` : null, `pago ${num(venda.total)}`].filter(Boolean).join(' · ')}
                  </p>
                </>
              ) : (
                <p className="text-celula text-secundario">{vendaId ? 'Lendo a venda' : 'Digite o número do DAV de origem e aperte Enter'}</p>
              )}
            </div>
          </div>

          {fora && venda && (
            <Aviso tom="aviso" titulo="Fora do prazo de devolução">
              O prazo terminou em {dataDoServidor(venda.data_limite_troca as string)}: só o supervisor libera.
            </Aviso>
          )}

          {venda && !registrada && (
            <div className="grid gap-6 tablet:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] tablet:gap-8">
              <div className="flex min-w-0 flex-col gap-4">
                <ItensDevolvidos titulo="Itens a devolver" itens={itens} qtds={qtds} aoMudar={mudarQtd} preco={precoDe} ordem={ordem} />
                <dl className="flex flex-col text-corpo">
                  <div className="flex h-[26px] items-center justify-between gap-3">
                    <dt className="text-secundario">Volta ao estoque</dt>
                    <dd className="font-mono">{regras?.voltaEstoque === false ? 'Não volta' : 'Frente de loja'}</dd>
                  </div>
                </dl>
                {sup.pede && (
                  <fieldset className="flex flex-col gap-3 border-t border-linha pt-4">
                    <legend className="sr-only">Senha do supervisor</legend>
                    <h3 className="text-destaque font-medium" aria-hidden>
                      Senha do supervisor
                    </h3>
                    <CamposSupervisor s={sup} campoSenha={campoSenha} />
                  </fieldset>
                )}
              </div>

              <section aria-label="Reembolso" className="flex min-w-0 flex-col gap-3 tablet:border-l tablet:border-linha tablet:pl-8">
                <h3 className="text-destaque font-medium">Reembolso</h3>
                <p className="-mt-2 text-meta text-apagado">Valores previstos: o banco confirma ao gravar.</p>
                {aPrazo && (
                  <div className="flex items-center gap-3 rounded-controle bg-campo px-4 py-3 text-corpo">
                    <Icone nome="calendario" className="shrink-0 text-secundario" />
                    Venda a prazo: abate das parcelas em aberto
                  </div>
                )}
                {aPrazo && conta.linhas.length > 0 && (
                  <table className="w-full rounded-cartao border border-linha bg-cartao text-corpo" aria-label="Parcelas em aberto">
                    <thead>
                      <tr className="text-celula text-secundario">
                        <th scope="col" className="px-4 py-2 text-left font-normal">Parcela</th>
                        <th scope="col" className="py-2 text-left font-normal max-tablet:hidden">Vencimento</th>
                        <th scope="col" className="py-2 text-right font-normal">Em aberto</th>
                        <th scope="col" className="px-4 py-2 text-right font-normal">Depois</th>
                      </tr>
                    </thead>
                    <tbody>
                      {conta.linhas.map((l) => (
                        <tr key={l.parcela} className="border-t border-linha">
                          <td className="px-4 py-2.5 font-mono">{l.parcela}/{l.totalParcelas}</td>
                          <td className="py-2.5 font-mono max-tablet:hidden">{dataDoServidor(l.vencimento)}</td>
                          <td className="py-2.5 text-right font-mono">{num(l.emAberto)}</td>
                          <td className={cx('px-4 py-2.5 text-right font-mono', l.depois !== l.emAberto && 'text-positivo')}>{num(l.depois)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <dl className="flex flex-col text-corpo">
                  <Linha rotulo="Valor da devolução" valor={num(valor)} />
                  {aPrazo && <Linha rotulo="Abatido das parcelas" valor={num(-conta.abatido)} />}
                  <Linha rotulo="Volta ao cliente" valor={num(conta.volta)} />
                </dl>
                <div role="radiogroup" aria-labelledby={idForma} className={cx('flex flex-col gap-1', conta.volta <= 0 && 'opacity-60')}>
                  <span id={idForma} className="text-celula leading-4 text-secundario">
                    Forma de reembolso
                  </span>
                  <div className="flex flex-wrap gap-x-6">
                    {opcoes.map((o) => (
                      <Opcao
                        key={o.id}
                        name={`forma-${idForma}`}
                        rotulo={o.rotulo}
                        checked={escolhida?.id === o.id}
                        disabled={conta.volta <= 0}
                        onChange={() => {
                          setForma(o.id)
                          uuidLocal.current = null
                          devolucoesDeAntes.current = null
                          setErroForma(undefined)
                          setErroCliente(undefined)
                        }}
                      />
                    ))}
                  </div>
                  {erroForma && <p className="text-meta text-erro">{erroForma}</p>}
                </div>
                {escolhida?.forma === 'credito_cliente' && conta.volta > 0 && (
                  <div className="flex flex-col gap-1">
                    <span className="text-celula leading-4 text-secundario">{venda.cliente ? 'Crédito para' : 'Cliente para o crédito'}</span>
                    {venda.cliente ? (
                      <p className="flex min-h-12 items-center gap-3 rounded-controle border border-linha-forte bg-campo px-3 text-corpo">
                        <Icone nome="pessoa" className="text-apagado" />
                        {venda.cliente.nome}
                      </p>
                    ) : (
                      <button
                        ref={botaoCliente}
                        type="button"
                        onClick={() => setF1(true)}
                        aria-label={clienteCredito ? `Cliente ${clienteCredito.nome}. Trocar cliente` : 'Escolher cliente para o crédito'}
                        className={cx(
                          'flex min-h-12 items-center gap-3 rounded-controle border px-3 text-left text-corpo focus-visible:border-app focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-app',
                          erroCliente ? 'border-erro' : 'border-linha-forte',
                          clienteCredito ? 'bg-campo' : 'bg-cartao hover:bg-campo',
                        )}
                      >
                        <Icone nome={clienteCredito ? 'pessoa' : 'busca'} className="shrink-0 text-apagado" />
                        <span className={cx('min-w-0 flex-1 truncate', !clienteCredito && 'text-apagado')}>{clienteCredito ? clienteCredito.nome : 'CPF, CNPJ ou telefone'}</span>
                      </button>
                    )}
                    {erroCliente && <p className="text-meta text-erro">{erroCliente}</p>}
                  </div>
                )}
              </section>
            </div>
          )}
        </form>
      </Janela>

      <IdentificarCliente
        aberta={f1 && f2 == null}
        clienteAtual={clienteCredito}
        aoEscolher={(c) => {
          if (c) {
            setClienteCredito({ id: c.id, nome: c.nome })
            setErroCliente(undefined)
          }
          setF1(false)
        }}
        aoFechar={() => setF1(false)}
        aoCadastrar={(texto) => setF2(texto)}
      />
      <CadastroRapido
        aberta={f2 != null}
        textoInicial={f2 ?? ''}
        aoSalvar={(c) => {
          setClienteCredito({ id: c.id, nome: c.nome })
          setErroCliente(undefined)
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
