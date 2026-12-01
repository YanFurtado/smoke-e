// H09 · Entrada e saída manual (cartão ES-03). /host/estoque/movimento?tipo=entrada|saida&local=frente|fundo&produto=<id>
// O movimento é sempre no estoque aberto (o local vem de quem abriu: H06 ou H08). Antes de lançar, confirma com o
// nome do estoque; Voltar mantém o formulário. Sem a permissão, o banco pede a senha do supervisor (D09).
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { listarTelas } from '@/app/roteador'
import { ErroRpc } from '@/lib/rpc'
import { useSessao } from '@/lib/sessao'
import { Aviso, Botao, Campo, CampoSelecao, cx, Icone, numero, reais, SenhaSupervisor, SimNao, useTeclas } from '@/ui'
import { doLocal, noLocal } from '../_comum/locais'
import { buscar, carregar, lancar, listarAutorizadores, pedirToken, type ProdutoMov, type QuemAutoriza } from './dados'
import {
  depois,
  ERRO_PARA_CAMPO,
  lerDinheiro,
  lerQuantidade,
  MOTIVOS,
  NOME_LOCAL,
  nomeMotivo,
  PERMISSAO,
  validar,
  type ErrosMovimento,
  type FormMovimento,
  type LocalEstoque,
  type TipoMovimento,
} from './regras'

const VAZIO: FormMovimento = { quantidade: '', motivo: '', observacao: '', custo: '' }

function urlEstoque(local: LocalEstoque): string {
  const h06 = listarTelas().find((t) => t.codigo === 'H06' && t.app === 'host')
  const base = h06 ? `/host/${h06.caminho}` : '/host'
  return local === 'fundo' ? `${base}?local=fundo` : base
}

interface PedidoSenha {
  autorizadores: QuemAutoriza[]
  resolver: (token: string) => void
  rejeitar: () => void
}

