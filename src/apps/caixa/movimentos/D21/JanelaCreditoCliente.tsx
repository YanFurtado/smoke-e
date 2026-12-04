// D21 · Crédito do cliente no caixa (Menu principal › Crédito do cliente): cliente (pela janela do F1, D13;
// se a venda já tem cliente, vem preenchido), valor, forma em que recebeu, observação opcional e a senha do
// administrador. O banco grava o valor como saldo do cliente, marca no caixa aberto (entra no fechamento
// daquele caixa; em dinheiro soma na gaveta) e confere a autorização (caixa.credito_cliente).
// Envio: trava síncrona contra duplo envio e p_uuid_local (migração 1010): um uuid por operação, o mesmo em toda nova
// tentativa. Se a resposta se perde, a janela avisa e o operador confirma de novo; o banco devolve o lançamento já feito,
// sem creditar o cliente outra vez (ver ../D20/operacao.ts). A senha do administrador gera um token novo a cada tentativa.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Aviso, Botao, Campo, CampoSelecao, cx, Icone, Janela, reais, Tecla, useTeclas } from '@/ui'
import { ErroRpc } from '@/lib/rpc'
import { useSessaoCaixa } from '@/apps/caixa/_moldura'
import { useSituacaoCaixa } from '@/apps/caixa/movimentos/D01'
import { filtrarValor, formatarValor, lerValor } from '@/apps/caixa/movimentos/D01/formato'
import { CampoTexto } from '@/apps/caixa/movimentos/D20/CampoTexto'
import { centavosDaChave, pedeSenhaDeNovo, useOperacaoUnica } from '@/apps/caixa/movimentos/D20/operacao'
import { IdentificarCliente } from '@/apps/caixa/clientes/D13'
import { CadastroRapido } from '@/apps/caixa/clientes/D14'
import { useSessao } from '@/lib/sessao'
import { lancar, lerFormas, lerSaldo, listarAdministradores, pedirToken, PERMISSAO, type Administrador, type FormaRecebimento } from './banco'

export interface ClienteDoCredito {
  id: string
  nome: string
  telefone: string | null
}

export interface JanelaCreditoClienteProps {
  aberta: boolean
  /** Esc, Fechar: volta para a venda. */
  aoFechar: () => void
  /** Gravado (id do movimento, cliente e valor). */
  aoConcluir?: (movimentoId: string, cliente: ClienteDoCredito, valor: number) => void
  /** Cliente que já está na venda (F1): vem preenchido. */
  clienteInicial?: ClienteDoCredito | null
}

export function JanelaCreditoCliente({ aberta, ...props }: JanelaCreditoClienteProps) {
  if (!aberta) return null
  return <JanelaAberta {...props} />
}

interface Erros {
  cliente?: string
  valor?: string
  forma?: string
  senha?: string
  geral?: string
}

