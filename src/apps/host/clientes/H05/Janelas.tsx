// Janelas da H05: Ajustar crédito, Alterar limite e bloqueio e Excluir cliente. Cada gravação passa por
// useAutorizacao (quem não tem a permissão digita a senha do administrador; o banco confere e grava quem autorizou).
import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ErroRpc } from '@/lib/rpc'
import { autorizacaoCancelada, AUTORIZACAO_CANCELADA, type UsoAutorizacao } from '@/lib/sessao'
import { Aviso, Botao, Campo, Chave, Janela, Opcao, reais, useTeclas } from '@/ui'
import { gravarAjusteCredito, gravarExclusao, gravarLimite } from './dados'
import { lerValor, MOTIVOS_EXCLUSAO } from './regras'

const textoErro = (e: unknown) => (e instanceof ErroRpc ? e.message : e instanceof Error && e.message ? e.message : 'Erro no servidor. Tente de novo')

function Formulario({ aoEnviar, children }: { aoEnviar: () => void; children: ReactNode }) {
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        aoEnviar()
      }}
    >
      {children}
      <button type="submit" hidden />
    </form>
  )
}

// ── Ajustar crédito ─────────────────────────────────────────────────────────

export interface AjustarCreditoProps {
  aberta: boolean
  aut: UsoAutorizacao
  clienteId: string
  nome: string
  saldo: number
  aoFechar: () => void
  /** Depois de gravar: a tela relê o saldo e os movimentos. */
  aoSalvar: () => void
}

export function AjustarCredito({ aberta, ...p }: AjustarCreditoProps) {
  if (!aberta) return null
  return <AjustarAberta {...p} />
}

function AjustarAberta({ aut, clienteId, nome, saldo, aoFechar, aoSalvar }: Omit<AjustarCreditoProps, 'aberta'>) {
  const [tipo, setTipo] = useState<'adicionar' | 'retirar'>('adicionar')
  const [valor, setValor] = useState('')
  const [motivo, setMotivo] = useState('')
  const [erros, setErros] = useState<{ valor?: string; motivo?: string }>({})
  const [erro, setErro] = useState<string | null>(null)
  const [gravando, setGravando] = useState(false)

  async function salvar() {
    if (gravando) return
    const v = lerValor(valor)
    const e: { valor?: string; motivo?: string } = {}
    if (v == null || v <= 0) e.valor = 'Informe um valor maior que zero'
    else if (tipo === 'retirar' && v > saldo) e.valor = `Não dá para retirar mais do que o saldo (${reais(saldo)})`
    if (!motivo.trim()) e.motivo = 'Informe o motivo'
    setErros(e)
    setErro(null)
    if (e.valor || e.motivo || v == null) return
    setGravando(true)
    try {
      const o = tipo === 'adicionar' ? 'Adicionar' : 'Retirar'
      await aut.executar('clientes.credito_ajustar', `${o} ${reais(v)} de crédito de ${nome}`, (token) => gravarAjusteCredito(clienteId, tipo, v, motivo.trim(), token))
      aoSalvar()
    } catch (x) {
      if (!autorizacaoCancelada(x)) setErro(textoErro(x))
    } finally {
      setGravando(false)
    }
  }

  return (
    <Janela
      aberta
      titulo="Ajustar crédito"
      aoFechar={aoFechar}
      largura={480}
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="principal" onClick={() => void salvar()} disabled={gravando}>
            Confirmar ajuste
          </Botao>
        </>
      }
    >
      <Formulario aoEnviar={() => void salvar()}>
        <div className="flex items-baseline justify-between rounded-controle bg-campo px-4 py-3">
          <span className="text-celula text-secundario">Saldo de {nome}</span>
          <span className="numeros font-mono text-destaque text-tinta">{reais(saldo)}</span>
        </div>
        {erro && <Aviso tom="erro" titulo={erro} />}
        <fieldset className="flex gap-6">
          <legend className="mb-1 text-celula text-secundario">O que fazer</legend>
          <Opcao name="tipo-ajuste" rotulo="Adicionar" checked={tipo === 'adicionar'} onChange={() => setTipo('adicionar')} />
          <Opcao name="tipo-ajuste" rotulo="Retirar" checked={tipo === 'retirar'} onChange={() => setTipo('retirar')} />
        </fieldset>
        <Campo rotulo="Valor (R$)" mono inputMode="decimal" value={valor} onChange={(e) => (setValor(e.target.value), setErros((a) => ({ ...a, valor: undefined })))} erro={erros.valor} />
        <Campo rotulo="Motivo" value={motivo} onChange={(e) => (setMotivo(e.target.value), setErros((a) => ({ ...a, motivo: undefined })))} erro={erros.motivo} ajuda="Obrigatório. Fica no registro do crédito" />
        <p className="text-meta text-apagado">O ajuste não mexe no caixa. Pede a senha do administrador.</p>
      </Formulario>
    </Janela>
  )
}

