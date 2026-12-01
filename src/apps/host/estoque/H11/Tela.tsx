// H11 · Rastrear produto (cartão ES-05): linha do tempo de tudo o que movimentou o produto entre a Frente e o
// Fundo (vendas, cancelamentos, trocas, devoluções, transferências e desfeitas, entradas e saídas, XML, estoque
// inicial). Cada linha mostra o saldo depois, e a soma dos movimentos é conferida com o saldo dos dois locais.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ErroRpc } from '@/lib/rpc'
import { useSessao } from '@/lib/sessao'
import { urlFotoProduto } from '@/lib/supabase/fotos'
import { Aviso, Botao, cx, Filtros, Icone, numero, Situacao, useTamanho, useTeclas } from '@/ui'
import { urlDaTela, urlProduto } from '../H08/caminho'
import { LIMITE_LINHAS, useDataDoServidor } from '../_comum/dataDoServidor'
import { SeletorPeriodo } from '../_comum/SeletorPeriodo'
import { CURTO_LOCAL, dataHora, lerLocal, NOME_LOCAL, type LocalEstoque } from '../_comum/locais'
import { carregarProduto, dataDeHoje, rastrear, type ProdutoRastreio } from './dados'
import {
  agruparEventos,
  comSinal,
  detalheDoEvento,
  conferirSaldos,
  contarPorLocal,
  diaDaLoja,
  documentoDoEvento,
  iniciaisDe,
  periodoDaUrl,
  quantidadeDoEvento,
  rotuloDoTipo,
  saldosDoEvento,
  textoLocal,
  tocaLocal,
  type Evento,
  type FiltroLocal,
  type Movimento,
} from './regras'

const POR_PAGINA = 100
const tomQtd = (valor: number, neutra: boolean) => (neutra ? 'text-tinta' : valor < 0 ? 'text-erro' : 'text-positivo')
const FILTROS: FiltroLocal[] = ['todos', 'frente', 'fundo']

// Colunas no tablet e no computador (o computador acrescenta o usuário).
const GRADE =
  'tablet:grid tablet:grid-cols-[28px_104px_minmax(0,1fr)_minmax(110px,150px)_56px_minmax(150px,190px)_minmax(110px,140px)] computador:grid-cols-[28px_110px_minmax(0,1fr)_150px_56px_190px_140px_100px]'

function Ponto({ transferencia }: { transferencia: boolean }) {
  return <span aria-hidden className={cx('relative z-10 mt-[7px] block size-2.5 justify-self-center rounded-full border-2 border-tinta', transferencia ? 'bg-tinta' : 'bg-cartao')} />
}

function Saldos({ e, filtro }: { e: Evento; filtro: FiltroLocal }) {
  const s = saldosDoEvento(e, filtro)
  return (
    <span className="font-mono text-tinta">
      {s.map((x, i) => (
        <span key={x.local}>
          {i > 0 ? ' · ' : ''}
          {CURTO_LOCAL[x.local]} {numero(x.saldo)}
        </span>
      ))}
    </span>
  )
}