function JanelaAberta({ aoFechar, aoConcluir, clienteInicial = null }: Omit<JanelaCreditoClienteProps, 'aberta'>) {
  const idForm = useId()
  const sessao = useSessaoCaixa()
  const { temPermissao } = useSessao()
  const { situacao, caixa } = useSituacaoCaixa()
  const campoValor = useRef<HTMLInputElement>(null)
  const campoSenha = useRef<HTMLInputElement>(null)
  const botaoCliente = useRef<HTMLButtonElement>(null)

  const [cliente, setCliente] = useState<ClienteDoCredito | null>(clienteInicial)
  const [saldo, setSaldo] = useState<number | null>(null)
  const [valor, setValor] = useState('')
  const [formas, setFormas] = useState<FormaRecebimento[]>([])
  const [formaId, setFormaId] = useState<string>('')
  const [observacao, setObservacao] = useState('')
  // O banco pede a senha do administrador a quem não tem caixa.credito_cliente (só o administrador tem).
  const [pedeSenha, setPedeSenha] = useState(!temPermissao(PERMISSAO))
  const [administradores, setAdministradores] = useState<Administrador[]>([])
  const [adminId, setAdminId] = useState('')
  const [senha, setSenha] = useState('')
  const [erros, setErros] = useState<Erros>({})
  const [enviando, setEnviando] = useState(false)
  // A última resposta se perdeu: o banco pode ter creditado. Confirmar de novo manda o mesmo uuid.
  const [incerto, setIncerto] = useState(false)
  // Trava síncrona: dois Enter no mesmo instante não passam (o estado do React só vale no próximo render).
  const trava = useRef(false)
  const operacao = useOperacaoUnica()
  const [f1, setF1] = useState(!clienteInicial)
  const [f2, setF2] = useState<string | null>(null)

  const lojaId = sessao.loja?.id ?? null
  useEffect(() => {
    if (!lojaId) return
    lerFormas(lojaId)
      .then((f) => {
        setFormas(f)
        setFormaId((atual) => atual || f[0]?.id || '')
      })
      .catch((e) => setErros((x) => ({ ...x, geral: e instanceof Error ? e.message : 'Erro ao ler as formas' })))
  }, [lojaId])

  useEffect(() => {
    setSaldo(null)
    if (!cliente) return
    let vivo = true
    lerSaldo(cliente.id)
      .then((s) => vivo && setSaldo(s))
      .catch(() => vivo && setSaldo(null))
    return () => {
      vivo = false
    }
  }, [cliente])

  useEffect(() => {
    if (!pedeSenha) return
    listarAdministradores()
      .then((l) => {
        setAdministradores(l)
        setAdminId((atual) => atual || l[0]?.id || '')
      })
      .catch(() => setAdministradores([]))
  }, [pedeSenha])

  const fechado = situacao !== 'aberto' && situacao !== 'carregando'
  const v = lerValor(valor)
  const saldoDepois = saldo != null && v != null ? Math.round((saldo + v) * 100) / 100 : null

  async function enviar(e?: FormEvent) {
    e?.preventDefault()
    if (trava.current || enviando || fechado || !caixa) return
    const novos: Erros = {}
    if (!cliente) novos.cliente = 'Escolha o cliente'
    if (v == null || v <= 0) novos.valor = 'Informe um valor maior que zero'
    if (!formaId) novos.forma = 'Escolha a forma em que recebeu'
    if (pedeSenha && (!adminId || !senha)) novos.senha = 'Informe a senha do administrador'
    setErros(novos)
    if (Object.keys(novos).length) {
      if (novos.valor) campoValor.current?.focus()
      else if (novos.senha) campoSenha.current?.focus()
      return
    }
    trava.current = true
    setEnviando(true)
    const motivo = `Crédito de ${reais(v as number).replace(/\u00a0/g, ' ')} para ${cliente!.nome}`
    const dados = { caixaId: caixa.id, clienteId: cliente!.id, valor: v as number, formaId, observacao: observacao.trim() || undefined }
    try {
      let token: string | null = null
      if (pedeSenha) {
        try {
          token = await pedirToken(adminId, senha, motivo)
        } catch (falha) {
          setSenha('')
          setErros({ senha: falha instanceof Error ? falha.message : 'Senha incorreta' })
          campoSenha.current?.focus()
          return
        }
      }
      // A mesma operação (caixa, cliente, valor, forma e observação) tem sempre o mesmo uuid.
      const uuidLocal = operacao.uuid(JSON.stringify([dados.caixaId, dados.clienteId, centavosDaChave(dados.valor), dados.formaId, dados.observacao ?? null]))
      let id: string
      try {
        id = await lancar({ ...dados, token, uuidLocal })
      } catch (falha) {
        if (operacao.falhou(falha) === 'incerta') {
          // Não adivinha: confirmar de novo manda o mesmo uuid e o banco responde se já creditou.
          setIncerto(true)
          return
        }
        setIncerto(false)
        throw falha
      }
      operacao.encerrar()
      setIncerto(false)
      aoConcluir?.(id, cliente!, v as number)
      aoFechar()
    } catch (falha) {
      const erro = falha instanceof ErroRpc ? falha : new ErroRpc('erro_servidor', 'Erro no servidor. Tente de novo')
      if (erro.codigo === 'senha_administrador' || erro.codigo === 'senha_supervisor') {
        setPedeSenha(true)
        setErros({ senha: 'Esta função pede a senha do administrador' })
      } else if (pedeSenhaDeNovo(erro)) {
        // O token não serve mais: pede a senha de novo (o uuid é o mesmo).
        setSenha('')
        setErros({ senha: erro.message })
        campoSenha.current?.focus()
      } else if (erro.codigo === 'valor_invalido') setErros({ valor: erro.message })
      else if (erro.codigo === 'forma_invalida') setErros({ forma: erro.message })
      else if (erro.codigo === 'cliente_inexistente') setErros({ cliente: erro.message })
      else if (erro.codigo === 'uuid_local_em_uso') setErros({ geral: `${erro.message}. Confira o saldo do cliente antes de lançar de novo` })
      else setErros({ geral: erro.message })
    } finally {
      trava.current = false
      setEnviando(false)
    }
  }

  return (
    <>
      <Janela
        aberta
        titulo="Crédito do cliente"
        aoFechar={aoFechar}
        largura={640}
        focoInicial={cliente ? campoValor : botaoCliente}
        rodape={
          <Botao type="submit" form={idForm} variante="principal" tecla="Enter" disabled={enviando || fechado || !caixa}>
            {enviando ? 'Lançando' : 'Lançar crédito'}
          </Botao>
        }
      >
        <TeclaF1 aoF1={() => setF1(true)} ativo={!f1 && !f2} />
        <form id={idForm} onSubmit={(e) => void enviar(e)} noValidate className="flex flex-col gap-4">
          {fechado && <Aviso tom="erro" titulo="Caixa fechado">Abra o caixa para lançar o crédito do cliente.</Aviso>}
          {erros.geral && <Aviso tom="erro" titulo={erros.geral} />}
          {incerto && (
            <Aviso tom="aviso" titulo="Sem resposta do servidor">
              O crédito pode já ter sido lançado. Confirme de novo: o banco não credita duas vezes
            </Aviso>
          )}

          <div className="flex flex-col gap-1">
            <span className="text-celula leading-4 text-secundario">Cliente</span>
            <button
              ref={botaoCliente}
              type="button"
              onClick={() => setF1(true)}
              aria-label={cliente ? `Cliente ${cliente.nome}. Trocar cliente (F1)` : 'Escolher cliente (F1)'}
              className={cx(
                'flex min-h-12 items-center gap-3 rounded-controle border px-3 text-left text-corpo transition-colors duration-150 ease-padrao focus-visible:border-app focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-app',
                erros.cliente ? 'border-erro' : 'border-linha-forte',
                cliente ? 'bg-campo' : 'bg-cartao hover:bg-campo',
              )}
            >
              <Icone nome={cliente ? 'pessoa' : 'busca'} className="shrink-0 text-apagado" />
              <span className={cx('min-w-0 flex-1 truncate', !cliente && 'text-apagado')}>{cliente ? cliente.nome : 'CPF, CNPJ, telefone ou nome'}</span>
              {cliente && saldo != null && <span className="shrink-0 font-mono text-celula text-secundario">saldo {reais(saldo)}</span>}
              <span className="max-tablet:hidden">
                <Tecla aria-hidden>F1</Tecla>
              </span>
            </button>
            {erros.cliente && <p className="text-meta text-erro">{erros.cliente}</p>}
          </div>

          <div className="grid gap-4 tablet:grid-cols-[180px_minmax(0,1fr)]">
            <Campo
              ref={campoValor}
              rotulo="Valor"
              mono
              inputMode="decimal"
              autoComplete="off"
              value={valor}
              disabled={fechado}
              erro={erros.valor}
              onChange={(e) => {
                setValor(filtrarValor(e.target.value))
                if (erros.valor) setErros((x) => ({ ...x, valor: undefined }))
              }}
              onBlur={() => {
                const n = lerValor(valor)
                if (n != null) setValor(formatarValor(n))
              }}
            />
            <div className="flex min-w-0 flex-col gap-1">
              <span id={`${idForm}-forma`} className="text-celula leading-4 text-secundario">
                Forma em que recebeu
              </span>
              <div role="radiogroup" aria-labelledby={`${idForm}-forma`} className="grid grid-cols-2 gap-2 tablet:grid-flow-col tablet:auto-cols-fr tablet:grid-cols-none">
                {formas.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="radio"
                    aria-checked={f.id === formaId}
                    disabled={fechado}
                    onClick={() => setFormaId(f.id)}
                    className={cx(
                      'h-10 truncate rounded-controle border px-3 text-corpo transition-colors duration-150 ease-padrao disabled:opacity-60',
                      f.id === formaId ? 'selecionado' : 'border-linha-forte bg-cartao hover:bg-campo',
                    )}
                  >
                    {f.nome}
                  </button>
                ))}
              </div>
              {erros.forma && <p className="text-meta text-erro">{erros.forma}</p>}
            </div>
          </div>

          <CampoTexto
            rotulo="Observação (opcional)"
            rows={2}
            maxLength={200}
            value={observacao}
            disabled={fechado}
            onChange={(e) => setObservacao(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void enviar()
              }
            }}
          />

          <div className="flex items-center justify-between text-celula">
            <span className="text-secundario">Saldo depois</span>
            <span className="font-mono text-tinta">{saldoDepois != null ? reais(saldoDepois) : '—'}</span>
          </div>

          {pedeSenha && (
            <fieldset className="flex flex-col gap-3 border-t border-linha pt-4">
              <legend className="sr-only">Senha do administrador</legend>
              <h3 className="text-destaque font-medium" aria-hidden>
                Senha do administrador
              </h3>
              <div className="grid gap-3 tablet:grid-cols-2">
                {administradores.length > 1 ? (
                  <CampoSelecao rotulo="Administrador" value={adminId} onChange={(e) => setAdminId(e.target.value)}>
                    {administradores.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nome}
                      </option>
                    ))}
                  </CampoSelecao>
                ) : (
                  <Campo rotulo="Administrador" readOnly tabIndex={-1} value={administradores[0]?.nome ?? ''} />
                )}
                <Campo
                  ref={campoSenha}
                  rotulo="Senha"
                  type="password"
                  autoComplete="off"
                  value={senha}
                  erro={erros.senha}
                  onChange={(e) => {
                    setSenha(e.target.value)
                    if (erros.senha) setErros((x) => ({ ...x, senha: undefined }))
                  }}
                />
              </div>
            </fieldset>
          )}
        </form>
      </Janela>

      <IdentificarCliente
        aberta={f1 && f2 == null}
        clienteAtual={cliente}
        aoEscolher={(c) => {
          if (c) {
            setCliente({ id: c.id, nome: c.nome, telefone: c.telefone })
            setErros((x) => ({ ...x, cliente: undefined }))
          }
          setF1(false)
          requestAnimationFrame(() => campoValor.current?.focus())
        }}
        aoFechar={() => setF1(false)}
        aoCadastrar={(texto) => setF2(texto)}
      />
      <CadastroRapido
        aberta={f2 != null}
        textoInicial={f2 ?? ''}
        aoSalvar={(c) => {
          setCliente({ id: c.id, nome: c.nome, telefone: c.telefone })
          setF2(null)
          setF1(false)
        }}
        aoFechar={() => setF2(null)}
      />
    </>
  )
}

/** F1 dentro da janela abre o Identificar cliente (precisa estar dentro da camada da Janela). */
function TeclaF1({ aoF1, ativo }: { aoF1: () => void; ativo: boolean }) {
  useTeclas({ F1: aoF1 }, { ativo })
  return null
}