// ── Alterar limite e bloqueio a prazo ───────────────────────────────────────

export interface AlterarLimiteProps {
  aberta: boolean
  aut: UsoAutorizacao
  clienteId: string
  nome: string
  limite: number
  emAberto: number
  bloqueado: boolean
  aoFechar: () => void
  /** O banco aceita limite abaixo do que o cliente já deve e devolve o aviso. */
  aoSalvar: (aviso: string | null) => void
}

export function AlterarLimite({ aberta, ...p }: AlterarLimiteProps) {
  if (!aberta) return null
  return <LimiteAberta {...p} />
}

function LimiteAberta({ aut, clienteId, nome, limite, emAberto, bloqueado, aoFechar, aoSalvar }: Omit<AlterarLimiteProps, 'aberta'>) {
  const [texto, setTexto] = useState(String(limite).replace('.', ','))
  const [bloqueio, setBloqueio] = useState(bloqueado)
  const [erroCampo, setErroCampo] = useState<string | undefined>()
  const [erro, setErro] = useState<string | null>(null)
  const [gravando, setGravando] = useState(false)

  async function salvar() {
    if (gravando) return
    const v = lerValor(texto)
    setErro(null)
    if (v == null) {
      setErroCampo('Informe o limite (zero = não compra a prazo)')
      return
    }
    setErroCampo(undefined)
    setGravando(true)
    try {
      const aviso = await aut.executar('clientes.limite_prazo', `Limite a prazo de ${nome}: ${reais(v)}${bloqueio ? ', bloqueado' : ''}`, (token) => gravarLimite(clienteId, v, bloqueio, token))
      aoSalvar(aviso)
    } catch (x) {
      if (!autorizacaoCancelada(x)) setErro(textoErro(x))
    } finally {
      setGravando(false)
    }
  }

  return (
    <Janela
      aberta
      titulo="Alterar limite e bloqueio"
      aoFechar={aoFechar}
      largura={480}
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="principal" onClick={() => void salvar()} disabled={gravando}>
            Salvar
          </Botao>
        </>
      }
    >
      <Formulario aoEnviar={() => void salvar()}>
        {erro && <Aviso tom="erro" titulo={erro} />}
        <Campo
          rotulo="Limite a prazo (R$)"
          mono
          inputMode="decimal"
          value={texto}
          onChange={(e) => (setTexto(e.target.value), setErroCampo(undefined))}
          erro={erroCampo}
          ajuda={`Em aberto hoje: ${reais(emAberto)}. Zero: o cliente não compra a prazo`}
        />
        <Chave ligada={bloqueio} aoMudar={setBloqueio} rotulo="Bloquear vendas a prazo" sub="O cliente continua comprando nas outras formas de pagamento" />
        <p className="text-meta text-apagado">Pede a senha do administrador. Limite abaixo do que o cliente já deve é aceito, com aviso.</p>
      </Formulario>
    </Janela>
  )
}

// ── Excluir cliente ─────────────────────────────────────────────────────────

export interface ExcluirClienteProps {
  aberta: boolean
  aut: UsoAutorizacao
  clienteId: string
  nome: string
  /** Parcelas em aberto (da ficha): com elas o banco recusa a exclusão. */
  emAberto: number
  /** Quem já tem clientes.excluir não digita senha: a pergunta "Deseja mesmo excluir" vem antes de gravar. */
  podeExcluir: boolean
  aoFechar: () => void
  aoExcluido: () => void
}

export function ExcluirCliente({ aberta, ...p }: ExcluirClienteProps) {
  if (!aberta) return null
  return <ExcluirAberta {...p} />
}

function TeclasConfirma({ aoSim, aoNao }: { aoSim: () => void; aoNao: () => void }) {
  useTeclas({ S: aoSim, N: aoNao })
  return null
}

