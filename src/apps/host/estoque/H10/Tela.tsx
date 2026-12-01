// H10 · Transferências (cartão ES-04): aba de Estoque que só consulta e desfaz, não transfere.
// Período (abre hoje, sem data futura), quadros, busca, rota; cada transferência abre com os produtos; desfazer
// itens ou o restante com motivo e senha do administrador; romaneio e relatório.
import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ErroRpc } from '@/lib/rpc'
import { useSessao } from '@/lib/sessao'
import { Abas, Aviso, Botao, Campo, CampoSelecao, cx, Filtros, Icone, Janela, numero, Quadro, reais, Situacao, useTamanho, useTeclas, type TomSituacao } from '@/ui'
import { urlDaTela, urlProduto } from '../H08/caminho'
import { useAutorizacao } from '../_comum/autorizacao'
import { CURTO_LOCAL, dataBr, dataHora, doLocal, NOME_LOCAL, paraLocal } from '../_comum/locais'
import { CalendarioPeriodo } from './CalendarioPeriodo'
import { contagensDasAbas, dataDeHoje, desfazer, listar, resumo, type Resumo, type Transferencia } from './dados'
import { codigoTr, combina, daRota, montarMotivo, MOTIVOS_DESFAZER, periodoDaUrl, ROTULO_SITUACAO, situacaoDe, somaDesfeitos, totais, type Rota, type SituacaoTransf } from './regras'
import { JanelaRomaneio } from './Romaneio'

const TOM: Record<SituacaoTransf, TomSituacao> = { feita: 'positivo', parcial: 'aviso', desfeita: 'erro' }
const hora = (iso: string) => dataHora(iso).slice(-5)

// Colunas da lista (tablet e computador). No celular a linha vira dois andares.
const GRADE_TABLET = 'tablet:grid tablet:grid-cols-[24px_104px_56px_minmax(120px,1.2fr)_72px_96px_minmax(130px,1fr)]'
const GRADE_COMPUTADOR = 'computador:grid-cols-[24px_104px_56px_minmax(120px,1.2fr)_72px_72px_96px_minmax(80px,0.8fr)_minmax(140px,1fr)]'

interface PedidoDesfazer {
  t: Transferencia
  itemIds: string[] | null
}

