// D15 · Histórico completo do cliente. Janela aberta pelo F4 dentro do F1 (D13) e pelo "Ver histórico completo"
// da ficha do HOST (H04). Topo com os indicadores, filtros de período, busca por produto ou número do DAV,
// compras por mês (clicando, abre os itens), cadastro, gasto por mês, 10 mais comprados e "Como paga".
// Valores e datas vêm de historico_cliente e ficha_cliente (hora do servidor); nada é calculado aqui.
// LGPD: o cadastro completo (CPF/CNPJ, telefone, e-mail, nascimento e idade, cidade/UF, cliente desde) aparece
// só aqui, porque a especificação manda (Histórico completo › Lateral). O F1 continua só com nome e telefone.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ErroRpc, fichaCliente, historicoCliente, type FichaCliente, type HistoricoCliente as DadosHistorico } from '@/lib/rpc'
import { Aviso, Botao, Campo, cx, Filtros, Icone, Janela, numero, reais, useTamanho } from '@/ui'
import { telefoneFormatado } from '../D13/formato'
import {
  buscaParaOBanco,
  cidadeUF,
  codigoDoProduto,
  dataDoServidor,
  dataISO,
  diaMesHora,
  documentoFormatado,
  inicialDoMes,
  nascimentoEIdade,
  nomeDoMes,
  numeroDaVenda,
  pagamentoResumido,
  PERIODOS,
  porcentagens,
  quantidade,
  textoItens,
  type Compra,
  type PeriodoHistorico,
} from './formato'

export interface HistoricoClienteProps {
  aberta: boolean
  /** Cliente cujo histórico abre. */
  clienteId: string
  /** Nome para o título enquanto a ficha carrega (o F1 já tem). */
  nome?: string
  /** Esc ou ×. */
  aoFechar: () => void
}

const ESPERA_BUSCA = 250
const valores = (n: number) => reais(Number(n), { simbolo: false })
const textoErro = (e: unknown) => (e instanceof ErroRpc ? e.message : e instanceof Error && e.message ? e.message : 'Erro no servidor. Tente de novo')

export function HistoricoCliente({ aberta, ...props }: HistoricoClienteProps) {
  if (!aberta) return null
  return <JanelaHistorico {...props} />
}