function ExcluirAberta({ aut, clienteId, nome, emAberto, podeExcluir, aoFechar, aoExcluido }: Omit<ExcluirClienteProps, 'aberta'>) {
  const [motivo, setMotivo] = useState('')
  const [descricao, setDescricao] = useState('')
  const [erros, setErros] = useState<{ motivo?: string; descricao?: string }>({})
  const [erro, setErro] = useState<string | null>(null)
  const [gravando, setGravando] = useState(false)
  const [pergunta, setPergunta] = useState<((sim: boolean) => void) | null>(null)
  const manter = useRef<HTMLButtonElement>(null)
  const comParcelas = emAberto > 0

  const perguntar = () => new Promise<boolean>((resolver) => setPergunta(() => resolver))
  const responder = (sim: boolean) => {
    const r = pergunta
    setPergunta(null)
    r?.(sim)
  }

  async function continuar() {
    if (gravando || comParcelas) return
    const e: { motivo?: string; descricao?: string } = {}
    if (!motivo) e.motivo = 'Escolha o motivo'
    if (motivo === 'outro' && !descricao.trim()) e.descricao = 'Descreva o motivo'
    setErros(e)
    setErro(null)
    if (e.motivo || e.descricao) return
    setGravando(true)
    // Quem tem a permissão: pergunta e grava. Quem não tem: o banco recusa sem token, a senha vem antes e a pergunta
    // depois. Em qualquer caso nada é apagado antes de "Sim, excluir".
    let confirmado = false
    try {
      await aut.executar('clientes.excluir', `Excluir o cadastro de ${nome}`, async (token) => {
        if (!confirmado && (token !== null || podeExcluir)) {
          if (!(await perguntar())) throw new ErroRpc(AUTORIZACAO_CANCELADA, 'Cadastro mantido')
          confirmado = true
        }
        return await gravarExclusao(clienteId, motivo, descricao, token)
      })
      aoExcluido()
    } catch (x) {
      if (!autorizacaoCancelada(x)) setErro(textoErro(x))
    } finally {
      setGravando(false)
    }
  }

  return (
    <>
      <Janela
        aberta
        titulo="Excluir cliente"
        aoFechar={aoFechar}
        largura={480}
        rodape={
          <>
            <Botao onClick={aoFechar}>Cancelar</Botao>
            <Botao variante="perigo" onClick={() => void continuar()} disabled={gravando || comParcelas}>
              Continuar
            </Botao>
          </>
        }
      >
        <Formulario aoEnviar={() => void continuar()}>
          <p className="text-corpo text-tinta">Excluir o cadastro de {nome}. Escolha o motivo; a senha do administrador é pedida em seguida.</p>
          {comParcelas && (
            <Aviso tom="erro" titulo="Cliente com parcelas em aberto não pode ser excluído">
              Em aberto: {reais(emAberto)}. Dê baixa ou cancele as parcelas antes.
            </Aviso>
          )}
          {erro && <Aviso tom="erro" titulo={erro} />}
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-celula text-secundario">Motivo</legend>
            {MOTIVOS_EXCLUSAO.map((m) => (
              <Opcao
                key={m.id}
                name="motivo-exclusao"
                rotulo={m.rotulo}
                checked={motivo === m.id}
                onChange={() => (setMotivo(m.id), setErros((a) => ({ ...a, motivo: undefined })))}
                disabled={comParcelas}
              />
            ))}
            {erros.motivo && <p className="text-meta text-erro">{erros.motivo}</p>}
          </fieldset>
          {motivo === 'outro' && (
            <Campo rotulo="Descrição do motivo" value={descricao} onChange={(e) => (setDescricao(e.target.value), setErros((a) => ({ ...a, descricao: undefined })))} erro={erros.descricao} />
          )}
          <p className="text-meta text-apagado">Fica registrado só quem excluiu, quando e o motivo. As vendas já emitidas continuam no sistema.</p>
        </Formulario>
      </Janela>

      <Janela
        aberta={!!pergunta}
        titulo="Confirmar exclusão"
        aoFechar={() => responder(false)}
        largura={440}
        focoInicial={manter}
        rodape={
          <>
            <Botao ref={manter} variante="escuro" tecla="N" onClick={() => responder(false)}>
              Não, manter cadastro
            </Botao>
            <Botao variante="perigo" tecla="S" onClick={() => responder(true)}>
              Sim, excluir
            </Botao>
          </>
        }
      >
        <TeclasConfirma aoSim={() => responder(true)} aoNao={() => responder(false)} />
        <div className="flex gap-4">
          <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-pergunta text-lg font-medium text-white">
            ?
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-3 pt-1">
            <p className="text-destaque font-medium">Deseja mesmo excluir o cadastro de {nome}?</p>
            <p className="rounded-controle bg-campo p-4 text-celula text-secundario">Os registros e históricos do cadastro não poderão ser recuperados.</p>
          </div>
        </div>
      </Janela>
    </>
  )
}