export default function Tela() {
  const navegar = useNavigate()
  const [busca, setBusca] = useSearchParams()
  const { sessao, temPermissao } = useSessao()
  const lojaId = sessao?.loja.id ?? ''
  const nomeLoja = sessao ? `Smoke House ${sessao.loja.sigla} · ${sessao.loja.cidade}` : ''
  const { executar, janela: janelaSenha } = useAutorizacao(lojaId)
  const celular = useTamanho() === 'celular'

  const [hoje, setHoje] = useState<string | null>(null)
  // Data futura na URL não vale: o fim para em hoje (o banco também recusa período no futuro).
  const periodo = useMemo(() => (hoje ? periodoDaUrl(busca.get('de'), busca.get('ate'), hoje) : null), [hoje, busca])
  const de = periodo?.de ?? null
  const ate = periodo?.ate ?? null

  const [res, setRes] = useState<Resumo | null>(null)
  const [lista, setLista] = useState<Transferencia[] | null>(null)
  const [abas, setAbas] = useState<{ frente?: number; fundo?: number }>({})
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [texto, setTexto] = useState('')
  const [rota, setRota] = useState<Rota>('todas')
  const [aberta, setAberta] = useState<string | null>(null)
  const [marcados, setMarcados] = useState<Record<string, Set<string>>>({})
  const [calendario, setCalendario] = useState<null | 'cima' | 'baixo'>(null)
  const [romaneio, setRomaneio] = useState<Transferencia | null>(null)
  const [pedido, setPedido] = useState<PedidoDesfazer | null>(null)
  const [motivo, setMotivo] = useState('')
  const [obs, setObs] = useState('')
  const [erroMotivo, setErroMotivo] = useState<string | null>(null)
  const [desfazendo, setDesfazendo] = useState(false)

  // Abre no dia de hoje do servidor.
  useEffect(() => {
    dataDeHoje()
      .then(setHoje)
      .catch(() => setHoje(new Date().toISOString().slice(0, 10)))
  }, [])

  // Só lê depois de saber o dia de hoje do servidor: nenhuma consulta sai com data futura.
  async function carregar() {
    if (!lojaId || !de || !ate) return
    try {
      const [r, l] = await Promise.all([resumo(lojaId, de, ate), listar(lojaId, de, ate)])
      setRes(r)
      setLista(l)
      setErro(null)
    } catch (e) {
      setErro(e instanceof ErroRpc ? e.message : 'Não foi possível carregar as transferências')
    }
  }
  useEffect(() => {
    void carregar()
  }, [lojaId, de, ate]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!lojaId) return
    void contagensDasAbas(lojaId).then((c) => setAbas({ frente: c.frente?.repor, fundo: c.fundo?.repor }))
  }, [lojaId])

  function mudarPeriodo(nDe: string, nAte: string) {
    if (!hoje) return
    const p = periodoDaUrl(nDe, nAte, hoje)
    const q = new URLSearchParams(busca)
    q.set('de', p.de)
    q.set('ate', p.ate)
    setBusca(q, { replace: true })
    setAberta(null)
  }

  const visiveis = useMemo(() => (lista ?? []).filter((x) => daRota(x, rota) && combina(x, texto)), [lista, texto, rota])
  const contaRota = (r: Rota) => (lista ?? []).filter((x) => daRota(x, r)).length
  const desfeito = useMemo(() => somaDesfeitos(lista ?? []), [lista])

  function alternarItem(tid: string, iid: string) {
    setMarcados((m) => {
      const s = new Set(m[tid] ?? [])
      if (s.has(iid)) s.delete(iid)
      else s.add(iid)
      return { ...m, [tid]: s }
    })
  }

  function pedirDesfazer(t: Transferencia, itemIds: string[] | null) {
    setPedido({ t, itemIds })
    setMotivo('')
    setObs('')
    setErroMotivo(null)
  }

  async function confirmarDesfazer() {
    if (!pedido) return
    const m = montarMotivo(motivo, obs)
    if (!m.texto) return setErroMotivo(m.erro ?? 'Informe o motivo')
    const texto = m.texto
    setDesfazendo(true)
    const { t, itemIds } = pedido
    try {
      const n = await executar('estoque.desfazer_transferencia', `Desfazer ${codigoTr(t.numero)}: ${texto}`, (token) => desfazer(t.id, itemIds, texto, token))
      setPedido(null)
      setMarcados((x) => ({ ...x, [t.id]: new Set() }))
      setAviso(`${codigoTr(t.numero)}: ${n} ${n === 1 ? 'item desfeito' : 'itens desfeitos'}. Os produtos voltaram ${paraLocal(t.origem)}`)
      await carregar()
    } catch (e) {
      setErroMotivo(e instanceof Error && e.message ? e.message : 'Não foi possível desfazer')
    } finally {
      setDesfazendo(false)
    }
  }

  const urlEstoque = (local?: string) => urlDaTela('H06', local === 'fundo' ? { local: 'fundo' } : undefined) ?? '/host'
  const urlRelatorio = de && ate ? urlDaTela('H24', { r: 'transferencias', de, ate }) : null
  const urlImportar = urlDaTela('H12')
  useTeclas({ Esc: () => (calendario ? setCalendario(null) : navegar(urlEstoque())) }, { ativo: !pedido && !romaneio })

  const periodoTexto = de && ate ? (de === ate ? dataBr(de) : `${dataBr(de)} a ${dataBr(ate)}`) : ''
  const itensPedido = pedido ? pedido.t.itens.filter((i) => !i.desfeito_em && (pedido.itemIds === null || pedido.itemIds.includes(i.id))) : []
  const notaPeriodo = de && ate && hoje ? (de === hoje && ate === hoje ? `hoje, ${dataBr(hoje)}` : periodoTexto) : undefined

  function abrirCalendario(e: MouseEvent<HTMLElement>) {
    if (calendario) return setCalendario(null)
    // Abre para cima; se não couber acima do botão (botão perto do topo da janela), abre para baixo.
    setCalendario(e.currentTarget.getBoundingClientRect().top > 340 ? 'cima' : 'baixo')
  }

  return (
    <div className="flex flex-col gap-4" data-testid="h10">
      <header className="flex flex-col gap-3 tablet:flex-row tablet:items-start tablet:justify-between">
        <div className="min-w-0">
          <h1 className="text-pagina-celular text-tinta tablet:text-pagina">Estoque</h1>
          <p className="mt-1 text-celula text-secundario">Consultar e desfazer transferências entre Fundo e Frente</p>
        </div>
        <div className="hidden shrink-0 gap-3 tablet:flex">
          {temPermissao('estoque.importar_xml') && (
            <Botao icone="upload" disabled={!urlImportar} onClick={() => urlImportar && navegar(urlImportar)} title={urlImportar ? undefined : 'Importar XML ainda não disponível'}>
              Importar XML
            </Botao>
          )}
          {temPermissao('produtos.editar') && (
            <Botao variante="principal" icone="mais" onClick={() => navegar(urlProduto('novo'))}>
              Novo produto
            </Botao>
          )}
        </div>
      </header>

      <div className="flex flex-col gap-3 computador:flex-row computador:items-end computador:justify-between">
        <Abas
          rotulo="Estoque por local"
          itens={[
            { id: 'frente', rotulo: NOME_LOCAL.frente, contagem: celular ? undefined : abas.frente },
            { id: 'fundo', rotulo: NOME_LOCAL.fundo, contagem: celular ? undefined : abas.fundo },
            { id: 'transferencias', rotulo: 'Transferências', contagem: celular ? undefined : res?.transferencias },
          ]}
          ativa="transferencias"
          aoMudar={(id) => id !== 'transferencias' && navegar(urlEstoque(id))}
          className="-mx-4 px-4 tablet:mx-0 tablet:px-0"
        />
        <div className="flex flex-col gap-3 tablet:flex-row tablet:items-end computador:justify-end">
          <div className="relative grid grid-cols-2 gap-3 tablet:flex tablet:items-center tablet:gap-2">
            {(['de', 'ate'] as const).map((qual) => (
              <div key={qual} className="flex min-w-0 flex-col gap-1 tablet:flex-row tablet:items-center tablet:gap-2">
                <span className="text-celula text-secundario">{qual === 'de' ? 'De' : 'Até'}</span>
                <Botao icone="calendario" onClick={abrirCalendario} aria-expanded={!!calendario} aria-label={`${qual === 'de' ? 'Data inicial' : 'Data final'}: ${dataBr((qual === 'de' ? de : ate) ?? '')}`} data-testid={`h10-${qual}`} className="justify-start font-mono">
                  {dataBr((qual === 'de' ? de : ate) ?? '') || '—'}
                </Botao>
              </div>
            ))}
            {calendario && hoje && de && ate && (
              <CalendarioPeriodo
                className={cx('absolute left-0 z-30', calendario === 'cima' ? 'bottom-[calc(100%+6px)]' : 'top-[calc(100%+6px)]')}
                de={de}
                ate={ate}
                hoje={hoje}
                marcados={new Set(res?.dias ?? [])}
                aoMudar={mudarPeriodo}
                aoFechar={() => setCalendario(null)}
              />
            )}
          </div>
          <Botao icone="doc" disabled={!urlRelatorio} onClick={() => urlRelatorio && navegar(urlRelatorio)} title={urlRelatorio ? undefined : 'Relatório ainda não disponível'}>
            Relatório de transferências
          </Botao>
        </div>
      </div>

      {erro && <Aviso tom="erro" titulo={erro} acao={<Botao tamanho="compacto" onClick={() => void carregar()}>Tentar de novo</Botao>} />}
      {aviso && <Aviso tom="positivo" titulo={aviso} />}

      <div className="grid grid-cols-2 gap-3 computador:grid-cols-4" data-testid="h10-quadros">
        <Quadro rotulo="Transferências" valor={res ? numero(res.transferencias) : '—'} nota={notaPeriodo} />
        <Quadro rotulo="Unidades movidas" valor={res ? numero(res.unidades) : '—'} nota={res && res.unidades_desfeitas > 0 ? `${celular ? 'desfeitas' : 'desfeitas à parte'}: ${numero(res.unidades_desfeitas)}` : undefined} />
        <Quadro rotulo="Valor a custo" valor={res ? reais(res.valor_custo) : '—'} nota={desfeito.valor > 0 ? `${celular ? 'desfeito' : 'desfeito à parte'}: ${reais(desfeito.valor)}` : undefined} />
        <Quadro
          rotulo="Itens desfeitos"
          valor={res ? numero(res.itens_desfeitos) : '—'}
          nota={res && res.itens_desfeitos > 0 ? `${numero(res.unidades_desfeitas)} ${res.unidades_desfeitas === 1 ? 'unidade' : 'unidades'}` : undefined}
          tom={res && res.itens_desfeitos > 0 ? 'erro' : 'normal'}
        />
      </div>

      <div className="flex flex-col gap-3 tablet:flex-row tablet:items-center tablet:justify-between">
        <Campo
          type="search"
          icone="busca"
          aria-label="Buscar transferência"
          placeholder="Nº, produto ou usuário"
          className="tablet:order-1 tablet:w-[300px]"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          autoComplete="off"
        />
        <Filtros
          rotulo="Filtrar por rota"
          ativo={rota}
          aoMudar={(r) => setRota(r as Rota)}
          opcoes={[
            { id: 'todas', rotulo: 'Todas as rotas', contagem: contaRota('todas') },
            { id: 'fundo-frente', rotulo: 'Fundo → Frente', contagem: contaRota('fundo-frente') },
            { id: 'frente-fundo', rotulo: 'Frente → Fundo', contagem: contaRota('frente-fundo') },
          ]}
        />
      </div>

      {lista === null && !erro ? (
        <p aria-busy="true" className="rounded-cartao border border-linha bg-cartao py-10 text-center text-corpo text-apagado">
          Carregando as transferências
        </p>
      ) : visiveis.length === 0 ? (
        <p className="rounded-cartao border border-linha bg-cartao py-10 text-center text-corpo text-apagado">Nenhuma transferência em {periodoTexto}</p>
      ) : (
        <div className="rounded-cartao border border-linha bg-cartao" data-testid="h10-lista">
          <div aria-hidden className={cx('hidden gap-3 border-b border-linha px-4 py-2 text-celula text-secundario', GRADE_TABLET, GRADE_COMPUTADOR)}>
            <span />
            <span>Nº</span>
            <span>Hora</span>
            <span>Rota</span>
            <span className="hidden text-right computador:block">Produtos</span>
            <span className="text-right">Unidades</span>
            <span className="text-right">Valor a custo</span>
            <span className="hidden computador:block">Usuário</span>
            <span>Situação</span>
          </div>
          <ul aria-label="Transferências do período" className="flex flex-col">
            {visiveis.map((t) => {
              const tt = totais(t)
              const sit = situacaoDe(t)
              const abertaAgora = aberta === t.id
              const sel = marcados[t.id] ?? new Set<string>()
              return (
                <li key={t.id} className={cx('border-b border-linha last:border-b-0', abertaAgora && 'bg-campo')}>
                  <button
                    type="button"
                    aria-expanded={abertaAgora}
                    onClick={() => setAberta(abertaAgora ? null : t.id)}
                    className={cx(
                      'w-full min-w-0 gap-3 px-4 py-3 text-left text-corpo tablet:items-center',
                      'flex items-start justify-between',
                      GRADE_TABLET,
                      GRADE_COMPUTADOR,
                      abertaAgora && 'rounded-controle ring-1 ring-inset ring-tinta',
                    )}
                  >
                    <Icone nome={abertaAgora ? 'seta-baixo' : 'seta-direita'} className="hidden text-apagado tablet:block" />
                    <div className="flex min-w-0 flex-col tablet:contents">
                      <span className="font-mono text-tinta">
                        {codigoTr(t.numero)}
                        <span className="tablet:hidden"> · {hora(t.criado_em)}</span>
                      </span>
                      <span className="hidden font-mono text-secundario tablet:block">{hora(t.criado_em)}</span>
                      <span className="truncate text-meta text-apagado tablet:text-corpo tablet:text-secundario">
                        {CURTO_LOCAL[t.origem]} → {CURTO_LOCAL[t.destino]}
                        <span className="tablet:hidden"> · {numero(tt.unidades)} un.</span>
                      </span>
                    </div>
                    <span className="hidden text-right font-mono text-tinta computador:block">{tt.feitos.length}</span>
                    <span className="hidden text-right font-mono text-tinta tablet:block">{numero(tt.unidades)}</span>
                    <span className="hidden text-right font-mono text-tinta tablet:block">{reais(tt.valor, { simbolo: false })}</span>
                    <span className="hidden truncate text-secundario computador:block">{t.usuario ?? ''}</span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5 tablet:block">
                      <span className="font-mono text-tinta tablet:hidden">{reais(tt.valor)}</span>
                      <Situacao tom={TOM[sit]}>{ROTULO_SITUACAO[sit]}</Situacao>
                    </span>
                  </button>
                  {abertaAgora && (
                    <div className="mx-2 mb-2 rounded-controle bg-campo px-3 pb-3 pt-2 tablet:px-4">
                      {t.observacao && <p className="mb-2 text-celula text-secundario">{t.observacao}</p>}
                      <div className="hidden items-center gap-3 border-b border-linha py-1 text-celula text-secundario tablet:flex">
                        <span className="size-5 shrink-0" />
                        <span className="flex-1">Produto</span>
                        <span className="w-20 text-right">Quantidade</span>
                        <span className="w-24 text-right">Valor a custo</span>
                      </div>
                      <ul className="flex flex-col" aria-label={`Produtos da transferência ${t.numero}`}>
                        {t.itens.map((i) => (
                          <li key={i.id} className="flex min-h-12 items-center gap-3 border-t border-linha py-2 first:border-t-0">
                            {i.desfeito_em ? (
                              <span className="size-5 shrink-0" />
                            ) : (
                              <input
                                type="checkbox"
                                aria-label={`Escolher ${i.descricao}`}
                                checked={sel.has(i.id)}
                                onChange={() => alternarItem(t.id, i.id)}
                                className="size-5 shrink-0 accent-[var(--color-host)]"
                              />
                            )}
                            <div className="flex min-w-0 flex-1 flex-col">
                              <span className={cx('truncate text-corpo', i.desfeito_em ? 'text-apagado' : 'text-tinta')}>
                                {i.descricao}
                                {i.desfeito_em && <span className="ml-2 text-celula text-aviso">Desfeito{i.motivo_desfazer ? ` · ${i.motivo_desfazer}` : ''}</span>}
                              </span>
                              <span className="truncate text-meta text-apagado">
                                <span className="font-mono">{String(i.codigo).padStart(6, '0')}</span>
                                {i.desfeito_em
                                  ? ` · desfeito em ${dataHora(i.desfeito_em)}${i.desfeito_por ? ` por ${i.desfeito_por}` : ''}`
                                  : ` · ${reais(i.quantidade * i.custo_unitario)} a custo`}
                              </span>
                            </div>
                            <span className="w-20 shrink-0 text-right font-mono text-celula text-tinta">{numero(i.quantidade)} un.</span>
                            <span className="hidden w-24 shrink-0 text-right font-mono text-celula text-secundario tablet:inline">{reais(i.quantidade * i.custo_unitario, { simbolo: false })}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Botao variante="perigo" icone="voltar" disabled={sel.size === 0} onClick={() => pedirDesfazer(t, [...sel])}>
                          Desfazer selecionados{sel.size ? ` (${sel.size})` : ''}
                        </Botao>
                        <Botao disabled={tt.feitos.length === 0} onClick={() => pedirDesfazer(t, null)}>
                          {tt.desfeitos.length > 0 ? 'Desfazer o restante' : 'Desfazer tudo'}
                        </Botao>
                        <Botao icone="impressora" className="tablet:ml-auto" onClick={() => setRomaneio(t)}>
                          Romaneio
                        </Botao>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <Janela
        aberta={!!pedido}
        titulo={pedido ? `Desfazer ${celular ? '' : 'transferência '}${codigoTr(pedido.t.numero)}` : 'Desfazer transferência'}
        aoFechar={() => setPedido(null)}
        largura={520}
        rodape={
          <>
            <Botao onClick={() => setPedido(null)}>Voltar</Botao>
            <Botao variante="perigo" onClick={() => void confirmarDesfazer()} disabled={desfazendo}>
              {desfazendo ? 'Desfazendo' : 'Desfazer'}
            </Botao>
          </>
        }
      >
        {pedido && (
          <div className="flex flex-col gap-3">
            <p className="text-corpo text-tinta">
              Os produtos saem {doLocal(pedido.t.destino)} e voltam {paraLocal(pedido.t.origem)}
            </p>
            <ul className="flex flex-col gap-1 rounded-controle bg-campo p-3 text-celula text-secundario" data-testid="h10-desfazer-itens">
              {itensPedido.map((i) => (
                <li key={i.id} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate">{i.descricao}</span>
                  <span className="shrink-0 font-mono text-tinta">{numero(i.quantidade)} un.</span>
                </li>
              ))}
            </ul>
            <CampoSelecao
              rotulo="Motivo"
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value)
                setErroMotivo(null)
              }}
              erro={erroMotivo && !motivo ? erroMotivo : undefined}
              data-autofoco
            >
              <option value="">Escolha o motivo</option>
              {MOTIVOS_DESFAZER.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </CampoSelecao>
            <Campo
              rotulo={motivo === 'Outro' ? 'Observação (obrigatória para Outro)' : 'Observação'}
              value={obs}
              onChange={(e) => {
                setObs(e.target.value)
                setErroMotivo(null)
              }}
              erro={erroMotivo && motivo ? erroMotivo : undefined}
              maxLength={160}
              autoComplete="off"
            />
          </div>
        )}
      </Janela>

      <JanelaRomaneio t={romaneio} loja={nomeLoja} aoFechar={() => setRomaneio(null)} />
      {janelaSenha}
    </div>
  )
}
