// H07 · Transferir (cartão ES-04). /host/estoque/transferir?origem=fundo|frente
// Parte do estoque aberto; o destino é o outro local (D1). Monta a lista e só no fim clica em Transferir: o
// estoque muda na hora nos dois locais, sem aprovação. Esc ou sair com produtos na lista pergunta antes.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useBlocker, useNavigate, useSearchParams } from 'react-router-dom'
import { listarTelas } from '@/app/roteador'
import { ErroRpc } from '@/lib/rpc'
import { useSessao } from '@/lib/sessao'
import { Aviso, Botao, Campo, cx, Icone, numero, SimNao, useTamanho, useTeclas } from '@/ui'
import { CANCELADO, useAutorizacao } from '../_comum/autorizacao'
import { doLocal, lerLocal, NOME_LOCAL, noLocal, outroLocal, paraLocal, type LocalEstoque } from '../_comum/locais'
import { listarParaTransferir, sugestao, transferir, type ProdutoTransf } from './dados'
import { RPC_ACEITA_UUID_LOCAL } from './stub-rpc'

interface ItemLista {
  produto: ProdutoTransf
  quantidade: string
}

function urlTela(codigo: string, busca = ''): string | null {
  const t = listarTelas().find((x) => x.codigo === codigo && x.app === 'host' && !x.caminho.includes(':'))
  return t ? `/host/${t.caminho}${busca}` : null
}

/** uuid novo por lista (a lista é o que define a transferência). */
function novoUuid(): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

const qtdValida = (s: string) => (/^\d+$/.test(s.trim()) && Number(s) > 0 ? Number(s) : null)

