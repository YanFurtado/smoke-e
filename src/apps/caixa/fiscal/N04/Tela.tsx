// N04 · Notas emitidas (/caixa/nfce/notas): NFC-e da loja no período, com filtros por situação, busca
// por número, chave ou cliente, e o detalhe com chave, protocolo, itens (CBS e IBS informativos) e
// pagamentos. Reimprimir abre o DANFE na N03 (bobina + impressora, a partir do XML), o XML abre por URL assinada curta do bucket privado
// e consulta na SEFAZ.
// Cancelar NFC-e abre a N06 (só nota autorizada; prazo e senha do supervisor o banco confere). "Importar DAV" abre a N08 (P1, P12): o DAV
// de hoje deste terminal vira NFC-e e é emitido; só com a permissão venda.importar_nfce.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useHoraServidor } from '@/apps/caixa/_moldura'
import { useSessao } from '@/lib/sessao'
import { AVISO_VENDA_NAO_ESTORNADA, JanelaCancelarNfce } from '@/apps/caixa/fiscal/N06'
import { PreviaDanfe } from '@/apps/caixa/fiscal/N03'
import { transmitirAgora } from '@/apps/caixa/fiscal/N05'
import { JanelaImportarDav } from '@/apps/caixa/fiscal/N08'
import { Aviso, Botao, Campo, Filtros, FolhaDeBaixo, Icone, Situacao, cx, reais, useTamanho, useTeclas } from '@/ui'
import * as dados from './dados'
import {
  FILTROS,
  acoes,
  chaveCurta,
  chaveEmBlocos,
  contagens,
  cpfMascarado,
  dataHoraLocal,
  filtrar,
  horaLocal,
  numeroNota,
  situacaoDaNota,
  type DetalheNota,
  type Filtro,
  type NotaLista,
} from './regras'

const dataBr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
const valor = (n: number) => reais(n).replace('R$ ', '').replace('R$', '').trim()