export default function Tela() {
  const navegar = useNavigate()
  const [busca, setBusca] = useSearchParams()
  const { sessao } = useSessao()
  const lojaId = sessao?.loja.id ?? ''
  const celular = useTamanho() === 'celular'
  const produtoId = busca.get('produto')
  const localAberto = lerLocal(busca.get('local'), 'frente')
  const filtroUrl = busca.get('filtro') as FiltroLocal | null
  const filtro: FiltroLocal = filtroUrl && FILTROS.includes(filtroUrl) ? filtroUrl : 'todos'

  const { hoje, erro: erroHoje, tentarDeNovo } = useDataDoServidor(dataDeHoje)
  const [produtoLido, setProdutoLido] = useState<ProdutoRastreio | null>(null)
  // Só vale o produto da URL: ao trocar de produto, o anterior some na mesma hora (nada de pedir os movimentos do novo
  // com as datas do antigo, nem mostrar um produto no cabeçalho com os movimentos de outro).
  const produto = produtoLido?.id === produtoId ? produtoLido : null
  const [movs, setMovs] = useState<Movimento[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [calendario, setCalendario] = useState(false)
  const [limite, setLimite] = useState(POR_PAGINA)
  const pedido = useRef(0)

  useEffect(() => {
    ++pedido.current // descarta a carga de movimentos que ainda esteja a caminho (era do produto anterior)
    setProdutoLido(null)
    setMovs(null)
    if (!lojaId || !produtoId) return
    let vivo = true
    carregarProduto(lojaId, produtoId)
      .then((p) => {
        if (!vivo || p.id !== produtoId) return
        setProdutoLido(p)
        setErro(null)
      })
      .catch((e) => vivo && setErro(e instanceof ErroRpc ? e.message : 'Não foi possível abrir o produto'))
    return () => {
      vivo = false
    }
  }, [lojaId, produtoId])

  // Sem datas na URL, o período é a vida do produto: do cadastro até hoje (assim a soma parte do zero).
  const periodo = useMemo(
    () => (hoje && produto ? periodoDaUrl(busca.get('de'), busca.get('ate'), hoje, diaDaLoja(produto.criado_em) || hoje) : null),
    [hoje, produto, busca],
  )
  const de = periodo?.de ?? null
  const ate = periodo?.ate ?? null

  useEffect(() => {
    if (!lojaId || !produtoId || !de || !ate) return
    const n = ++pedido.current
    setLimite(POR_PAGINA)
    // Movimentos e saldos do produto vêm juntos a cada carga: a conferência compara os dois, e um saldo lido
    // antes (ou de outro momento) faria uma venda recente aparecer como diferença.
    Promise.all([rastrear(lojaId, produtoId, de, ate), carregarProduto(lojaId, produtoId)])
      .then(([l, p]) => {
        if (n !== pedido.current || p.id !== produtoId) return
        setMovs(l)
        setProdutoLido(p)
        setErro(null)
      })
      .catch((e) => {
        if (n === pedido.current) setErro(e instanceof ErroRpc ? e.message : 'Não foi possível carregar os movimentos')
      })
  }, [lojaId, produtoId, de, ate])

  const eventos = useMemo(() => agruparEventos(movs ?? []), [movs])
  const contagem = useMemo(() => contarPorLocal(eventos), [eventos])
  const visiveis = useMemo(() => eventos.filter((e) => tocaLocal(e, filtro)), [eventos, filtro])
  // O servidor corta a resposta em 1.000 linhas: aí falta histórico e a conferência não pode dizer que bate.
  const incompleto = !!movs && movs.length >= LIMITE_LINHAS
  const desdeCadastro = !!produto && !!de && de <= (diaDaLoja(produto.criado_em) || '')
  const conferencia = useMemo(
    () =>
      movs && produto && ate && hoje && !incompleto
        ? conferirSaldos(movs, { frente: produto.frente, fundo: produto.fundo }, { ateHoje: ate >= hoje, desdeCadastro })
        : null,
    [movs, produto, ate, hoje, incompleto, desdeCadastro],
  )

  function mudar(muda: Record<string, string | null>) {
    const q = new URLSearchParams(busca)
    for (const [k, v] of Object.entries(muda)) {
      if (v == null) q.delete(k)
      else q.set(k, v)
    }
    setBusca(q, { replace: true })
  }

  function mudarPeriodo(nDe: string, nAte: string) {
    if (!hoje || !produto) return
    const p = periodoDaUrl(nDe, nAte, hoje, diaDaLoja(produto.criado_em) || hoje)
    mudar({ de: p.de, ate: p.ate })
  }

  const urlCadastro = produtoId ? urlProduto(produtoId, localAberto) : (urlDaTela('H06') ?? '/host')
  const urlRelatorio = produtoId && de && ate ? urlDaTela('H24', { r: 'entrada-saida-estoque', prod: produtoId, de, ate }) : null
  useTeclas({ Esc: () => (calendario ? setCalendario(false) : navegar(urlCadastro)) })

  const cabecalho = (
    <header className="flex flex-col gap-3 tablet:flex-row tablet:items-start tablet:justify-between">
      <div className="min-w-0">
        <button type="button" onClick={() => navegar(urlCadastro)} className="inline-flex min-h-10 items-center gap-1 text-celula text-secundario hover:text-tinta computador:min-h-6">
          <Icone nome="seta-esquerda" className="size-3.5" />
          {produtoId ? 'Cadastro do produto' : 'Estoque'}
        </button>
        <h1 className="text-pagina-celular text-tinta tablet:text-pagina">Rastrear produto</h1>
        <p className="mt-1 text-celula text-secundario">Tudo o que movimentou o estoque entre Frente e Fundo</p>
      </div>
      {produtoId && (
        <div className="hidden shrink-0 tablet:block">
          <Botao icone="doc" disabled={!urlRelatorio} onClick={() => urlRelatorio && navegar(urlRelatorio)} title={urlRelatorio ? undefined : 'Relatório ainda não disponível'}>
            Relatório
          </Botao>
        </div>
      )}
    </header>
  )

  if (!produtoId) {
    return (
      <div className="flex flex-col gap-4" data-testid="h11">
        {cabecalho}
        <p className="rounded-cartao border border-linha bg-cartao px-4 py-10 text-center text-corpo text-apagado">
          Abra um produto no estoque e use "Ver tudo o que movimentou o estoque"
        </p>
        <div>
          <Botao onClick={() => navegar(urlCadastro)}>Ir para o estoque</Botao>
        </div>
      </div>
    )
  }

  const foto = urlFotoProduto(produto?.foto_path)

  return (
    <div className="flex flex-col gap-4" data-testid="h11">
      {cabecalho}

      {erro && !produto && <Aviso tom="erro" titulo={erro} />}

      <section aria-label="Produto" className="flex flex-col gap-3 rounded-cartao border border-linha bg-cartao p-4 tablet:flex-row tablet:items-center tablet:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          {foto ? (
            <img src={foto} alt="" className="size-12 shrink-0 rounded-controle object-cover" />
          ) : (
            <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-controle bg-host font-mono text-celula font-medium text-sobre-escuro">
              {produto ? iniciaisDe(produto.descricao, produto.marca) : ''}
            </span>
          )}
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-destaque text-tinta" data-testid="h11-produto">
              {produto?.descricao ?? 'Carregando o produto'}
            </span>
            <span className="truncate font-mono text-meta text-apagado">
              {produto ? [produto.codigo_formatado, produto.codigo_barras, produto.categoria].filter(Boolean).join(' · ') : ''}
            </span>
          </div>
        </div>
        {produto && (
          <div className="grid grid-cols-2 gap-2 tablet:flex">
            {(['frente', 'fundo'] as const).map((l) => (
              <div key={l} className="flex min-w-0 items-baseline justify-between gap-6 rounded-controle bg-campo px-3 py-2 tablet:flex-col tablet:items-stretch tablet:gap-0">
                <span className="hidden text-meta text-apagado tablet:block">{NOME_LOCAL[l]}</span>
                <span className="flex items-baseline justify-between gap-3 tablet:gap-8">
                  <span className="font-mono text-corpo text-tinta" data-testid={`h11-saldo-${l}`}>
                    <span className="tablet:hidden">{CURTO_LOCAL[l]} </span>
                    {numero(l === 'frente' ? produto.frente : produto.fundo)}
                  </span>
                  <span className="font-mono text-meta text-apagado">mín. {numero(l === 'frente' ? produto.minimo_frente : produto.minimo_fundo)}</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="flex flex-col gap-3 tablet:flex-row tablet:items-center">
        <SeletorPeriodo de={de} ate={ate} hoje={hoje} aoMudar={mudarPeriodo} aberto={calendario} aoAlternar={setCalendario} prefixo="h11" />
        <Filtros
          rotulo="Filtrar por estoque"
          ativo={filtro}
          aoMudar={(f) => mudar({ filtro: f === 'todos' ? null : f })}
          opcoes={[
            { id: 'todos', rotulo: 'Frente e Fundo', contagem: movs ? contagem.todos : undefined },
            { id: 'frente', rotulo: NOME_LOCAL.frente, contagem: movs ? contagem.frente : undefined },
            { id: 'fundo', rotulo: NOME_LOCAL.fundo, contagem: movs ? contagem.fundo : undefined },
          ]}
          className="tablet:ml-2"
        />
      </div>

      {erroHoje && <Aviso tom="erro" titulo={erroHoje} acao={<Botao tamanho="compacto" onClick={tentarDeNovo}>Tentar de novo</Botao>} />}
      {erro && produto && <Aviso tom="erro" titulo={erro} />}
      {incompleto && movs && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-celula text-secundario" data-testid="h11-conferencia">
          <Situacao tom="aviso">Histórico incompleto</Situacao>
          <span>O servidor devolveu só {numero(movs.length)} movimentos, os mais recentes. A soma não foi conferida: reduza o período.</span>
        </p>
      )}

      {conferencia && movs && (movs.length > 0 || conferencia.some((c) => !c.ok)) && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-celula text-secundario" data-testid="h11-conferencia">
          {conferencia.every((c) => c.ok) ? (
            <Situacao tom="positivo">{ate && hoje && ate >= hoje ? 'A soma dos movimentos bate com o saldo atual' : 'A soma dos movimentos fecha no período'}</Situacao>
          ) : (
            <Situacao tom="erro">Não bate: {conferencia.find((c) => !c.ok)?.erro}</Situacao>
          )}
          {conferencia
            .filter((c) => c.movimentos > 0 && c.inicio !== null)
            .map((c) => (
              <span key={c.local} className="font-mono text-meta text-apagado">
                {CURTO_LOCAL[c.local]} {numero(c.inicio!)} → {numero(c.fim!)} ({comSinal(c.soma)})
              </span>
            ))}
        </p>
      )}

      {movs === null && !erro ? (
        <p aria-busy="true" className="rounded-cartao border border-linha bg-cartao px-4 py-10 text-center text-corpo text-apagado">
          Carregando os movimentos
        </p>
      ) : visiveis.length === 0 ? (
        <p className="rounded-cartao border border-linha bg-cartao px-4 py-10 text-center text-corpo text-apagado">
          Nenhum movimento {filtro === 'todos' ? '' : `${filtro === 'frente' ? 'da' : 'do'} ${NOME_LOCAL[filtro as LocalEstoque]} `}neste período
        </p>
      ) : (
        <div className="overflow-hidden rounded-cartao border border-linha bg-cartao" data-testid="h11-linha-do-tempo">
          {!celular && (
            <div aria-hidden className={cx('hidden gap-3 border-b border-linha px-4 py-2 text-celula text-secundario', GRADE)}>
              <span />
              <span>Data e hora</span>
              <span>Tipo</span>
              <span>Local</span>
              <span className="text-right">Qtde</span>
              <span className="text-right">Saldo depois</span>
              <span>Documento</span>
              <span className="hidden computador:block">Usuário</span>
            </div>
          )}
          <ol aria-label="Movimentos do produto" className="relative">
            <span aria-hidden className="absolute bottom-6 left-[26px] top-6 w-px bg-linha-forte tablet:left-[30px]" />
            {visiveis.slice(0, limite).map((e) => {
              const q = quantidadeDoEvento(e, filtro)
              const doc = documentoDoEvento(e)
              const transf = !!(e.de && e.para)
              const obs = detalheDoEvento(e)
              return (
                <li key={e.chave} className="border-b border-linha px-4 py-3 text-corpo last:border-b-0">
                  {celular ? (
                    <div className="grid grid-cols-[20px_minmax(0,1fr)_auto] gap-x-2">
                      <Ponto transferencia={transf} />
                      <div className="flex min-w-0 flex-col">
                        <span className="text-tinta">{rotuloDoTipo(e)}</span>
                        <span className="font-mono text-meta text-apagado">
                          {dataHora(e.criado_em)} · {textoLocal(e)}
                        </span>
                        <span className="truncate font-mono text-meta text-apagado">{[doc, e.usuario].filter(Boolean).join(' · ')}</span>
                        {obs && <span className="text-meta text-apagado">{obs}</span>}
                      </div>
                      <div className="flex flex-col items-end">
                        <span className={cx('font-mono', tomQtd(q.valor, q.neutra))}>{q.neutra ? numero(q.valor) : comSinal(q.valor)}</span>
                        <span className="mt-auto text-celula">
                          <Saldos e={e} filtro={filtro} />
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className={cx('items-start gap-3', GRADE)}>
                      <Ponto transferencia={transf} />
                      <span className="font-mono text-secundario">{dataHora(e.criado_em)}</span>
                      <div className="flex min-w-0 flex-col">
                        <span className="text-tinta">{rotuloDoTipo(e)}</span>
                        {obs && <span className="truncate text-meta text-apagado">{obs}</span>}
                      </div>
                      <span className="text-secundario">{textoLocal(e)}</span>
                      <span className={cx('text-right font-mono', tomQtd(q.valor, q.neutra))}>{q.neutra ? numero(q.valor) : comSinal(q.valor)}</span>
                      <span className="text-right">
                        <Saldos e={e} filtro={filtro} />
                      </span>
                      <span className="break-words font-mono text-celula text-secundario">{doc}</span>
                      <span className="hidden truncate text-secundario computador:block">{e.usuario ?? ''}</span>
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
          {visiveis.length > limite && (
            <div className="border-t border-linha p-3 text-center">
              <Botao onClick={() => setLimite((l) => l + POR_PAGINA)}>
                Mostrar mais ({numero(visiveis.length - limite)})
              </Botao>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