export default function Tela() {
  const navegar = useNavigate()
  const [busca, setBusca] = useSearchParams()
  const origem: LocalEstoque = lerLocal(busca.get('origem'), 'fundo')
  const destino = outroLocal(origem)
  const { sessao } = useSessao()
  const lojaId = sessao?.loja.id ?? ''
  const tamanho = useTamanho()
  const { executar, janela: janelaSenha } = useAutorizacao(lojaId)

  const [texto, setTexto] = useState('')
  const [termo, setTermo] = useState('')
  const [soPrecisa, setSoPrecisa] = useState(false)
  const [produtos, setProdutos] = useState<ProdutoTransf[] | null>(null)
  const [lista, setLista] = useState<ItemLista[]>([])
  const [observacao, setObservacao] = useState('')
  const [erroCarga, setErroCarga] = useState<string | null>(null)
  const [falha, setFalha] = useState<string | null>(null)
  const [feito, setFeito] = useState<string | null>(null)
  /** Observação do envio anterior da mesma lista, quando a de agora é outra (o banco mantém a do primeiro envio). */
  const [obsAnterior, setObsAnterior] = useState<string | null>(null)
  const [confirmar, setConfirmar] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const liberar = useRef(false)
  // Um uuid por lista: se a resposta se perde e o usuário toca de novo, a mesma lista vai com o mesmo uuid e o
  // banco não move o estoque duas vezes. Lista diferente (mudou produto, quantidade ou rota) = uuid novo; a observação não conta.
  const tentativa = useRef<{ assinatura: string; uuid: string; observacao: string } | null>(null)
  const pedido = useRef(0)

  useEffect(() => {
    const t = setTimeout(() => setTermo(texto), 250)
    return () => clearTimeout(t)
  }, [texto])

  async function carregar() {
    if (!lojaId) return
    const n = ++pedido.current
    try {
      const r = await listarParaTransferir(lojaId, origem, destino, termo)
      if (n === pedido.current) {
        setProdutos(r)
        setErroCarga(null)
      }
    } catch (e) {
      if (n === pedido.current) setErroCarga(e instanceof ErroRpc ? e.message : 'Não foi possível carregar os produtos')
    }
  }
  useEffect(() => {
    void carregar()
  }, [lojaId, origem, termo]) // eslint-disable-line react-hooks/exhaustive-deps

  const naLista = useMemo(() => new Set(lista.map((i) => i.produto.id)), [lista])
  const visiveis = useMemo(
    () => (produtos ?? []).filter((p) => p.origem > 0 && (!soPrecisa || p.destinoPrecisa)),
    [produtos, soPrecisa],
  )
  const contaPrecisa = useMemo(() => (produtos ?? []).filter((p) => p.origem > 0 && p.destinoPrecisa).length, [produtos])

  const errosItens = lista.map((i) => {
    const q = qtdValida(i.quantidade)
    if (q == null) return 'Quantidade inteira maior que zero'
    if (q > i.produto.origem) return `Há ${i.produto.origem} ${noLocal(origem)}${i.produto.reservado > 0 ? ` (${i.produto.reservado} em venda aberta)` : ''}`
    return null
  })
  const unidades = lista.reduce((s, i) => s + (qtdValida(i.quantidade) ?? 0), 0)
  const podeTransferir = lista.length > 0 && errosItens.every((e) => !e) && !enviando

  const bloqueio = useBlocker(({ currentLocation, nextLocation }) => lista.length > 0 && !liberar.current && currentLocation.pathname !== nextLocation.pathname)

  function acrescentar(p: ProdutoTransf) {
    setFeito(null)
    setObsAnterior(null)
    setFalha(null)
    if (naLista.has(p.id)) return
    setLista((l) => [...l, { produto: p, quantidade: String(sugestao(p)) }])
  }

  function trocarDirecao() {
    setLista([])
    setFeito(null)
    setObsAnterior(null)
    const q = new URLSearchParams(busca)
    q.set('origem', destino)
    setBusca(q, { replace: true })
  }

  function voltar() {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) navegar(-1)
    else navegar(urlTela('H06', origem === 'fundo' ? '?local=fundo' : '') ?? '/host')
  }

  async function efetivar() {
    setConfirmar(false)
    setEnviando(true)
    setFalha(null)
    const itens = lista.map((i) => ({ produto_id: i.produto.id, quantidade: qtdValida(i.quantidade)! }))
    const assinatura = JSON.stringify([origem, destino, itens]) // a observação não identifica a lista
    const obs = observacao.trim()
    const reaproveitado = tentativa.current?.assinatura === assinatura
    if (!reaproveitado) tentativa.current = { assinatura, uuid: novoUuid(), observacao: obs }
    const uuidLocal = tentativa.current!.uuid
    const primeiraObs = tentativa.current!.observacao
    const motivo = `Transferir ${numero(unidades)} un. ${doLocal(origem)} ${paraLocal(destino)}`
    try {
      await executar('estoque.transferir', motivo, (token) => transferir(lojaId, origem, destino, itens, observacao, token, uuidLocal))
      setFeito(`Transferido: ${lista.length} ${lista.length === 1 ? 'produto' : 'produtos'}, ${numero(unidades)} un. ${doLocal(origem)} ${paraLocal(destino)}`)
      tentativa.current = null
      // O banco devolve a transferência que já tem para o uuid, sem trocar a observação. Se o envio anterior chegou,
      // vale a observação dele: avisa quando a de agora era outra (só faz sentido com o uuid ligado).
      setObsAnterior(RPC_ACEITA_UUID_LOCAL && reaproveitado && primeiraObs !== obs ? primeiraObs : null)
      setLista([])
      setObservacao('')
      void carregar()
    } catch (e) {
      if (e instanceof ErroRpc && e.codigo === CANCELADO) setFalha(e.message)
      else setFalha(e instanceof ErroRpc ? e.message : 'Não foi possível transferir. Tente de novo')
    } finally {
      setEnviando(false)
    }
  }

  useTeclas({ Esc: () => voltar() }, { ativo: !confirmar && !bloqueio.location })

  const titulo = `${NOME_LOCAL[origem]} → ${NOME_LOCAL[destino]}`

  const blocoProdutos = (
    <section aria-label="Produtos do estoque de origem" className="flex min-w-0 flex-col gap-3 rounded-cartao border border-linha bg-cartao p-4 tablet:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-destaque text-tinta">Produtos {noLocal(origem)}</h2>
        <button
          type="button"
          role="switch"
          aria-checked={soPrecisa}
          onClick={() => setSoPrecisa((v) => !v)}
          className={cx(
            'inline-flex h-10 items-center gap-2 rounded-full border px-3 text-celula transition-colors duration-150 ease-padrao computador:h-8',
            soPrecisa ? 'border-tinta bg-tinta text-sobre-escuro' : 'border-linha bg-cartao text-secundario hover:text-tinta',
          )}
        >
          O destino precisa
          <span className={cx('rounded-full px-1.5 font-mono text-meta', soPrecisa ? 'bg-white/15' : 'bg-campo')}>{contaPrecisa}</span>
        </button>
      </div>
      <Campo
        type="search"
        icone="busca"
        aria-label="Buscar produto para transferir"
        placeholder="Código, EAN, referência ou nome"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        autoComplete="off"
        autoFocus={tamanho !== 'celular'}
      />
      {erroCarga && <Aviso tom="erro" titulo={erroCarga} />}
      {produtos === null && !erroCarga ? (
        <p aria-busy="true" className="py-6 text-center text-celula text-apagado">
          Carregando os produtos
        </p>
      ) : visiveis.length === 0 ? (
        <p className="py-6 text-center text-celula text-apagado">
          {soPrecisa ? `Nenhum produto abaixo do mínimo ${noLocal(destino)} com saldo ${noLocal(origem)}` : 'Nenhum produto com saldo na origem'}
        </p>
      ) : (
        <ul className="-mx-1 flex max-h-[520px] flex-col overflow-y-auto" aria-label="Produtos para acrescentar">
          {visiveis.map((p) => {
            const ja = naLista.has(p.id)
            return (
              <li key={p.id} className="flex min-h-14 items-center justify-between gap-3 rounded-linha border-t border-linha px-2 py-2 first:border-t-0">
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-corpo text-tinta">{p.descricao}</span>
                  <span className="truncate font-mono text-meta text-apagado">
                    {p.codigo_formatado} · {origem} {p.origem}
                    {p.reservado > 0 ? ` (+${p.reservado} reservado${p.reservado > 1 ? 's' : ''})` : ''} · {destino} {p.destino}/{p.minimoDestino}
                    {p.destinoPrecisa ? ' · precisa' : ''}
                  </span>
                </div>
                <Botao tamanho="compacto" icone={ja ? 'ok' : 'mais'} disabled={ja} onClick={() => acrescentar(p)} aria-label={`${ja ? 'Já na lista' : 'Acrescentar'} ${p.descricao}`}>
                  <span className="hidden tablet:inline">{ja ? 'Na lista' : 'Acrescentar'}</span>
                </Botao>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )

  const blocoLista = (
    <section aria-label="Lista para transferir" className="flex min-w-0 flex-col gap-3 rounded-cartao border border-linha bg-cartao p-4 tablet:p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-destaque text-tinta">Lista para transferir</h2>
        <span className="text-meta text-apagado" data-testid="h07-total">
          {lista.length} {lista.length === 1 ? 'produto' : 'produtos'} · {numero(unidades)} un.
        </span>
      </div>
      {lista.length === 0 ? (
        <p className="py-6 text-center text-celula text-apagado">Acrescente os produtos e as quantidades</p>
      ) : (
        <ul className="flex flex-col">
          {lista.map((i, k) => (
            <li key={i.produto.id} className="flex items-start gap-3 border-t border-linha py-2.5 first:border-t-0 first:pt-0">
              <div className="flex min-w-0 flex-1 flex-col pt-2">
                <span className="truncate text-corpo text-tinta">{i.produto.descricao}</span>
                <span className="font-mono text-meta text-apagado">
                  {NOME_LOCAL[destino]}: {i.produto.destino} → {i.produto.destino + (qtdValida(i.quantidade) ?? 0)}
                </span>
              </div>
              <Campo
                aria-label={`Quantidade de ${i.produto.descricao}`}
                className="w-24 shrink-0"
                mono
                inputMode="numeric"
                value={i.quantidade}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^\d.,-]/g, '')
                  setLista((l) => l.map((x, j) => (j === k ? { ...x, quantidade: v } : x)))
                }}
                erro={errosItens[k] ?? undefined}
                autoComplete="off"
              />
              <Botao variante="fantasma" tamanho="compacto" icone="lixo" aria-label={`Tirar ${i.produto.descricao}`} onClick={() => setLista((l) => l.filter((_, j) => j !== k))} className="mt-0.5" />
            </li>
          ))}
        </ul>
      )}
      <Campo rotulo="Observação" value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={200} placeholder="Opcional" autoComplete="off" />
      <div className="hidden tablet:block">
        <Botao variante="principal" icone="transferir" larguraTotal disabled={!podeTransferir} onClick={() => setConfirmar(true)}>
          {enviando ? 'Transferindo' : 'Transferir'}
        </Botao>
      </div>
    </section>
  )

  return (
    <div className="pb-[88px] tablet:pb-0" data-testid="h07">
      <button type="button" onClick={voltar} className="inline-flex min-h-10 items-center gap-1 text-celula text-secundario hover:text-tinta computador:min-h-6">
        <Icone nome="seta-esquerda" className="size-3.5" />
        Estoque · {NOME_LOCAL[origem]}
      </button>
      <div className="flex flex-col gap-3 tablet:flex-row tablet:items-start tablet:justify-between">
        <div className="min-w-0">
          <h1 className="text-pagina-celular text-tinta tablet:text-pagina">Transferir</h1>
          <p className="mt-1 text-celula text-secundario" data-testid="h07-rota">
            {titulo} · muda na hora nos dois locais, sem aprovação
          </p>
        </div>
        <Botao icone="transferir" onClick={trocarDirecao} disabled={lista.length > 0} title={lista.length > 0 ? 'Esvazie a lista para inverter' : undefined}>
          Inverter: {NOME_LOCAL[destino]} → {NOME_LOCAL[origem]}
        </Botao>
      </div>

      <div className="mt-4 flex flex-col gap-3">
        {feito && <Aviso tom="positivo" titulo={feito} acao={<Botao tamanho="compacto" onClick={voltar}>Concluir</Botao>} />}
        {obsAnterior !== null && (
          <Aviso tom="aviso" titulo="A observação pode ser a do envio anterior">
            Esta lista já tinha sido enviada antes com {obsAnterior ? `a observação "${obsAnterior}"` : 'a observação em branco'}. Se aquele envio chegou ao banco, vale a observação dele e não a nova. Confira em Transferências.
          </Aviso>
        )}
        {falha && <Aviso tom="erro" titulo={falha} />}
      </div>

      <div className="mt-3 grid grid-cols-1 items-start gap-4 tablet:grid-cols-[minmax(0,1fr)_minmax(0,400px)] computador:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
        {blocoProdutos}
        {blocoLista}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 flex gap-3 border-t border-linha bg-cartao px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] tablet:hidden">
        <Botao className="flex-1" onClick={voltar}>
          Voltar
        </Botao>
        <Botao className="flex-1" variante="principal" disabled={!podeTransferir} onClick={() => setConfirmar(true)}>
          Transferir {lista.length > 0 ? `(${numero(unidades)})` : ''}
        </Botao>
      </div>

      <SimNao
        aberta={confirmar}
        titulo="Confirmar transferência"
        pergunta={`Transferir ${doLocal(origem)} ${paraLocal(destino)}?`}
        detalhe={
          <div className="flex flex-col gap-1" data-testid="h07-confirmacao">
            {lista.map((i) => (
              <span key={i.produto.id}>
                {qtdValida(i.quantidade)} × {i.produto.descricao}
              </span>
            ))}
            <span className="mt-1 text-tinta">
              {lista.length} {lista.length === 1 ? 'produto' : 'produtos'} · {numero(unidades)} un.
            </span>
          </div>
        }
        rotuloSim="Transferir"
        rotuloNao="Voltar"
        aoSim={() => void efetivar()}
        aoNao={() => setConfirmar(false)}
      />

      <SimNao
        aberta={bloqueio.state === 'blocked'}
        titulo="Lista não transferida"
        pergunta="Descartar a lista?"
        detalhe={`${lista.length} ${lista.length === 1 ? 'produto' : 'produtos'} na lista ainda não foram transferidos.`}
        rotuloSim="Descartar"
        rotuloNao="Continuar"
        perigo
        aoSim={() => bloqueio.proceed?.()}
        aoNao={() => bloqueio.reset?.()}
      />
      {janelaSenha}
    </div>
  )
}
