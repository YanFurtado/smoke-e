// Janelas da H14: Limite e bloqueio (senha do administrador), Cobrar no WhatsApp (mensagem editável) e
// Produtos da compra.
import { useId, useState } from 'react'
import type { ExtratoCliente } from '@/lib/rpc'
import { Aviso, Botao, Campo, Chave, Icone, Janela, Tecla, reais, useTamanho } from '@/ui'
import { data, lerValor, numeroVenda, tipoVenda, type Compra } from './regras'

// ── Limite e bloqueio ───────────────────────────────────────────────────────

export interface JanelaLimiteProps {
  aberta: boolean
  nome: string
  limite: number
  bloqueado: boolean
  emAberto: number
  aoFechar: () => void
  /** Grava (com a senha do administrador, se o banco pedir). Devolve o aviso do banco ou lança o erro. */
  aoSalvar: (limite: number, bloqueado: boolean) => Promise<void>
}

export function JanelaLimite(props: JanelaLimiteProps) {
  if (!props.aberta) return null
  return <JanelaLimiteAberta {...props} />
}

function JanelaLimiteAberta({ nome, limite, bloqueado, emAberto, aoFechar, aoSalvar }: JanelaLimiteProps) {
  const [texto, setTexto] = useState(reais(limite, { simbolo: false }))
  const [bloq, setBloq] = useState(bloqueado)
  const [erro, setErro] = useState<string | undefined>()
  const [salvando, setSalvando] = useState(false)
  const valor = lerValor(texto)
  const abaixo = valor != null && valor > 0 && valor < emAberto
  const computador = useTamanho() === 'computador'

  async function salvar() {
    if (valor == null) return setErro('Digite o limite em reais, ex.: 1.000,00')
    setErro(undefined)
    setSalvando(true)
    try {
      await aoSalvar(valor, bloq)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro no servidor. Tente de novo')
    } finally {
      setSalvando(false)
    }
  }

  const idForm = useId()

  return (
    <Janela
      aberta
      titulo={`Limite e bloqueio · ${nome}`}
      aoFechar={aoFechar}
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="principal" type="submit" form={idForm} tecla={computador ? 'Enter' : undefined} disabled={salvando}>
            Salvar
          </Botao>
        </>
      }
    >
      <form
        id={idForm}
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void salvar()
        }}
      >
        <Campo
          rotulo="Limite a prazo"
          sufixo="R$"
          mono
          inputMode="decimal"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          erro={erro}
          ajuda={`Em aberto hoje: ${reais(emAberto)}. Limite zero = não compra a prazo`}
          data-autofoco
        />
        {abaixo && (
          <Aviso tom="aviso" titulo="Limite abaixo do que o cliente já deve">
            O limite é aceito; o cliente só volta a comprar a prazo quando o que deve ficar abaixo do limite.
          </Aviso>
        )}
        <Chave ligada={bloq} aoMudar={setBloq} rotulo="Bloqueado para o prazo" sub="Mesmo com limite, não compra a prazo enquanto estiver bloqueado" />
        <p className="text-meta text-apagado">Pede a senha do administrador</p>
      </form>
    </Janela>
  )
}

// ── Cobrar no WhatsApp ──────────────────────────────────────────────────────

export interface JanelaCobrarProps {
  aberta: boolean
  nome: string
  telefone: string | null
  mensagemInicial: string
  aoFechar: () => void
  aoEnviar: (mensagem: string) => void
}

export function JanelaCobrar(props: JanelaCobrarProps) {
  if (!props.aberta) return null
  return <JanelaCobrarAberta {...props} />
}

function JanelaCobrarAberta({ nome, telefone, mensagemInicial, aoFechar, aoEnviar }: JanelaCobrarProps) {
  const [texto, setTexto] = useState(mensagemInicial)
  const id = useId()
  return (
    <Janela
      aberta
      largura={560}
      titulo={`Cobrar no WhatsApp · ${nome}`}
      aoFechar={aoFechar}
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="principal" icone="whats" disabled={!telefone || !texto.trim()} onClick={() => aoEnviar(texto)}>
            Abrir o WhatsApp
          </Botao>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {!telefone && <Aviso tom="aviso" titulo="Cliente sem telefone com DDD">Cadastre o telefone em Clientes para cobrar pelo WhatsApp.</Aviso>}
        <label htmlFor={id} className="text-celula text-secundario">
          Mensagem (pode editar antes de abrir)
        </label>
        <textarea
          id={id}
          data-autofoco
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          rows={9}
          className="min-h-40 w-full resize-y rounded-controle border border-linha-forte bg-cartao px-3 py-2.5 text-corpo text-tinta outline-none focus:border-app focus:ring-1 focus:ring-app"
        />
        <p className="text-meta text-apagado">Valores de hoje, com multa e juros, calculados pelo servidor</p>
      </div>
    </Janela>
  )
}

// ── Produtos da compra ──────────────────────────────────────────────────────

export function JanelaProdutos({ compra, aoFechar }: { compra: Compra | null; aoFechar: () => void }) {
  if (!compra) return null
  return (
    <Janela
      aberta
      largura={520}
      titulo={`Produtos · ${tipoVenda(compra.tipo)} ${numeroVenda(compra.numero)}`}
      aoFechar={aoFechar}
      rodape={<Botao onClick={aoFechar}>Fechar</Botao>}
    >
      <p className="mb-3 text-celula text-secundario">
        Compra de {data(compra.data)}
        {compra.cancelada ? ' · compra cancelada' : ''}
      </p>
      <ul className="flex flex-col">
        {(compra.produtos ?? []).map((p, i) => (
          <li key={i} className="flex items-baseline gap-3 border-b border-linha py-2 last:border-b-0">
            <span className="w-10 shrink-0 font-mono text-celula text-apagado">{p.quantidade} ×</span>
            <span className="min-w-0 flex-1 text-corpo text-tinta">{p.descricao}</span>
            <span className="shrink-0 font-mono text-corpo text-tinta">{reais(p.total, { simbolo: false })}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex justify-between text-corpo">
        <span className="text-secundario">Total da compra</span>
        <span className="font-mono font-medium">{reais(compra.total)}</span>
      </p>
    </Janela>
  )
}

/** Volta para a lista: link "‹ Contas a receber Esc". */
export function LinkVoltar({ aoVoltar, mostrarTecla }: { aoVoltar: () => void; mostrarTecla: boolean }) {
  return (
    <button type="button" onClick={aoVoltar} className="inline-flex h-8 items-center gap-1.5 self-start rounded-controle text-celula text-secundario hover:text-tinta">
      <Icone nome="seta-esquerda" tamanho={14} />
      Contas a receber
      {mostrarTecla && <Tecla>Esc</Tecla>}
    </button>
  )
}

export type { ExtratoCliente }