export default function Tela() {
  const { sessao, temPermissao } = useSessao()
  const tamanho = useTamanho()
  const celular = tamanho === 'celular'
  const computador = tamanho === 'computador'
  const lojaId = sessao?.loja.id ?? ''
  const hora = useHoraServidor()
  const navegar = useNavigate()
  const [hoje, setHoje] = useState<string | null>(null)
  const [de, setDe] = useState('')
  const [ate, setAte] = useState('')
  const [notas, setNotas] = useState<NotaLista[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const [busca, setBusca] = useState('')
  const [selecionada, setSelecionada] = useState<string | null>(null)
  const [menuDe, setMenuDe] = useState<string | null>(null)
  const [folha, setFolha] = useState(false)
  const [detalhe, setDetalhe] = useState<DetalheNota | null>(null)
  const [mensagem, setMensagem] = useState<{ tom: 'positivo' | 'erro' | 'info'; texto: string } | null>(null)
  const [tentativa, setTentativa] = useState(0)
  const [cancelando, setCancelando] = useState<NotaLista | null>(null)
  const [importando, setImportando] = useState(false)
  /** Nota cujo DANFE está aberto (N03). A lista, os filtros e a seleção continuam aqui, de pé, por baixo. */
  const [danfeDe, setDanfeDe] = useState<string | null>(null)

  useEffect(() => {
    dados
      .hojeNoServidor()
      .then((h) => {
        setHoje(h)
        setDe((v) => v || h)
        setAte((v) => v || h)
      })
      .catch(() => setErro('Sem conexão com o servidor'))
  }, [tentativa])

  useEffect(() => {
    if (!lojaId || !de || !ate) return
    let vivo = true
    setErro(null)
    dados
      .listarNotas(lojaId, de, ate <= de ? de : ate)
      .then((n) => vivo && setNotas(n))
      .catch((e) => vivo && setErro(e instanceof Error ? e.message : 'Não foi possível ler as notas'))
    return () => {
      vivo = false
    }
  }, [lojaId, de, ate, tentativa])

  const visiveis = useMemo(() => filtrar(notas ?? [], filtro, busca), [notas, filtro, busca])
  const conta = useMemo(() => contagens(notas ?? []), [notas])
  const atual = visiveis.find((n) => n.id === selecionada) ?? (celular ? null : visiveis[0]) ?? null

  useEffect(() => {
    if (!atual) return setDetalhe(null)
    let vivo = true
    setDetalhe(null)
    dados
      .detalheNota(atual.id)
      .then((d) => vivo && setDetalhe(d))
      .catch(() => vivo && setDetalhe(null))
    return () => {
      vivo = false
    }
  }, [atual?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const abrirArquivo = useCallback(async (n: NotaLista, tipo: 'xml' | 'danfe') => {
    setMenuDe(null)
    setMensagem(null)
    // A janela abre já no clique (o navegador bloqueia janela aberta depois de uma espera).
    const janela = window.open('', '_blank')
    try {
      const url = await dados.urlArquivo(n.id, tipo)
      if (janela) janela.location.href = url
      else window.location.assign(url)
    } catch (e) {
      janela?.close()
      setMensagem({ tom: 'erro', texto: e instanceof Error ? e.message : 'Arquivo indisponível' })
    }
  }, [])

  const reimprimirDanfe = useCallback((n: NotaLista) => {
    setMenuDe(null)
    setMensagem(null)
    setDanfeDe(n.id)
  }, [])

  const consultar = useCallback(async (n: NotaLista) => {
    setMenuDe(null)
    setMensagem({ tom: 'info', texto: `Consultando a NFC-e ${numeroNota(n.numero)} na SEFAZ…` })
    try {
      const r = await dados.consultarSefaz(n.id)
      setMensagem({ tom: 'positivo', texto: `SEFAZ: ${r.motivo || r.situacao}` })
      setTentativa((t) => t + 1)
    } catch (e) {
      setMensagem({ tom: 'erro', texto: e instanceof Error ? e.message : 'Consulta indisponível' })
    }
  }, [])

  // N05: transmite a nota em contingência agora. A função consulta a chave na SEFAZ antes; a nota autorizada sai da contingência.
  const transmitir = useCallback(async (n: NotaLista) => {
    setMenuDe(null)
    setMensagem({ tom: 'info', texto: `Transmitindo a NFC-e ${numeroNota(n.numero)} à SEFAZ…` })
    const r = await transmitirAgora(n.id)
    if (r.tipo === 'autorizada') setMensagem({ tom: 'positivo', texto: `NFC-e ${numeroNota(n.numero)} autorizada pela SEFAZ` })
    else if (r.tipo === 'encerrada') setMensagem({ tom: 'erro', texto: `A SEFAZ diz que a NFC-e ${numeroNota(n.numero)} está ${r.resposta.situacao}: ${[r.resposta.cstat, r.resposta.motivo].filter(Boolean).join(' · ')}` })
    else if (r.tipo === 'recusada') setMensagem({ tom: 'erro', texto: `A SEFAZ recusou a NFC-e ${numeroNota(n.numero)}: ${[r.resposta.cstat, r.resposta.motivo].filter(Boolean).join(' · ')}. Ela continua em contingência: fale com o contador` })
    else if (r.tipo === 'sem_resposta') setMensagem({ tom: 'info', texto: `A SEFAZ ainda não respondeu: a NFC-e ${numeroNota(n.numero)} continua na fila, dentro do prazo. Tente de novo em alguns minutos` })
    else setMensagem({ tom: 'erro', texto: r.motivo })
    setTentativa((t) => t + 1)
  }, [])

  const cancelar = useCallback((n: NotaLista) => {
    setMenuDe(null)
    setMensagem(null)
    setCancelando(n)
  }, [])

  const mover = (passo: 1 | -1) => {
    if (!visiveis.length) return
    const i = visiveis.findIndex((n) => n.id === atual?.id)
    setSelecionada(visiveis[Math.min(visiveis.length - 1, Math.max(0, (i < 0 ? 0 : i) + passo))].id)
  }
  useTeclas(
    {
      ArrowDown: () => mover(1),
      ArrowUp: () => mover(-1),
      Enter: () => {
        if (atual && acoes(atual).danfe) reimprimirDanfe(atual)
      },
      Esc: () => {
        if (!menuDe) return false
        setMenuDe(null)
      },
    },
    // com o DANFE aberto (N03), as teclas são dele
    { ativo: !danfeDe },
  )

  const series = [...new Set((notas ?? []).map((n) => n.serie))].sort()
  const subtitulo = hoje
    ? `${de === hoje && ate === hoje ? `Hoje, ${dataBr(hoje)}` : `${dataBr(de)} a ${dataBr(ate)}`} · Loja ${sessao?.loja.sigla ?? ''}${series.length ? ` · ${series.length > 1 ? 'séries' : 'série'} ${series.join(' e ')}` : ''}`
    : '…'

  if (danfeDe) return <PreviaDanfe nfceId={danfeDe} aoFechar={() => setDanfeDe(null)} />

  return (
    <div className="flex flex-col gap-4 p-4 tablet:p-5 computador:px-6" data-testid="n04">
      <div className="flex flex-col gap-3 tablet:flex-row tablet:items-start tablet:justify-between">
        <div className="min-w-0">
          <h1 className="text-pagina-celular font-normal text-tinta tablet:text-pagina">Notas emitidas</h1>
          <p className="text-celula text-secundario">{subtitulo}</p>
        </div>
        <div className="flex flex-col gap-2 tablet:flex-row">
          <Campo
            type="search"
            icone="busca"
            aria-label="Buscar nota"
            placeholder={computador ? 'Número, chave, cliente ou produto' : 'Número, chave ou cliente'}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="tablet:w-72"
          />
          <div className="flex items-center gap-2">
            <Campo type="date" aria-label="De" value={de} max={hoje ?? undefined} onChange={(e) => setDe(e.target.value)} mono />
            <span className="text-celula text-secundario">a</span>
            <Campo type="date" aria-label="Até" value={ate} max={hoje ?? undefined} onChange={(e) => setAte(e.target.value)} mono />
          </div>
          {temPermissao('venda.importar_nfce') && (
            <Botao icone="nota" onClick={() => setImportando(true)} className="tablet:shrink-0">
              Importar DAV
            </Botao>
          )}
          {/* N05: a fila olha todas as notas em contingência da loja, de qualquer dia (o prazo de 24 h não respeita o período da lista) */}
          <Botao icone="relogio" onClick={() => navegar('/caixa/nfce/contingencia')} className="tablet:shrink-0">
            Fila de contingência
          </Botao>
        </div>
      </div>

      <Filtros rotulo="Situação" opcoes={FILTROS.map((f) => ({ id: f.id, rotulo: f.rotulo, contagem: conta[f.id] }))} ativo={filtro} aoMudar={(id) => setFiltro(id as Filtro)} />

      {erro && <Aviso tom="erro" titulo={erro} acao={<button type="button" className="text-celula underline" onClick={() => setTentativa((t) => t + 1)}>Tentar de novo</button>} />}
      {mensagem && <Aviso tom={mensagem.tom} titulo={mensagem.texto} />}

      <div className={cx('grid gap-4', !celular && 'grid-cols-[minmax(0,1fr)_minmax(0,440px)] items-start computador:grid-cols-[minmax(0,1fr)_512px]')}>
        <section aria-label="Lista de notas" className="min-w-0 rounded-cartao border border-linha bg-cartao">
          {notas === null && !erro && <p className="px-5 py-8 text-center text-celula text-apagado">Carregando…</p>}
          {notas !== null && visiveis.length === 0 && (
            <p className="px-5 py-8 text-center text-celula text-apagado">{busca ? 'Nenhuma nota com essa busca' : 'Nenhuma NFC-e neste período'}</p>
          )}
          {visiveis.length > 0 &&
            (celular ? (
              <ul className="p-2">
                {visiveis.map((n, i) => (
                  <li key={n.id} className={cx(i > 0 && 'border-t border-linha')}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelecionada(n.id)
                        setFolha(true)
                      }}
                      className="flex w-full items-start justify-between gap-3 rounded-controle px-3 py-3 text-left hover:bg-campo"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-corpo text-tinta">{n.cliente ?? 'Consumidor não identificado'}</span>
                        <span className="block truncate font-mono text-meta text-secundario">
                          {n.serie} · {numeroNota(n.numero)} · {horaLocal(n.dhEmi)} · {chaveCurta(n.chave)}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <span className="font-mono text-corpo text-tinta">{reais(n.total)}</span>
                        <SituacaoDaNota nota={n} hora={hora} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <table className="w-full table-fixed text-celula">
                <thead>
                  <tr className="text-left text-meta text-secundario">
                    <th className="w-28 py-3 pl-4 font-normal">Série · nº</th>
                    <th className="w-16 py-3 font-normal">Hora</th>
                    <th className="py-3 font-normal">Cliente</th>
                    {computador && <th className="w-32 py-3 font-normal">Chave</th>}
                    <th className="w-24 py-3 pr-4 text-right font-normal">Total</th>
                    <th className="w-36 py-3 font-normal">Situação</th>
                    <th className="w-10 py-3"><span className="sr-only">Ações</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((n) => {
                    const marcada = n.id === atual?.id
                    return (
                      <tr
                        key={n.id}
                        aria-selected={marcada}
                        onClick={() => setSelecionada(n.id)}
                        className={cx('relative cursor-pointer border-t border-linha', marcada ? 'selecionado' : 'hover:bg-campo')}
                      >
                        <td className="py-3 pl-4 font-mono text-tinta">{n.serie} · {numeroNota(n.numero)}</td>
                        <td className="py-3 font-mono text-secundario">{horaLocal(n.dhEmi)}</td>
                        <td className="truncate py-3 pr-3 text-tinta">{n.cliente ?? 'Consumidor não identificado'}</td>
                        {computador && <td className="py-3 font-mono text-secundario">{chaveCurta(n.chave)}</td>}
                        <td className="py-3 pr-4 text-right font-mono text-tinta">{valor(n.total)}</td>
                        <td className="whitespace-nowrap py-3"><SituacaoDaNota nota={n} hora={hora} /></td>
                        <td className="relative py-3 pr-2 text-right">
                          <button
                            type="button"
                            aria-label={`Ações da NFC-e ${numeroNota(n.numero)}`}
                            aria-expanded={menuDe === n.id}
                            onClick={(e) => {
                              e.stopPropagation()
                              setSelecionada(n.id)
                              setMenuDe((m) => (m === n.id ? null : n.id))
                            }}
                            className="rounded-controle px-2 text-apagado hover:bg-campo hover:text-tinta"
                          >
                            <Icone nome="pontos" />
                          </button>
                          {menuDe === n.id && <MenuAcoes nota={n} aoDanfe={() => reimprimirDanfe(n)} aoXml={() => void abrirArquivo(n, 'xml')} aoConsultar={() => void consultar(n)} aoTransmitir={() => void transmitir(n)} aoCancelar={() => cancelar(n)} />}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            ))}
        </section>

        {!celular && atual && <PainelDetalhe nota={atual} detalhe={detalhe} />}
      </div>

      <JanelaImportarDav
        aberta={importando}
        aoFechar={() => setImportando(false)}
        aoImportada={({ serie, numero, situacao }) => {
          setMensagem({ tom: 'positivo', texto: `NFC-e ${serie} · ${numeroNota(numero)} ${situacao === 'contingencia' ? 'emitida em contingência' : 'autorizada'}` })
        }}
        aoConcluir={() => setTentativa((t) => t + 1)}
      />

      <JanelaCancelarNfce
        aberta={!!cancelando}
        nota={cancelando && { id: cancelando.id, serie: cancelando.serie, numero: cancelando.numero, total: cancelando.total, cliente: cancelando.cliente, dhEmi: cancelando.dhEmi, protocolo: cancelando.id === atual?.id ? (detalhe?.protocolo ?? null) : null }}
        aoFechar={() => setCancelando(null)}
        aoCancelada={() => {
          setMensagem({ tom: 'positivo', texto: `NFC-e ${numeroNota(cancelando?.numero ?? 0)} cancelada na SEFAZ. ${AVISO_VENDA_NAO_ESTORNADA}` })
          setTentativa((t) => t + 1)
        }}
      />

      {celular && (
        <FolhaDeBaixo aberta={folha && !!atual} aoFechar={() => setFolha(false)} titulo={atual ? `NFC-e ${numeroNota(atual.numero)} · série ${atual.serie}` : ''}>
          {atual && (
            <div className="flex flex-col gap-4">
              <PainelDetalhe nota={atual} detalhe={detalhe} semCartao />
              <AcoesCelular nota={atual} aoDanfe={() => { setFolha(false); reimprimirDanfe(atual) }} aoXml={() => void abrirArquivo(atual, 'xml')} aoConsultar={() => void consultar(atual)} aoTransmitir={() => { setFolha(false); void transmitir(atual) }} aoCancelar={() => { setFolha(false); cancelar(atual) }} />
            </div>
          )}
        </FolhaDeBaixo>
      )}
    </div>
  )
}

/** Situação da nota; em contingência traz, embaixo, o prazo restante (N05) e fica vermelha perto do fim do prazo. */
function SituacaoDaNota({ nota, hora }: { nota: NotaLista; hora: number | null }) {
  const s = situacaoDaNota(nota, hora)
  return (
    <span className="inline-flex flex-col items-start" data-testid="n04-situacao" data-nivel={s.nivel ?? undefined}>
      <Situacao tom={s.tom}>{s.texto}</Situacao>
      {s.prazo && (
        <span className={cx('pl-3.5 text-meta', s.nivel === 'urgente' || s.nivel === 'vencido' ? 'text-erro' : s.nivel === 'atencao' ? 'text-aviso' : 'text-secundario')} data-testid="n04-prazo">
          Prazo {s.prazo}
        </span>
      )}
    </span>
  )
}

function MenuAcoes({ nota, aoDanfe, aoXml, aoConsultar, aoTransmitir, aoCancelar }: { nota: NotaLista; aoDanfe: () => void; aoXml: () => void; aoConsultar: () => void; aoTransmitir: () => void; aoCancelar: () => void }) {
  const a = acoes(nota)
  const primeiro = useRef<HTMLButtonElement>(null)
  useEffect(() => primeiro.current?.focus(), [])
  const item = 'flex h-10 w-full items-center gap-3 rounded-controle px-3 text-left text-corpo disabled:cursor-default disabled:text-apagado enabled:hover:bg-campo'
  return (
    <div role="menu" aria-label="Ações da nota" onClick={(e) => e.stopPropagation()} className="absolute right-2 top-full z-20 w-60 rounded-janela border border-linha bg-cartao p-2 text-left shadow-lg">
      <button ref={primeiro} role="menuitem" type="button" className={cx(item, 'text-tinta')} disabled={!a.danfe} onClick={aoDanfe}>
        <Icone nome="impressora" /> Reimprimir DANFE
      </button>
      <button role="menuitem" type="button" className={cx(item, 'text-tinta')} disabled={!a.xml} onClick={aoXml}>
        <Icone nome="doc" /> Abrir XML
      </button>
      <button role="menuitem" type="button" className={cx(item, 'text-tinta')} disabled={!a.consultar} onClick={aoConsultar}>
        <Icone nome="busca" /> Consultar na SEFAZ
      </button>
      {a.transmitir && (
        <button role="menuitem" type="button" className={cx(item, 'text-tinta')} onClick={aoTransmitir}>
          <Icone nome="upload" /> Transmitir agora
        </button>
      )}
      <button role="menuitem" type="button" className={cx(item, 'text-erro')} disabled={!a.cancelar} onClick={aoCancelar}>
        <Icone nome="fechar" /> Cancelar NFC-e
      </button>
    </div>
  )
}

function AcoesCelular({ nota, aoDanfe, aoXml, aoConsultar, aoTransmitir, aoCancelar }: { nota: NotaLista; aoDanfe: () => void; aoXml: () => void; aoConsultar: () => void; aoTransmitir: () => void; aoCancelar: () => void }) {
  const a = acoes(nota)
  const botao = 'flex h-11 items-center justify-center gap-2 rounded-controle border border-linha bg-cartao text-corpo text-tinta disabled:text-apagado'
  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className={botao} disabled={!a.danfe} onClick={aoDanfe}><Icone nome="impressora" /> DANFE</button>
      <button type="button" className={botao} disabled={!a.xml} onClick={aoXml}><Icone nome="doc" /> XML</button>
      <button type="button" className={botao} disabled={!a.consultar} onClick={aoConsultar}><Icone nome="busca" /> Consultar</button>
      {a.transmitir && <button type="button" className={cx(botao, 'col-span-2')} onClick={aoTransmitir}><Icone nome="upload" /> Transmitir agora</button>}
      <button type="button" className={cx(botao, 'text-erro')} disabled={!a.cancelar} onClick={aoCancelar}><Icone nome="fechar" /> Cancelar</button>
    </div>
  )
}

function PainelDetalhe({ nota, detalhe, semCartao }: { nota: NotaLista; detalhe: DetalheNota | null; semCartao?: boolean }) {
  const hora = useHoraServidor()
  const linha = (rotulo: string, v: string) => (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-secundario">{rotulo}</dt>
      <dd className="text-right font-mono text-tinta">{v}</dd>
    </div>
  )
  const cliente = nota.cliente ?? 'Consumidor não identificado'
  const doc = cpfMascarado(nota.cpf)
  const temTributos = detalhe?.itens.some((i) => i.vCbs != null) ?? false
  return (
    <section aria-label="Detalhe da nota" className={cx('flex min-w-0 flex-col gap-4 text-celula', !semCartao && 'rounded-cartao border border-linha bg-cartao p-5')}>
      {!semCartao && (
        <header className="flex items-start justify-between gap-3">
          <h2 className="text-destaque font-normal text-tinta">NFC-e {numeroNota(nota.numero)} · série {nota.serie}</h2>
          <SituacaoDaNota nota={nota} hora={hora} />
        </header>
      )}
      {semCartao && <SituacaoDaNota nota={nota} hora={hora} />}
      <p className="-mt-2 text-secundario">{doc ? `${cliente} · ${doc.length > 14 ? 'CNPJ' : 'CPF'} ${doc}` : cliente}</p>
      {detalhe?.motivo && nota.situacao !== 'autorizada' && <p className="text-meta text-erro">{detalhe.motivo}</p>}
      <div className="border-t border-linha pt-4">
        <p className="text-meta text-secundario">Chave de acesso</p>
        <p className="break-words font-mono text-tinta" data-testid="n04-chave">{nota.chave ? chaveEmBlocos(nota.chave) : 'Sem chave (nota ainda não montada)'}</p>
      </div>
      <dl className="flex flex-col gap-2">
        {linha('Emissão', dataHoraLocal(nota.dhEmi))}
        {linha('Protocolo', detalhe?.protocolo ?? '—')}
        {detalhe && detalhe.pagamentos.length > 0 && linha('Pagamento', detalhe.pagamentos.map((p) => `${p.forma} ${valor(p.valor)}`).join(' · '))}
        {detalhe?.operador && linha('Operador', [detalhe.operador, detalhe.terminal].filter(Boolean).join(' · '))}
      </dl>
      {detalhe && (
        <div className="border-t border-linha pt-4">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <p className="text-secundario">Itens</p>
            {temTributos && <p className="text-meta text-apagado">CBS e IBS informativos</p>}
          </div>
          <ul className="flex flex-col gap-2">
            {detalhe.itens.map((i) => (
              <li key={i.nItem} className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] gap-x-2">
                <span className="font-mono text-secundario">{String(i.nItem).padStart(3, '0')}</span>
                <span className="truncate text-tinta">{i.descricao}</span>
                <span className="text-right font-mono text-tinta">{valor(i.total)}</span>
                <span />
                <span className="col-span-2 font-mono text-meta text-apagado">
                  {i.quantidade} × {valor(i.precoUnitario)}
                  {i.vCbs != null && ` · CBS ${String(i.pCbs ?? '').replace('.', ',')}% ${valor(i.vCbs)}`}
                  {i.vIbs != null && ` · IBS ${String(i.pIbsUf ?? '').replace('.', ',')}% ${valor(i.vIbs)}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {detalhe && (
        <dl className="flex flex-col gap-2 border-t border-linha pt-4">
          {linha('Valor total', valor(nota.total + detalhe.desconto))}
          {detalhe.desconto > 0 && linha('Desconto', `− ${valor(detalhe.desconto)}`)}
          {detalhe.tributosAprox != null && linha('Tributos aproximados (IBPT)', valor(detalhe.tributosAprox))}
          {linha('Valor pago', valor(nota.total))}
        </dl>
      )}
    </section>
  )
}
