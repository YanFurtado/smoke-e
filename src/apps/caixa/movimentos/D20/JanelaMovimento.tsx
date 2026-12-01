// D20 · Sangria e Suprimento: valor + justificativa + Confirmar, com o caixa, o operador, a data do
// servidor e o dinheiro na gaveta. O banco marca o movimento no caixa (data e operador), lança no Caixa
// geral, entra no fechamento daquele caixa e recusa sangria maior que a gaveta. Sem a permissão
// (caixa.sangria / caixa.suprimento) o banco pede a senha do supervisor: SenhaSupervisor + autorizar e
// a gravação é repetida com o token.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Aviso, Botao, Campo, cx, Janela, reais, SenhaSupervisor } from '@/ui'
import { ErroRpc } from '@/lib/rpc'
import { formatarHora, nomeDoTerminal, useHoraServidor, useSessaoCaixa } from '@/apps/caixa/_moldura'
import { useSituacaoCaixa } from '@/apps/caixa/movimentos/D01'
import { filtrarValor, formatarDataCurta, formatarValor, lerValor } from '@/apps/caixa/movimentos/D01/formato'
import { lancarMovimento, lerGaveta, listarAutorizadores, pedirToken, type Autorizador, type TipoMovimento } from './banco'
import { CampoTexto } from './CampoTexto'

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

export function JanelaMovimento({ aberta, ...props }: JanelaMovimentoProps) {
  if (!aberta) return null
  return <JanelaAberta {...props} />
}

interface Erros {
  valor?: string
  justificativa?: string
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
  const [erros, setErros] = useState<Erros>({})
  const [gaveta, setGaveta] = useState<number | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [senha, setSenha] = useState<PedidoSenha | null>(null)
  const [erroSenha, setErroSenha] = useState<string | undefined>()
  const [conferindo, setConferindo] = useState(false)

  const caixaId = caixa?.id ?? null
  useEffect(() => {
    if (!caixaId) return
    lerGaveta(caixaId)
      .then(setGaveta)
      .catch(() => setGaveta(null))
  }, [caixaId])

  const fechado = situacao !== 'aberto' && situacao !== 'carregando'
  const titulo = TITULO[tipo]
  const terminal = info ? nomeDoTerminal(info.terminal.numero) : sessao.terminal ? nomeDoTerminal(sessao.terminal.numero) : ''
  // espaço comum (o reais() usa espaço que não quebra): o motivo também vai gravado em autorizacoes
  const motivoSenha = () => `${titulo} de ${reais(lerValor(valor) ?? 0).replace(/ /g, ' ')}`

  async function gravar(token: string | null) {
    const v = lerValor(valor) as number
    const id = await lancarMovimento(tipo, caixaId as string, v, justificativa.trim(), token)
    aoConcluir?.(id, v)
    aoFechar()
  }

  function tratarErro(e: unknown) {
    const erro = e instanceof ErroRpc ? e : new ErroRpc('erro_servidor', 'Erro no servidor. Tente de novo')
    if (erro.codigo === 'valor_invalido' || erro.codigo === 'sangria_maior_que_gaveta') {
      setErros({ valor: erro.message })
      campoValor.current?.focus()
    } else if (erro.codigo === 'justificativa_obrigatoria') {
      setErros({ justificativa: erro.message })
    } else {
      setErros({ geral: erro.message })
    }
  }

  async function enviar(e?: FormEvent) {
    e?.preventDefault()
    if (enviando || !caixaId || fechado) return
    const v = lerValor(valor)
    const novos: Erros = {}
    if (v == null || v <= 0) novos.valor = 'Informe um valor maior que zero'
    if (!justificativa.trim()) novos.justificativa = 'Informe a justificativa'
    setErros(novos)
    if (novos.valor || novos.justificativa) {
      if (novos.valor) campoValor.current?.focus()
      return
    }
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
      setEnviando(false)
    }
  }

  async function autorizarEGravar(autorizadorId: string, senhaDigitada: string) {
    setConferindo(true)
    let token: string
    try {
      token = await pedirToken(PERMISSAO[tipo], autorizadorId, senhaDigitada, `${motivoSenha()} · ${justificativa.trim()}`)
    } catch (e) {
      setErroSenha(e instanceof Error ? e.message : 'Senha incorreta')
      setConferindo(false)
      return
    }
    setSenha(null)
    try {
      await gravar(token)
    } catch (e) {
      tratarErro(e)
    } finally {
      setConferindo(false)
    }
  }

  const sangriaPassa = tipo === 'sangria' && gaveta != null && (lerValor(valor) ?? 0) > gaveta

  return (
    <>
      <Janela
        aberta
        titulo={titulo}
        aoFechar={aoFechar}
        largura={560}
        focoInicial={campoValor}
        rodape={
          <Botao type="submit" form={idForm} variante="principal" tecla="Enter" disabled={enviando || fechado || !caixaId}>
            {enviando ? 'Gravando' : 'Confirmar'}
          </Botao>
        }
      >
        <form id={idForm} onSubmit={(e) => void enviar(e)} noValidate className="flex flex-col gap-4">
          <dl className="flex flex-col gap-1 border-b border-linha pb-4 text-celula">
            <Info rotulo="Caixa" valor={caixa ? `Caixa de ${caixa.usuario_nome} · ${terminal}` : terminal} />
            <Info rotulo="Operador" valor={sessao.usuario?.nome ?? ''} />
            <Info rotulo="Data" valor={hora != null ? `${formatarDataCurta(hora)} ${formatarHora(hora).slice(0, 5)}` : ''} mono />
            <Info rotulo="Dinheiro na gaveta" valor={gaveta != null ? reais(gaveta) : ''} mono />
          </dl>

          {fechado && <Aviso tom="erro" titulo="Caixa fechado">Abra o caixa para lançar {tipo === 'sangria' ? 'a sangria' : 'o suprimento'}.</Aviso>}
          {erros.geral && <Aviso tom="erro" titulo={erros.geral} />}

          <Campo
            ref={campoValor}
            rotulo="Valor"
            mono
            grande
            inputMode="decimal"
            autoComplete="off"
            value={valor}
            disabled={fechado}
            erro={erros.valor ?? (sangriaPassa ? `Passa do dinheiro na gaveta (${reais(gaveta as number)})` : undefined)}
            onChange={(e) => {
              setValor(filtrarValor(e.target.value))
              if (erros.valor) setErros((x) => ({ ...x, valor: undefined }))
            }}
            onBlur={() => {
              const v = lerValor(valor)
              if (v != null) setValor(formatarValor(v))
            }}
            className="tablet:max-w-60"
          />
          <CampoTexto
            rotulo="Justificativa"
            value={justificativa}
            maxLength={200}
            disabled={fechado}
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
          {tipo === 'sangria' && <Campo rotulo="Destino" value="Conta do banco" readOnly tabIndex={-1} />}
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
