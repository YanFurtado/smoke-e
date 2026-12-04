// D20 · Sangria e Suprimento: valor + justificativa + Confirmar, com o caixa, o operador, a data do
// servidor e o dinheiro na gaveta. O banco marca o movimento no caixa (data e operador), lança no Caixa
// geral, entra no fechamento daquele caixa e recusa sangria maior que a gaveta. Sem a permissão
// (caixa.sangria / caixa.suprimento) o banco pede a senha do supervisor: SenhaSupervisor + autorizar e
// a gravação é repetida com o token.
// D20b (P9): a sangria escolhe o destino. "Pagamento a fornecedor" pede a conta a pagar em aberto e o banco dá
// baixa nela na mesma transação da sangria.
// Envio: o duplo envio é travado na hora (useRef) e a gravação leva p_uuid_local (migração 1010): um uuid por operação, o
// mesmo em toda nova tentativa. Se a resposta se perde, a janela avisa e o operador confirma de novo; o banco devolve a
// sangria ou o suprimento já feito, sem lançar outra vez e sem pedir o token de novo (ver operacao.ts).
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
import { centavosDaChave, pedeSenhaDeNovo, useOperacaoUnica } from './operacao'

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
  // A última resposta se perdeu: o banco pode ter gravado. Confirmar de novo manda o mesmo uuid.
  const [incerto, setIncerto] = useState(false)
  // Trava síncrona: dois Enter no mesmo instante não passam (o estado do React só vale no próximo render).
  const trava = useRef(false)
  const carregandoContas = useRef(false)
  const operacao = useOperacaoUnica()
  // O token de uso único da última tentativa que ficou sem resposta (vale só para os mesmos dados). Se a primeira chegou ao banco,
  // a repetição devolve o movimento antes de conferir o token; se não chegou, o token ainda serve (2 minutos).
  const tokenGuardado = useRef<{ chave: string; token: string } | null>(null)
  // A senha pedida foi a do administrador? (a recusa do token não diz, e a janela da senha precisa do título certo)
  const senhaDoAdministrador = useRef(false)

  const caixaId = caixa?.id ?? null
  const lojaId = info?.loja?.id ?? null
  useEffect(() => {
    if (!caixaId) return
    lerCaixa(caixaId)
      .then((c) => setGaveta(c.gaveta))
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
  const bloqueado = fechado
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

  /** Os dados que o banco compara numa repetição: a mesma operação tem a mesma chave e, portanto, o mesmo uuid. */
  function chaveDaOperacao(): string {
    const v = lerValor(valor)
    return JSON.stringify([tipo, caixaId, v == null ? null : centavosDaChave(v), justificativa.trim(), tipo === 'sangria' ? destino : null, fornecedor ? (conta?.id ?? null) : null])
  }

  async function gravar(token: string | null) {
    const v = lerValor(valor) as number
    const j = justificativa.trim()
    const chave = chaveDaOperacao()
    const uuid = operacao.uuid(chave)
    let id: string
    try {
      id =
        fornecedor && conta
          ? await lancarSangriaFornecedor(caixaId as string, conta.id, v, j, token, uuid)
          : await lancarMovimento(tipo, caixaId as string, v, j, token, uuid)
    } catch (e) {
      tokenGuardado.current = null
      if (operacao.falhou(e) === 'incerta') {
        // Não relê o caixa para adivinhar: confirmar de novo manda o mesmo uuid e o banco responde se já gravou.
        if (token) tokenGuardado.current = { chave, token }
        setIncerto(true)
        return
      }
      setIncerto(false)
      throw e
    }
    operacao.encerrar()
    tokenGuardado.current = null
    setIncerto(false)
    concluir(id, v)
  }

  const tokenDaOperacao = () => (tokenGuardado.current?.chave === chaveDaOperacao() ? tokenGuardado.current.token : null)

  function tratarErro(e: unknown) {
    const erro = e instanceof ErroRpc ? e : new ErroRpc('erro_servidor', 'Erro no servidor. Tente de novo')
    if (erro.codigo === 'valor_invalido' || erro.codigo === 'sangria_maior_que_gaveta' || erro.codigo === 'valor_acima_conta') {
      setErros({ valor: erro.message })
      campoValor.current?.focus()
    } else if (erro.codigo === 'justificativa_obrigatoria') {
      setErros({ justificativa: erro.message })
    } else if (erro.codigo === 'uuid_local_em_uso') {
      // O banco já gravou esta operação com outros dados (resposta perdida e o operador mudou um valor).
      setErros({ geral: `${erro.message}. Confira os movimentos do caixa antes de lançar de novo` })
    } else if (erro.codigo === 'conta_invalida') {
      // paga ou cancelada por outro lado: tira a escolha e relê as contas
      setErros({ conta: erro.message })
      setContaId(null)
      setContas(null)
    } else {
      setErros({ geral: erro.message })
    }
  }

  /** Pede a senha de quem autoriza (o banco recusou por falta de permissão, ou o token não serve mais); o resto é erro da tela. */
  async function tratarFalha(falha: unknown) {
    const codigo = falha instanceof ErroRpc ? falha.codigo : ''
    const tokenRecusado = pedeSenhaDeNovo(falha)
    if (codigo === 'senha_supervisor' || codigo === 'senha_administrador' || tokenRecusado) {
      senhaDoAdministrador.current = codigo === 'senha_administrador' || (tokenRecusado && senhaDoAdministrador.current)
      const lista = await listarAutorizadores(PERMISSAO[tipo]).catch(() => [] as Autorizador[])
      // O uuid continua o mesmo: se o banco já gravou, a repetição devolve o movimento antes de pedir o token.
      setErroSenha(tokenRecusado && falha instanceof Error ? falha.message : undefined)
      setSenha({ autorizadores: lista, administrador: senhaDoAdministrador.current })
    } else {
      tratarErro(falha)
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
      await gravar(tokenDaOperacao())
    } catch (falha) {
      await tratarFalha(falha)
    } finally {
      trava.current = false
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
      await tratarFalha(e)
    } finally {
      trava.current = false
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
            <Aviso tom="aviso" titulo="Sem resposta do servidor">
              {`${nomeMovimento.charAt(0).toUpperCase()}${nomeMovimento.slice(1)} pode já ter sido ${gravado}. Confirme de novo: o banco não lança duas vezes`}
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
