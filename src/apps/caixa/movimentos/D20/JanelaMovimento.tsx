// D20 · Sangria e Suprimento: valor + justificativa + Confirmar, com o caixa, o operador, a data do
// servidor e o dinheiro na gaveta. O banco marca o movimento no caixa (data e operador), lança no Caixa
// geral, entra no fechamento daquele caixa e recusa sangria maior que a gaveta. Sem a permissão
// (caixa.sangria / caixa.suprimento) o banco pede a senha do supervisor: SenhaSupervisor + autorizar e
// a gravação é repetida com o token.
// D20b (P9): a sangria escolhe o destino. "Pagamento a fornecedor" pede a conta a pagar em aberto e o banco dá
// baixa nela na mesma transação da sangria.
// Envio: as RPCs não aceitam p_uuid_local, então o duplo envio é travado na hora (useRef) e, se a resposta se perde,
// a janela relê o caixa no banco antes de dizer qualquer coisa e só libera depois dessa leitura (ver envio.ts).
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Aviso, Botao, Campo, cx, Janela, reais, SenhaSupervisor } from '@/ui'
import { ErroRpc } from '@/lib/rpc'
import { formatarHora, nomeDoTerminal, useHoraServidor, useSessaoCaixa } from '@/apps/caixa/_moldura'
import { useSituacaoCaixa } from '@/apps/caixa/movimentos/D01'
import { filtrarValor, formatarDataCurta, formatarValor, lerValor } from '@/apps/caixa/movimentos/D01/formato'
import {
  ContasAPagar,
  SeletorDestino,
  erroDoValorNaConta,
  gavetaDepois,
  lancarSangriaFornecedor,
  listarContasAPagar,
  nomeDaConta,
  valorSugerido,
  type ContaAPagar,
  type DestinoSangria,
} from '@/apps/caixa/movimentos/D20b'
import { lancarMovimento, lerCaixa, listarAutorizadores, pedirToken, type Autorizador, type TipoMovimento } from './banco'
import { CampoTexto } from './CampoTexto'
import { acharMovimentoGravado, respostaIncerta } from './envio'

export interface JanelaMovimentoProps {
  tipo: TipoMovimento
  aberta: boolean
  /** Esc, Fechar: volta para a venda. */
  aoFechar: () => void
  /** Gravado no banco (id do movimento). */
  aoConcluir?: (movimentoId: string, valor: number) => void
}

const TITULO: Record<TipoMovimento, string> = { sangria: 'Sangria', suprimento: 'Suprimento' }
const PERMISSAO: Record<TipoMovimento, string> = { sangria: 'caixa.sangria', suprimento: 'caixa.suprimento' }
const mensagem = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Erro no servidor. Tente de novo')

export function JanelaMovimento({ aberta, ...props }: JanelaMovimentoProps) {
  if (!aberta) return null
  return <JanelaAberta {...props} />
}

interface Erros {
  valor?: string
  justificativa?: string
  conta?: string
  geral?: string
}

interface PedidoSenha {
  autorizadores: Autorizador[]
  administrador: boolean
}

/** Resposta perdida: `lendo` enquanto o banco é relido; sem `lendo` a leitura falhou e o envio segue travado. */
interface Incerto {
  lendo: boolean
}