function JanelaHistorico({ clienteId, nome, aoFechar }: Omit<HistoricoClienteProps, 'aberta'>) {
  const tamanho = useTamanho()
  const [periodo, setPeriodo] = useState<PeriodoHistorico>('12m')
  const [texto, setTexto] = useState('')
  const [busca, setBusca] = useState('')
  const [ficha, setFicha] = useState<FichaCliente | null>(null)
  const [erroFicha, setErroFicha] = useState<string | null>(null)
  const [dados, setDados] = useState<DadosHistorico | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)
  const [recolhidos, setRecolhidos] = useState<ReadonlySet<string>>(new Set())
  // undefined = a primeira compra da lista aberta (como no desenho); null = nenhuma; id = a escolhida.
  const [escolhida, setEscolhida] = useState<string | null | undefined>(undefined)
  const lista = useRef<HTMLDivElement>(null)

  // Cadastro, saldo e idade: uma vez por abertura.
  useEffect(() => {
    let vivo = true
    setErroFicha(null)
    fichaCliente({ p_cliente_id: clienteId })
      .then((f) => vivo && setFicha(f))
      .catch((e) => vivo && setErroFicha(textoErro(e)))
    return () => {
      vivo = false
    }
  }, [clienteId, tentativa])

  // A busca espera a pessoa parar de digitar.
  useEffect(() => {
    const t = setTimeout(() => setBusca(texto), ESPERA_BUSCA)
    return () => clearTimeout(t)
  }, [texto])

  // Histórico do período e da busca; a resposta velha não sobrescreve a nova.
  useEffect(() => {
    let vivo = true
    setErro(null)
    const p_busca = buscaParaOBanco(busca)
    historicoCliente({ p_cliente_id: clienteId, p_periodo: periodo, ...(p_busca ? { p_busca } : {}) })
      .then((h) => {
        if (!vivo) return
        setDados(h)
        setEscolhida(undefined)
      })
      .catch((e) => vivo && setErro(textoErro(e)))
    return () => {
      vivo = false
    }
  }, [clienteId, periodo, busca, tentativa])

  const primeira = dados?.meses[0]?.compras[0]?.venda_id ?? null
  const compraAberta = escolhida === undefined ? primeira : escolhida

  const alternarMes = (mes: string) =>
    setRecolhidos((atual) => {
      const n = new Set(atual)
      if (n.has(mes)) n.delete(mes)
      else n.add(mes)
      return n
    })

  const alternarCompra = useCallback((id: string) => setEscolhida((a) => ((a === undefined ? primeira : a) === id ? null : id)), [primeira])

  // ↑ ↓ andam pelas compras visíveis (Home e End vão ao começo e ao fim); Enter e espaço abrem e fecham pelo próprio botão.
  function andar(e: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
    const atual = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-compra]')
    if (!atual) return
    const botoes = Array.from(lista.current?.querySelectorAll<HTMLElement>('[data-compra]') ?? [])
    const i = botoes.indexOf(atual)
    const j = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : botoes.length - 1
    const alvo = botoes[Math.max(0, Math.min(botoes.length - 1, j))]
    if (alvo) {
      e.preventDefault()
      alvo.focus()
    }
  }

  const nomeCompleto = ficha?.nome ?? nome ?? ''
  const nomeNoTitulo = tamanho === 'celular' ? nomeCompleto.trim().split(/\s+/)[0] : nomeCompleto
  const carregando = !dados && !erro
  const filtrando = busca.trim() !== ''

  return (
    <Janela
      aberta
      titulo={nomeNoTitulo ? `Histórico de ${nomeNoTitulo}` : 'Histórico do cliente'}
      aoFechar={aoFechar}
      largura={1344}
      className="flex flex-col gap-4 max-tablet:px-4 tablet:h-[calc(100dvh-144px)] tablet:gap-5 tablet:overflow-hidden"
    >
      {erro && (
        <Aviso
          tom="erro"
          titulo="Não foi possível carregar o histórico"
          acao={
            <Botao tamanho="compacto" onClick={() => setTentativa((n) => n + 1)}>
              Tentar de novo
            </Botao>
          }
        >
          {erro}
        </Aviso>
      )}

      <dl aria-label="Resumo" className="grid shrink-0 grid-cols-2 rounded-cartao border border-linha tablet:grid-cols-6">
        <Indicador rotulo="Compras">{dados ? numero(dados.compras) : '—'}</Indicador>
        <Indicador rotulo="Total gasto" className="border-l">
          {dados ? reais(dados.total_gasto) : '—'}
        </Indicador>
        <Indicador rotulo="Ticket médio" className="max-tablet:border-t tablet:border-l">
          {dados ? reais(dados.ticket_medio) : '—'}
        </Indicador>
        <Indicador rotulo="Itens comprados" className="border-l max-tablet:border-t">
          {dados ? numero(dados.itens_comprados) : '—'}
        </Indicador>
        <Indicador rotulo="Compra a cada" className="max-tablet:border-t tablet:border-l">
          {dados ? (dados.compra_a_cada_dias != null ? `${dados.compra_a_cada_dias} ${Number(dados.compra_a_cada_dias) === 1 ? 'dia' : 'dias'}` : '—') : '—'}
        </Indicador>
        <Indicador rotulo="Última compra" className="border-l max-tablet:border-t">
          {dados ? dataDoServidor(dados.ultima_compra) : '—'}
        </Indicador>
      </dl>

      <div className="flex flex-col gap-5 tablet:grid tablet:min-h-0 tablet:flex-1 tablet:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,1fr)] tablet:gap-0" aria-busy={carregando}>
        <div className="flex min-w-0 flex-col gap-3 tablet:min-h-0 tablet:pr-5">
          <div className="flex shrink-0 flex-col gap-3">
            <Filtros rotulo="Período" opcoes={PERIODOS.map((p) => ({ id: p.id, rotulo: p.rotulo }))} ativo={periodo} aoMudar={(id) => setPeriodo(id as PeriodoHistorico)} />
            <Campo
              type="search"
              icone="busca"
              aria-label="Buscar por produto ou número do DAV"
              placeholder="Produto ou número do DAV"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              className="tablet:max-w-[360px]"
            />
          </div>

          <section aria-label="Compras por mês" ref={lista} onKeyDown={andar} className="flex min-w-0 flex-col gap-2 tablet:min-h-0 tablet:flex-1 tablet:overflow-y-auto tablet:pr-1">
            {carregando ? (
              <p className="py-8 text-center text-corpo text-apagado">Carregando o histórico</p>
            ) : dados && dados.meses.length === 0 ? (
              <p className="py-8 text-center text-corpo text-apagado">{filtrando ? 'Nenhuma compra com essa busca' : 'Nenhuma compra neste período'}</p>
            ) : (
              dados?.meses.map((m) => {
                const aberto = !recolhidos.has(m.mes)
                return (
                  <div key={m.mes} className="flex flex-col gap-1">
                    <button
                      type="button"
                      aria-expanded={aberto}
                      onClick={() => alternarMes(m.mes)}
                      className="flex h-10 items-center gap-2 rounded-controle bg-campo px-3 text-left transition-colors duration-150 ease-padrao hover:bg-linha"
                    >
                      <Icone nome={aberto ? 'seta-baixo' : 'seta-direita'} className="text-secundario" />
                      <span className="text-corpo font-medium text-tinta">{nomeDoMes(m.mes)}</span>
                      <span className="text-celula text-apagado">
                        {m.compras.length} {m.compras.length === 1 ? 'compra' : 'compras'}
                      </span>
                      <span className="numeros ml-auto font-mono text-corpo text-tinta">{valores(m.total)}</span>
                    </button>
                    {aberto && m.compras.map((c) => <LinhaCompra key={c.venda_id} compra={c} aberta={compraAberta === c.venda_id} aoAlternar={() => alternarCompra(c.venda_id)} />)}
                  </div>
                )
              })
            )}
          </section>
        </div>

        <div className="contents">
          <div className="flex min-w-0 flex-col gap-5 tablet:min-h-0 tablet:overflow-y-auto tablet:border-l tablet:border-linha tablet:px-5">
            <section aria-label="Cadastro" className="flex flex-col gap-2 max-tablet:order-1 max-tablet:border-t max-tablet:border-linha max-tablet:pt-4">
              <h3 className="text-corpo font-medium text-tinta">Cadastro</h3>
              {erroFicha && (
                <Aviso tom="aviso" titulo="Cadastro indisponível">
                  {erroFicha}
                </Aviso>
              )}
              <dl className="flex flex-col gap-1.5 text-celula">
                <Dado rotulo={rotuloDocumento(ficha?.documento)}>{ficha ? documentoFormatado(ficha.documento) : '—'}</Dado>
                <Dado rotulo="Telefone">{ficha ? telefoneFormatado(ficha.telefone) || '—' : '—'}</Dado>
                <Dado rotulo="E-mail">{ficha?.email || '—'}</Dado>
                <Dado rotulo="Nascimento">{ficha ? nascimentoEIdade(ficha) : '—'}</Dado>
                <Dado rotulo="Cidade/UF">{ficha ? cidadeUF(ficha) : '—'}</Dado>
                <Dado rotulo="Cliente desde">{ficha ? dataISO(ficha.cliente_desde) : '—'}</Dado>
              </dl>
              <div className="flex items-center justify-between rounded-controle bg-campo px-3 py-2 text-celula">
                <span className="text-secundario">Saldo de crédito</span>
                <span className="numeros font-mono text-corpo text-tinta">{ficha ? reais(ficha.credito_saldo) : '—'}</span>
              </div>
            </section>

            <section aria-label="Como paga" className="flex flex-col gap-2 max-tablet:order-4 max-tablet:border-t max-tablet:border-linha max-tablet:pt-4">
              <h3 className="text-corpo font-medium text-tinta">Como paga</h3>
              {dados && dados.como_paga.length === 0 && <p className="text-celula text-apagado">Nenhum pagamento ainda</p>}
              <ul className="flex flex-col gap-2">
                {porcentagens(dados?.como_paga ?? []).map((f) => (
                  <li key={f.forma} className="grid grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)_2.5rem] items-center gap-2 text-celula tablet:grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)_2.5rem]">
                    <span className="truncate text-secundario" title={f.forma}>
                      {f.forma}
                    </span>
                    <span aria-hidden className="h-1.5 overflow-hidden rounded-full bg-campo">
                      <span className="block h-full rounded-full bg-tinta" style={{ width: `${f.pct}%` }} />
                    </span>
                    <span className="numeros text-right font-mono text-secundario">{f.pct}%</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <div className="flex min-w-0 flex-col gap-5 tablet:min-h-0 tablet:overflow-y-auto tablet:border-l tablet:border-linha tablet:pl-5">
            <section aria-label="Gasto por mês" className="flex flex-col gap-3 max-tablet:order-2 max-tablet:border-t max-tablet:border-linha max-tablet:pt-4">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-corpo font-medium text-tinta">Gasto por mês</h3>
                <span className="text-meta text-apagado">últimos 12 meses</span>
              </div>
              <GastoPorMes meses={dados?.gasto_por_mes ?? []} />
            </section>

            <section aria-label="10 mais comprados" className="flex flex-col gap-2 max-tablet:order-3 max-tablet:border-t max-tablet:border-linha max-tablet:pt-4">
              <h3 className="text-corpo font-medium text-tinta">10 mais comprados</h3>
              {dados && dados.top_produtos.length === 0 && <p className="text-celula text-apagado">Nenhum produto ainda</p>}
              <ol className="flex flex-col">
                {dados?.top_produtos.slice(0, 10).map((p, i) => (
                  <li key={`${p.descricao}-${i}`} className="flex min-h-7 items-center gap-2 text-celula">
                    <span className="numeros w-4 shrink-0 font-mono text-apagado">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-tinta" title={p.descricao}>
                      {p.descricao}
                    </span>
                    <span className="numeros font-mono text-secundario">{p.quantidade}</span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </div>
      </div>
    </Janela>
  )
}

function rotuloDocumento(documento: string | null | undefined): string {
  const n = (documento ?? '').replace(/\D/g, '').length
  return n === 14 ? 'CNPJ' : n === 11 ? 'CPF' : 'CPF/CNPJ'
}

function Indicador({ rotulo, children, className }: { rotulo: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx('flex min-w-0 flex-col gap-1 border-linha px-3.5 py-3', className)}>
      <dt className="truncate text-meta text-secundario">{rotulo}</dt>
      <dd className="numeros truncate font-mono text-destaque text-tinta">{children}</dd>
    </div>
  )
}

function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-secundario">{rotulo}</dt>
      <dd className="numeros min-w-0 break-words text-right font-mono text-tinta">{children}</dd>
    </div>
  )
}

/** Uma compra: linha com data, número, itens, pagamento e total; aberta mostra os itens, desconto, pagamento e operador. */
function LinhaCompra({ compra, aberta, aoAlternar }: { compra: Compra; aberta: boolean; aoAlternar: () => void }) {
  const idDetalhe = `compra-${compra.venda_id}`
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        data-compra
        aria-expanded={aberta}
        aria-controls={idDetalhe}
        aria-label={`Compra ${numeroDaVenda(compra.numero)}`}
        onClick={aoAlternar}
        className={cx(
          'grid h-10 items-center gap-3 rounded-controle border px-3 text-left font-mono text-celula transition-colors duration-150 ease-padrao',
          'grid-cols-[auto_auto_minmax(0,1fr)_auto] tablet:grid-cols-[7.5rem_5rem_5.5rem_minmax(0,1fr)_auto]',
          aberta ? 'selecionado border-tinta bg-campo' : 'border-transparent hover:bg-campo',
        )}
      >
        <span className="numeros text-tinta tablet:hidden">{diaMesHora(compra.finalizada_em).split(' ')[0]}</span>
        <span className="numeros hidden text-tinta tablet:inline">{diaMesHora(compra.finalizada_em)}</span>
        <span className="numeros text-apagado">{numeroDaVenda(compra.numero)}</span>
        <span className="hidden text-secundario tablet:inline">{textoItens(compra)}</span>
        <span className="min-w-0 truncate font-sans text-secundario">{pagamentoResumido(compra.pagamento)}</span>
        <span className="numeros text-right text-corpo text-tinta">{valores(compra.total)}</span>
      </button>
      {aberta && (
        <div id={idDetalhe} role="region" aria-label={`Itens da compra ${numeroDaVenda(compra.numero)}`} className="flex flex-col gap-2 rounded-controle border border-linha bg-papel p-3">
          <div className="hidden grid-cols-[4.5rem_minmax(0,1fr)_7rem_5rem] gap-2 font-mono text-meta text-apagado computador:grid">
            <span>Cód.</span>
            <span>Produto</span>
            <span className="text-right">Qtde × Unit.</span>
            <span className="text-right">Total</span>
          </div>
          <div className="flex items-center justify-between font-mono text-meta text-apagado computador:hidden">
            <span>Produto</span>
            <span>Total</span>
          </div>
          <ul className="flex flex-col gap-1.5">
            {compra.itens.map((i, n) => (
              <li key={`${i.codigo}-${n}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 text-celula computador:grid-cols-[4.5rem_minmax(0,1fr)_7rem_5rem] computador:items-center">
                <span className="numeros hidden font-mono text-apagado computador:inline">{codigoDoProduto(i.codigo)}</span>
                <span className="flex min-w-0 flex-col computador:block">
                  <span className="text-corpo text-tinta computador:truncate">{i.descricao}</span>
                  <span className="numeros font-mono text-meta text-apagado computador:hidden">
                    {codigoDoProduto(i.codigo)} · {quantidade(Number(i.quantidade))} × {valores(i.preco_unitario)}
                  </span>
                </span>
                <span className="numeros hidden text-right font-mono text-secundario computador:inline">
                  {quantidade(Number(i.quantidade))} × {valores(i.preco_unitario)}
                </span>
                <span className="numeros text-right font-mono text-tinta">{valores(i.total)}</span>
              </li>
            ))}
          </ul>
          <p className="border-t border-linha pt-2 text-celula text-secundario">
            Desconto {valores(compra.desconto)} · Pagamento {compra.pagamento ?? '—'} · Operador {compra.operador ?? '—'}
          </p>
        </div>
      )}
    </div>
  )
}

/** Doze barras (D J F … N): o mês corrente em verde e o maior valor escrito em cima. */
function GastoPorMes({ meses }: { meses: DadosHistorico['gasto_por_mes'] }) {
  const maior = meses.reduce((m, x) => Math.max(m, Number(x.total)), 0)
  const idxMaior = maior > 0 ? meses.findIndex((m) => Number(m.total) === maior) : -1
  const resumo = meses.map((m) => `${nomeDoMes(m.mes)}: ${reais(Number(m.total))}`).join('; ')
  if (meses.length === 0) return <p className="text-celula text-apagado">Sem dados</p>
  return (
    <div role="img" aria-label={`Gasto por mês nos últimos 12 meses. ${resumo}`} className="flex items-end gap-1.5 pt-5">
      {meses.map((m, i) => {
        const total = Number(m.total)
        const pct = maior > 0 ? Math.max((total / maior) * 100, total > 0 ? 6 : 3) : 3
        const atual = i === meses.length - 1
        return (
          <div key={m.mes} title={`${nomeDoMes(m.mes)}: ${reais(total)}`} className="relative flex min-w-0 flex-1 flex-col items-center gap-1.5">
            <div className="flex h-20 w-full items-end">
              <div className={cx('w-full rounded-tecla', atual ? 'bg-positivo' : 'bg-tinta/15')} style={{ height: `${pct}%` }} />
            </div>
            <span aria-hidden className="text-meta text-apagado">
              {inicialDoMes(m.mes)}
            </span>
            {i === idxMaior && (
              <span aria-hidden className={cx('numeros absolute bottom-full mb-0.5 whitespace-nowrap font-mono text-meta text-secundario', i > meses.length - 4 ? 'right-0' : 'left-1/2 -translate-x-1/2')}>
                {valores(total)}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}