export default function Tela() {
  const navegar = useNavigate()
  const [busca, setBusca] = useSearchParams()
  const tipo: TipoMovimento = busca.get('tipo') === 'saida' ? 'saida' : 'entrada'
  const local: LocalEstoque = busca.get('local') === 'fundo' ? 'fundo' : 'frente'
  const produtoId = busca.get('produto')
  const { sessao } = useSessao()
  const lojaId = sessao?.loja.id ?? ''

  const [produto, setProduto] = useState<ProdutoMov | null>(null)
  const [carregando, setCarregando] = useState(!!produtoId)
  const [texto, setTexto] = useState('')
  const [resultados, setResultados] = useState<ProdutoMov[]>([])
  const [ativo, setAtivo] = useState(0)
  const [form, setForm] = useState<FormMovimento>(VAZIO)
  const [erros, setErros] = useState<ErrosMovimento>({})
  const [falha, setFalha] = useState<string | null>(null)
  const [feito, setFeito] = useState<string | null>(null)
  const [confirmar, setConfirmar] = useState(false)
  const [lancando, setLancando] = useState(false)
  const [senha, setSenha] = useState<PedidoSenha | null>(null)
  const [erroSenha, setErroSenha] = useState<string | undefined>()
  const [conferindo, setConferindo] = useState(false)
  const campoBusca = useRef<HTMLInputElement>(null)
  const campoQtd = useRef<HTMLInputElement>(null)

  // Produto que veio na URL (H08 ou linha selecionada no H06).
  useEffect(() => {
    if (!produtoId || !lojaId) return
    let vivo = true
    setCarregando(true)
    carregar(lojaId, produtoId)
      .then((p) => vivo && setProduto(p))
      .catch((e) => vivo && setFalha(e instanceof ErroRpc ? e.message : 'Não foi possível abrir o produto'))
      .finally(() => vivo && setCarregando(false))
    return () => {
      vivo = false
    }
  }, [produtoId, lojaId])

  // Busca do produto por código, EAN ou nome.
  useEffect(() => {
    if (produto || !texto.trim()) return setResultados([])
    let vivo = true
    const t = setTimeout(() => {
      buscar(lojaId, texto)
        .then((r) => {
          if (!vivo) return
          setResultados(r)
          setAtivo(0)
        })
        .catch(() => vivo && setResultados([]))
    }, 250)
    return () => {
      vivo = false
      clearTimeout(t)
    }
  }, [texto, produto, lojaId])

  const saldo = produto ? (local === 'frente' ? produto.frente : produto.fundo) : 0
  const qtd = lerQuantidade(form.quantidade)
  const saldoDepois = produto ? depois(tipo, saldo, qtd) : null
  const nomeLocal = NOME_LOCAL[local]
  const rotuloTipo = tipo === 'entrada' ? 'Entrada' : 'Saída'

  function escolher(p: ProdutoMov) {
    setResultados([])
    setTexto('')
    setErros((e) => ({ ...e, produto: undefined }))
    setFeito(null)
    // a busca não traz o custo: completa pelo cadastro (custo atual para a dica da entrada)
    setProduto(p)
    carregar(lojaId, p.id)
      .then(setProduto)
      .catch(() => {})
    const q = new URLSearchParams(busca)
    q.set('produto', p.id)
    setBusca(q, { replace: true })
    requestAnimationFrame(() => campoQtd.current?.focus())
  }

  function trocarProduto() {
    setProduto(null)
    const q = new URLSearchParams(busca)
    q.delete('produto')
    setBusca(q, { replace: true })
    requestAnimationFrame(() => campoBusca.current?.focus())
  }

  function trocarTipo(t: TipoMovimento) {
    if (t === tipo) return
    const q = new URLSearchParams(busca)
    q.set('tipo', t)
    setBusca(q, { replace: true })
    setForm((f) => ({ ...f, motivo: '', custo: '' }))
    setErros({})
    setFeito(null)
  }

  const mudar = (k: keyof FormMovimento, v: string) => {
    setForm((f) => ({ ...f, [k]: v }))
    setErros((e) => ({ ...e, [k]: undefined }))
    setFeito(null)
    setFalha(null)
  }

  function voltar() {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) navegar(-1)
    else navegar(urlEstoque(local))
  }

  function aoLancar(e?: FormEvent) {
    e?.preventDefault()
    const v = validar(tipo, form, !!produto, saldo, local)
    setErros(v)
    setFalha(null)
    if (Object.keys(v).length) {
      const primeiro = Object.keys(v)[0]
      document.getElementById(`h09-${primeiro}`)?.focus()
      return
    }
    setConfirmar(true)
  }

  async function pedirSenha(): Promise<string> {
    const lista = await listarAutorizadores(PERMISSAO[tipo], lojaId).catch(() => [] as QuemAutoriza[])
    return await new Promise<string>((resolver, rejeitar) => {
      setErroSenha(undefined)
      setSenha({ autorizadores: lista, resolver, rejeitar: () => rejeitar(new ErroRpc('cancelado', 'Lançamento cancelado: a senha não foi informada')) })
    })
  }

  async function confirmarSenha(autorizadorId: string, s: string) {
    if (!senha) return
    setConferindo(true)
    try {
      const token = await pedirToken(PERMISSAO[tipo], autorizadorId, s, motivoSenha())
      const p = senha
      setSenha(null)
      p.resolver(token)
    } catch (e) {
      setErroSenha(e instanceof Error ? e.message : 'Senha incorreta')
    } finally {
      setConferindo(false)
    }
  }

  const motivoSenha = () => `${rotuloTipo} de ${qtd ?? 0} ${produto?.unidade ?? 'UN'} ${noLocal(local)}`

  async function efetivar() {
    if (!produto || qtd == null) return
    setConfirmar(false)
    setLancando(true)
    const dados = {
      lojaId,
      produtoId: produto.id,
      local,
      quantidade: qtd,
      motivo: form.motivo,
      observacao: form.observacao,
      custo: tipo === 'entrada' && form.custo.trim() ? lerDinheiro(form.custo) : null,
    }
    const antes = saldo
    try {
      try {
        await lancar(tipo, dados, null)
      } catch (e) {
        if (!(e instanceof ErroRpc) || (e.codigo !== 'senha_supervisor' && e.codigo !== 'senha_administrador')) throw e
        const token = await pedirSenha()
        await lancar(tipo, dados, token)
      }
      setFeito(`${rotuloTipo} lançada ${noLocal(local)}: ${numero(antes)} → ${numero(depois(tipo, antes, qtd) ?? antes)}`)
      setForm(VAZIO)
      setErros({})
      setProduto(await carregar(lojaId, produto.id).catch(() => ({ ...produto, [local]: depois(tipo, antes, qtd) ?? antes })))
    } catch (e) {
      if (e instanceof ErroRpc) {
        if (e.codigo === 'cancelado') return setFalha(e.message)
        const campo = ERRO_PARA_CAMPO[e.codigo]
        if (campo) setErros((x) => ({ ...x, [campo]: e.message }))
        setFalha(campo ? 'Confira os campos em vermelho' : e.message)
      } else setFalha('Não foi possível lançar. Tente de novo')
    } finally {
      setLancando(false)
    }
  }

  useTeclas({ Esc: () => voltar() })

  const teclaBusca = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setAtivo((i) => Math.min(resultados.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setAtivo((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (resultados[ativo]) escolher(resultados[ativo])
    }
  }

  const custoAtual = produto?.custo ?? null
  const custoNovo = lerDinheiro(form.custo)

  return (
    <div className="pb-[88px] tablet:pb-0" data-testid="h09">
      <button type="button" onClick={voltar} className="inline-flex min-h-10 items-center gap-1 text-celula text-secundario hover:text-tinta computador:min-h-6">
        <Icone nome="seta-esquerda" className="size-3.5" />
        Estoque · {nomeLocal}
      </button>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-pagina-celular text-tinta tablet:text-pagina">
            {rotuloTipo} {tipo === 'entrada' ? noLocal(local) : doLocal(local)}
          </h1>
          <p className="mt-1 text-celula text-secundario">O movimento vale só para o estoque aberto. Para outro local, volte e troque a aba</p>
        </div>
      </div>

      <form onSubmit={aoLancar} className="mt-5 flex max-w-[640px] flex-col gap-4" noValidate>
        <div role="radiogroup" aria-label="Tipo de movimento" className="inline-flex self-start rounded-controle bg-campo p-0.5">
          {(['entrada', 'saida'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={tipo === t}
              onClick={() => trocarTipo(t)}
              className={cx(
                'inline-flex h-10 items-center gap-1.5 rounded-linha px-4 text-corpo transition-colors duration-150 ease-padrao computador:h-8',
                tipo === t ? 'bg-cartao text-tinta shadow-[0_0_0_1px_var(--color-linha)]' : 'text-secundario hover:text-tinta',
              )}
            >
              <Icone nome={t === 'entrada' ? 'mais' : 'menos'} className="size-3.5" />
              {t === 'entrada' ? 'Entrada' : 'Saída'}
            </button>
          ))}
        </div>

        {feito && <Aviso tom="positivo" titulo={feito} acao={<Botao tamanho="compacto" onClick={voltar}>Concluir</Botao>} />}
        {falha && <Aviso tom="erro" titulo={falha} />}

        <section aria-label="Produto" className="rounded-cartao border border-linha bg-cartao p-4 tablet:p-5">
          {produto ? (
            <div className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-meta text-secundario">Produto</p>
                  <p className="truncate text-destaque text-tinta" data-testid="h09-produto">
                    {produto.descricao}
                  </p>
                  <p className="truncate font-mono text-meta text-apagado">
                    {produto.codigo_formatado}
                    {produto.codigo_barras ? ` · ${produto.codigo_barras}` : ''}
                  </p>
                </div>
                <Botao tamanho="compacto" variante="fantasma" onClick={trocarProduto}>
                  Trocar
                </Botao>
              </div>
              <div className="flex items-center gap-4 rounded-controle bg-campo px-4 py-3" aria-live="polite" data-testid="h09-antes-depois">
                <div className="flex flex-col">
                  <span className="text-meta text-secundario">{nomeLocal} agora</span>
                  <span className="numeros font-mono text-quadro-celular text-tinta">{numero(saldo)}</span>
                </div>
                <span aria-hidden className="text-janela text-apagado">
                  →
                </span>
                <div className="flex flex-col">
                  <span className="text-meta text-secundario">Depois</span>
                  <span className={cx('numeros font-mono text-quadro-celular', saldoDepois != null && saldoDepois < 0 ? 'text-erro' : 'text-tinta')}>
                    {saldoDepois == null ? '—' : numero(saldoDepois)}
                  </span>
                </div>
                <span className="ml-auto self-end text-meta text-apagado">{produto.unidade}</span>
              </div>
            </div>
          ) : carregando ? (
            <p aria-busy="true" className="text-celula text-apagado">
              Carregando o produto
            </p>
          ) : (
            <div className="relative">
              <Campo
                ref={campoBusca}
                id="h09-produto"
                rotulo="Produto"
                icone="busca"
                type="search"
                placeholder="Código, EAN ou nome"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={teclaBusca}
                erro={erros.produto}
                autoFocus
                autoComplete="off"
                role="combobox"
                aria-expanded={resultados.length > 0}
                aria-controls="h09-resultados"
              />
              {resultados.length > 0 && (
                <ul id="h09-resultados" role="listbox" aria-label="Produtos encontrados" className="mt-2 flex flex-col rounded-cartao border border-linha bg-cartao p-1">
                  {resultados.map((r, i) => (
                    <li
                      key={r.id}
                      role="option"
                      aria-selected={i === ativo}
                      onMouseEnter={() => setAtivo(i)}
                      onClick={() => escolher(r)}
                      className={cx('flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-linha px-3 py-2', i === ativo && 'selecionado')}
                    >
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-corpo text-tinta">{r.descricao}</span>
                        <span className="truncate font-mono text-meta text-apagado">
                          {r.codigo_formatado}
                          {r.codigo_barras ? ` · ${r.codigo_barras}` : ''}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-celula text-secundario">
                        {local === 'frente' ? 'frente' : 'fundo'} {numero(local === 'frente' ? r.frente : r.fundo)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        <section aria-label="Movimento" className="grid grid-cols-1 gap-x-4 gap-y-3 rounded-cartao border border-linha bg-cartao p-4 tablet:grid-cols-2 tablet:p-5">
          <Campo
            ref={campoQtd}
            id="h09-quantidade"
            rotulo="Quantidade"
            mono
            inputMode="numeric"
            sufixo={produto?.unidade ?? 'UN'}
            value={form.quantidade}
            onChange={(e) => mudar('quantidade', e.target.value.replace(/[^\d.,-]/g, ''))}
            erro={erros.quantidade}
            autoComplete="off"
          />
          <CampoSelecao id="h09-motivo" rotulo="Motivo" value={form.motivo} onChange={(e) => mudar('motivo', e.target.value)} erro={erros.motivo}>
            <option value="">Escolher</option>
            {MOTIVOS[tipo].map(([c, n]) => (
              <option key={c} value={c}>
                {n}
              </option>
            ))}
          </CampoSelecao>
          {tipo === 'entrada' && (
            <Campo
              id="h09-custo"
              rotulo="Custo unitário (opcional)"
              mono
              inputMode="decimal"
              sufixo="R$"
              value={form.custo}
              onChange={(e) => mudar('custo', e.target.value.replace(/[^\d.,]/g, ''))}
              erro={erros.custo}
              ajuda={
                custoAtual != null
                  ? custoNovo != null && custoNovo > 0 && Math.abs(custoNovo - custoAtual) > 0.0001
                    ? `Diferente do atual (${reais(custoAtual)}): entra no histórico de custo`
                    : `Custo atual ${reais(custoAtual)}`
                  : undefined
              }
              autoComplete="off"
              className="tablet:col-span-2"
            />
          )}
          <Campo
            id="h09-observacao"
            rotulo={form.motivo === 'outro' ? 'Observação (obrigatória para Outro)' : 'Observação'}
            value={form.observacao}
            onChange={(e) => mudar('observacao', e.target.value)}
            erro={erros.observacao}
            maxLength={200}
            autoComplete="off"
            className="tablet:col-span-2"
          />
        </section>

        <div className="hidden justify-end gap-3 tablet:flex">
          <Botao tecla="Esc" onClick={voltar}>
            Voltar
          </Botao>
          <Botao type="submit" variante="principal" disabled={lancando}>
            {lancando ? 'Lançando' : `Lançar ${tipo === 'entrada' ? 'entrada' : 'saída'}`}
          </Botao>
        </div>

        <div className="fixed inset-x-0 bottom-0 z-30 flex gap-3 border-t border-linha bg-cartao px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] tablet:hidden">
          <Botao className="flex-1" onClick={voltar}>
            Voltar
          </Botao>
          <Botao type="submit" className="flex-1" variante="principal" disabled={lancando}>
            {lancando ? 'Lançando' : `Lançar ${tipo === 'entrada' ? 'entrada' : 'saída'}`}
          </Botao>
        </div>
      </form>

      <SimNao
        aberta={confirmar}
        titulo={`Confirmar ${tipo === 'entrada' ? 'entrada' : 'saída'}`}
        pergunta={`Lançar ${tipo === 'entrada' ? `entrada ${noLocal(local)}` : `saída ${doLocal(local)}`}?`}
        detalhe={
          produto && (
            <div className="flex flex-col gap-1" data-testid="h09-confirmacao">
              <span className="text-corpo text-tinta">{produto.descricao}</span>
              <span>
                {tipo === 'entrada' ? '+' : '−'}
                {qtd} {produto.unidade} · {nomeMotivo(tipo, form.motivo)}
                {form.observacao.trim() ? ` · ${form.observacao.trim()}` : ''}
              </span>
              <span className="font-mono">
                {nomeLocal}: {numero(saldo)} → {saldoDepois == null ? '—' : numero(saldoDepois)}
              </span>
            </div>
          )
        }
        rotuloSim="Lançar"
        rotuloNao="Voltar"
        perigo={tipo === 'saida'}
        aoSim={() => void efetivar()}
        aoNao={() => setConfirmar(false)}
      />

      <SenhaSupervisor
        aberta={!!senha}
        motivo={motivoSenha()}
        detalhe="Você não tem esta permissão. Quem tem autoriza com a senha dele"
        autorizadores={senha?.autorizadores.map((a) => ({ usuario: a.id, nome: a.nome, perfil: a.perfil }))}
        aoConfirmar={(u, s) => void confirmarSenha(u, s)}
        aoCancelar={() => {
          const p = senha
          setSenha(null)
          p?.rejeitar()
        }}
        erro={erroSenha}
        aguardando={conferindo}
      />
    </div>
  )
}