function JanelaAberta({ tipo, aoFechar, aoConcluir }: Omit<JanelaMovimentoProps, 'aberta'>) {
  const idForm = useId()
  const sessao = useSessaoCaixa()
  const hora = useHoraServidor()
  const { situacao, caixa, info } = useSituacaoCaixa()
  const campoValor = useRef<HTMLInputElement>(null)
  const [valor, setValor] = useState('')
  const [justificativa, setJustificativa] = useState('')
  const [destino, setDestino] = useState<DestinoSangria>('conta_banco')
  const [contas, setContas] = useState<ContaAPagar[] | null>(null)
  const [erroContas, setErroContas] = useState<string | null>(null)
  const [contaId, setContaId] = useState<string | null>(null)
  const [erros, setErros] = useState<Erros>({})
  const [gaveta, setGaveta] = useState<number | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [senha, setSenha] = useState<PedidoSenha | null>(null)
  const [erroSenha, setErroSenha] = useState<string | undefined>()
  const [conferindo, setConferindo] = useState(false)
  const [incerto, setIncerto] = useState<Incerto | null>(null)
  // Trava síncrona: dois Enter no mesmo instante não passam (o estado do React só vale no próximo render).
  const trava = useRef(false)
  // Movimentos que o caixa já tinha ao abrir a janela: o que aparecer a mais, com os mesmos dados, é deste envio.
  const antes = useRef<Set<string>>(new Set())
  // A leitura que confere o envio perdido não respondeu: a trava fica até ela responder.
  const conferenciaPendente = useRef(false)
  const carregandoContas = useRef(false)

  const caixaId = caixa?.id ?? null
  const lojaId = info?.loja?.id ?? null
  useEffect(() => {
    if (!caixaId) return
    lerCaixa(caixaId)
      .then((c) => {
        setGaveta(c.gaveta)
        antes.current = new Set(c.movimentos.map((m) => m.id))
      })
      .catch(() => setGaveta(null))
  }, [caixaId])

  const fornecedor = tipo === 'sangria' && destino === 'pagamento_fornecedor'
  const carregarContas = useCallback(() => {
    if (!lojaId || carregandoContas.current) return
    carregandoContas.current = true
    setErroContas(null)
    listarContasAPagar(lojaId)
      .then(setContas)
      .catch((e) => setErroContas(mensagem(e)))
      .finally(() => {
        carregandoContas.current = false
      })
  }, [lojaId])
  useEffect(() => {
    if (fornecedor && contas === null) carregarContas()
  }, [fornecedor, contas, carregarContas])

  const conta = contas?.find((c) => c.id === contaId)
  const fechado = situacao !== 'aberto' && situacao !== 'carregando'
  const bloqueado = fechado || !!incerto
  const titulo = TITULO[tipo]
  const nomeMovimento = tipo === 'sangria' ? 'a sangria' : 'o suprimento'
  const gravado = tipo === 'sangria' ? 'gravada' : 'gravado'
  const terminal = info ? nomeDoTerminal(info.terminal.numero) : sessao.terminal ? nomeDoTerminal(sessao.terminal.numero) : ''
  // espaço comum (o reais() usa espaço que não quebra): o motivo também vai gravado em autorizacoes
  const motivoSenha = () => `${titulo} de ${reais(lerValor(valor) ?? 0).replace(/\u00a0/g, ' ')}${fornecedor && conta ? ` a ${nomeDaConta(conta)}` : ''}`

  function concluir(id: string, v: number) {
    aoConcluir?.(id, v)
    aoFechar()
  }

  /** Dados do envio como o banco vai gravar, para achar o movimento de volta se a resposta se perder. */
  function esperado() {
    return { tipo, valor: lerValor(valor) as number, justificativa: justificativa.trim(), destino: tipo === 'sangria' ? destino : null }
  }

  /** Relê o caixa no banco. Achou o movimento: gravou. Não achou: não gravou e pode confirmar de novo. Não leu: segue travado. */
  async function conferir() {
    trava.current = true
    conferenciaPendente.current = false
    setIncerto({ lendo: true })
    const esp = esperado()
    try {
      const lido = await lerCaixa(caixaId as string)
      const achado = acharMovimentoGravado(lido.movimentos, antes.current, esp)
      if (achado) {
        trava.current = false
        concluir(achado.id, esp.valor)
        return
      }
      setGaveta(lido.gaveta)
      trava.current = false
      setIncerto(null)
      setErros({ geral: `O servidor não respondeu e ${nomeMovimento} não foi ${gravado}. Pode confirmar de novo` })
    } catch {
      conferenciaPendente.current = true
      setIncerto({ lendo: false })
    }
  }

  async function gravar(token: string | null) {
    const v = lerValor(valor) as number
    const j = justificativa.trim()
    try {
      const id =
        fornecedor && conta
          ? await lancarSangriaFornecedor(caixaId as string, conta.id, v, j, token)
          : await lancarMovimento(tipo, caixaId as string, v, j, token)
      concluir(id, v)
    } catch (e) {
      if (!respostaIncerta(e)) throw e
      // Não repete o envio: sem p_uuid_local, repetir pode gravar duas vezes. Confere no banco primeiro.
      await conferir()
    }
  }

  function tratarErro(e: unknown) {
    const erro = e instanceof ErroRpc ? e : new ErroRpc('erro_servidor', 'Erro no servidor. Tente de novo')
    if (erro.codigo === 'valor_invalido' || erro.codigo === 'sangria_maior_que_gaveta' || erro.codigo === 'valor_acima_conta') {
      setErros({ valor: erro.message })
      campoValor.current?.focus()
    } else if (erro.codigo === 'justificativa_obrigatoria') {
      setErros({ justificativa: erro.message })
    } else if (erro.codigo === 'conta_invalida') {
      // paga ou cancelada por outro lado: tira a escolha e relê as contas
      setErros({ conta: erro.message })
      setContaId(null)
      setContas(null)
    } else {
      setErros({ geral: erro.message })
    }
  }

  async function enviar(e?: FormEvent) {
    e?.preventDefault()
    if (trava.current || enviando || !caixaId || bloqueado) return
    const v = lerValor(valor)
    const novos: Erros = {}
    if (v == null || v <= 0) novos.valor = 'Informe um valor maior que zero'
    else if (fornecedor) novos.valor = erroDoValorNaConta(v, conta)
    if (fornecedor && !conta) novos.conta = 'Escolha a conta a pagar'
    if (!justificativa.trim()) novos.justificativa = 'Informe a justificativa'
    setErros(novos)
    if (novos.valor || novos.justificativa || novos.conta) {
      if (novos.valor) campoValor.current?.focus()
      return
    }
    trava.current = true
    setEnviando(true)
    try {
      await gravar(null)
    } catch (falha) {
      if (falha instanceof ErroRpc && (falha.codigo === 'senha_supervisor' || falha.codigo === 'senha_administrador')) {
        const lista = await listarAutorizadores(PERMISSAO[tipo]).catch(() => [] as Autorizador[])
        setErroSenha(undefined)
        setSenha({ autorizadores: lista, administrador: falha.codigo === 'senha_administrador' })
      } else {
        tratarErro(falha)
      }
    } finally {
      // com a resposta perdida e a leitura sem resposta, a trava fica até conferir
      if (!conferenciaPendente.current) trava.current = false
      setEnviando(false)
    }
  }

  async function autorizarEGravar(autorizadorId: string, senhaDigitada: string) {
    if (trava.current) return
    trava.current = true
    setConferindo(true)
    let token: string
    try {
      token = await pedirToken(PERMISSAO[tipo], autorizadorId, senhaDigitada, `${motivoSenha()} · ${justificativa.trim()}`)
    } catch (e) {
      setErroSenha(e instanceof Error ? e.message : 'Senha incorreta')
      trava.current = false
      setConferindo(false)
      return
    }
    setSenha(null)
    try {
      await gravar(token)
    } catch (e) {
      tratarErro(e)
    } finally {
      if (!conferenciaPendente.current) trava.current = false
      setConferindo(false)
    }
  }

  const sangriaPassa = tipo === 'sangria' && gaveta != null && (lerValor(valor) ?? 0) > gaveta
  const depois = gaveta != null ? gavetaDepois(gaveta, lerValor(valor)) : null

  return (
    <>
      <Janela
        aberta
        titulo={titulo}
        aoFechar={aoFechar}
        largura={fornecedor ? 640 : 560}
        focoInicial={campoValor}
        rodape={
          <Botao type="submit" form={idForm} variante="principal" tecla="Enter" disabled={enviando || bloqueado || !caixaId}>
            {enviando ? 'Gravando' : fornecedor ? 'Confirmar sangria' : 'Confirmar'}
          </Botao>
        }
      >
        <form id={idForm} onSubmit={(e) => void enviar(e)} noValidate className="flex flex-col gap-4">
          <dl className="flex flex-col gap-1 border-b border-linha pb-4 text-celula">
            <Info rotulo="Caixa" valor={caixa ? `Caixa de ${caixa.usuario_nome} · ${terminal}` : terminal} />
            {!fornecedor && <Info rotulo="Operador" valor={sessao.usuario?.nome ?? ''} />}
            {!fornecedor && <Info rotulo="Data" valor={hora != null ? `${formatarDataCurta(hora)} ${formatarHora(hora).slice(0, 5)}` : ''} mono />}
            <Info rotulo="Dinheiro na gaveta" valor={gaveta != null ? reais(gaveta) : ''} mono />
          </dl>

          {fechado && <Aviso tom="erro" titulo="Caixa fechado">Abra o caixa para lançar {nomeMovimento}.</Aviso>}
          {erros.geral && <Aviso tom="erro" titulo={erros.geral} />}
          {incerto && (
            <Aviso
              tom="aviso"
              titulo={incerto.lendo ? `Sem resposta do servidor. Conferindo se ${nomeMovimento} foi ${gravado}` : `Não deu para conferir se ${nomeMovimento} foi ${gravado}`}
              acao={
                incerto.lendo ? undefined : (
                  <Botao tamanho="compacto" onClick={() => void conferir()}>
                    Conferir de novo
                  </Botao>
                )
              }
            >
              {incerto.lendo ? 'Aguarde: não envie de novo' : 'Enquanto isso, não envie de novo'}
            </Aviso>
          )}

          {tipo === 'sangria' && (
            <SeletorDestino
              valor={destino}
              aoMudar={(d) => {
                setDestino(d)
                setErros({})
              }}
              desabilitado={bloqueado}
            />
          )}

          {fornecedor && (
            <ContasAPagar
              contas={contas}
              erro={erroContas}
              selecionada={conta?.id ?? null}
              aoEscolher={(c) => {
                if (c.id === contaId) return
                setContaId(c.id)
                setValor(formatarValor(valorSugerido(c)))
                setErros((x) => ({ ...x, conta: undefined, valor: undefined }))
              }}
              aoTentarDeNovo={carregarContas}
              desabilitado={bloqueado}
              erroEscolha={erros.conta}
            />
          )}

          <div className={cx(fornecedor && 'tablet:grid tablet:grid-cols-[minmax(0,15rem)_1fr] tablet:items-center tablet:gap-x-6')}>
            <Campo
              ref={campoValor}
              rotulo="Valor"
              mono
              grande
              inputMode="decimal"
              autoComplete="off"
              value={valor}
              disabled={bloqueado}
              erro={erros.valor ?? (sangriaPassa ? `Passa do dinheiro na gaveta (${reais(gaveta as number)})` : undefined)}
              onChange={(e) => {
                setValor(filtrarValor(e.target.value))
                if (erros.valor) setErros((x) => ({ ...x, valor: undefined }))
              }}
              onBlur={() => {
                const v = lerValor(valor)
                if (v != null) setValor(formatarValor(v))
              }}
              className={cx(!fornecedor && 'tablet:max-w-60')}
            />
            {fornecedor && (
              <div className="flex items-center justify-between gap-3 text-celula max-tablet:hidden">
                <span className="text-secundario">Gaveta depois</span>
                <span className="font-mono text-corpo text-tinta">{depois != null ? reais(depois) : ''}</span>
              </div>
            )}
          </div>
          <CampoTexto
            rotulo="Justificativa"
            value={justificativa}
            maxLength={200}
            disabled={bloqueado}
            erro={erros.justificativa}
            onChange={(e) => {
              setJustificativa(e.target.value)
              if (erros.justificativa) setErros((x) => ({ ...x, justificativa: undefined }))
            }}
            // Enter confirma (como o botão); Shift+Enter quebra a linha
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void enviar()
              }
            }}
          />
        </form>
      </Janela>
      <SenhaSupervisor
        aberta={!!senha}
        titulo={senha?.administrador ? 'Senha do administrador' : 'Senha do supervisor'}
        motivo={motivoSenha()}
        detalhe="Você não tem esta permissão. Quem tem autoriza com a senha dele"
        autorizadores={senha?.autorizadores.map((a) => ({ usuario: a.id, nome: a.nome, perfil: a.perfil }))}
        aoConfirmar={(id, s) => void autorizarEGravar(id, s)}
        aoCancelar={() => setSenha(null)}
        erro={erroSenha}
        aguardando={conferindo}
      />
    </>
  )
}

function Info({ rotulo, valor, mono = false }: { rotulo: string; valor: string; mono?: boolean }) {
  return (
    <div className="flex min-h-7 items-center justify-between gap-3">
      <dt className="text-secundario">{rotulo}</dt>
      <dd className={cx('min-w-0 truncate text-right text-tinta', mono && 'font-mono')}>{valor}</dd>
    </div>
  )
}

export function JanelaSangria(props: Omit<JanelaMovimentoProps, 'tipo'>) {
  return <JanelaMovimento tipo="sangria" {...props} />
}

export function JanelaSuprimento(props: Omit<JanelaMovimentoProps, 'tipo'>) {
  return <JanelaMovimento tipo="suprimento" {...props} />
}
