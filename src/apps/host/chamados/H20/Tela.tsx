// H20 Chamados (RT-05). Cada usuário vê só os chamados dele. Abertos: quadro (Aberto e Em andamento) ou lista, com
// busca e filtro por categoria. Concluídos: período, indicadores, gráfico, lista paginada e relatório.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useSessao } from '@/lib/sessao'
import { Aviso, Botao, Campo, Filtros, Janela, Abas, Situacao, Tabela, cx, useTamanho, type TomSituacao } from '@/ui'
import { Concluidos } from './Concluidos'
import { Detalhe } from './Detalhe'
import { fonteH20 } from './fonte'
import { JanelaNovoChamado } from './JanelaNovoChamado'
import { JanelaRelatorio } from './JanelaRelatorio'
import {
  COLUNAS,
  contagemPorCategoria,
  dataNaLoja,
  filtrar,
  maisNovoPrimeiro,
  NOME_SITUACAO,
  periodoPadrao,
  quando,
  type Chamado,
  type Periodo,
  type SituacaoChamado,
} from './regras'

type Mensagem = { tom: 'positivo' | 'erro'; titulo: string; texto?: string }
const TOM: Record<SituacaoChamado, TomSituacao> = { aberto: 'info', em_andamento: 'aviso', concluido: 'positivo' }

export default function TelaChamados() {
  const { sessao } = useSessao()
  const tamanho = useTamanho()
  const [abertos, setAbertos] = useState<Chamado[] | null>(null)
  const [concluidos, setConcluidos] = useState<Chamado[] | null>(null)
  const [agora, setAgora] = useState<string>(sessao?.agoraServidor ?? '')
  const [periodo, setPeriodo] = useState<Periodo | null>(null)
  const [carregandoConcl, setCarregandoConcl] = useState(false)
  const [erroCarga, setErroCarga] = useState<string | null>(null)
  const [aba, setAba] = useState<'abertos' | 'concluidos'>('abertos')
  const [visao, setVisao] = useState<'quadro' | 'lista'>('quadro')
  const [busca, setBusca] = useState('')
  const [categoria, setCategoria] = useState('todas')
  const [selecionado, setSelecionado] = useState<string | null>(null)
  const [aberto, setAberto] = useState<Chamado | null>(null)
  const [novo, setNovo] = useState(false)
  const [relatorio, setRelatorio] = useState(false)
  const [mensagem, setMensagem] = useState<Mensagem | null>(null)

  const hoje = dataNaLoja(agora)
  // Cada leitura de concluídos ganha um número: resposta atrasada de um período anterior é ignorada.
  const sequencia = useRef(0)
  const periodoAtual = useRef<Periodo | null>(null)

  const recarregarAbertos = useCallback(async () => {
    const [a, hora] = await Promise.all([fonteH20().abertos(), fonteH20().agora()])
    setAbertos(a.sort(maisNovoPrimeiro))
    setAgora(hora)
  }, [])

  const carregarConcluidos = useCallback(async (p: Periodo) => {
    const n = ++sequencia.current
    setCarregandoConcl(true)
    try {
      const lista = (await fonteH20().concluidos(p.de, p.ate)).sort(maisNovoPrimeiro)
      if (n === sequencia.current) setConcluidos(lista)
    } catch (e) {
      if (n === sequencia.current) throw e
    } finally {
      // Só a leitura mais nova mexe no "carregando" e no erro; as antigas morrem em silêncio.
      if (n === sequencia.current) setCarregandoConcl(false)
    }
  }, [])

  const carregar = useCallback(async () => {
    try {
      setErroCarga(null)
      const hora = await fonteH20().agora()
      const p = periodoPadrao(dataNaLoja(hora))
      const n = ++sequencia.current
      setAgora(hora)
      setPeriodo(p)
      periodoAtual.current = p
      const [a, c] = await Promise.all([fonteH20().abertos(), fonteH20().concluidos(p.de, p.ate)])
      setAbertos(a.sort(maisNovoPrimeiro))
      if (n === sequencia.current) setConcluidos(c.sort(maisNovoPrimeiro))
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : 'Erro no servidor')
    }
  }, [])

  useEffect(() => {
    void carregar()
  }, [carregar])

  // Chamado novo de outra pessoa: ao voltar para esta aba do navegador, relê a lista.
  useEffect(() => {
    const ao = () => {
      if (document.visibilityState === 'visible') void recarregarAbertos().catch(() => undefined)
    }
    document.addEventListener('visibilitychange', ao)
    return () => document.removeEventListener('visibilitychange', ao)
  }, [recarregarAbertos])

  const visiveis = useMemo(() => (abertos ? filtrar(abertos, busca, categoria) : []), [abertos, busca, categoria])
  const categorias = useMemo(() => contagemPorCategoria(abertos ?? []), [abertos])
  const porColuna = (s: SituacaoChamado) => visiveis.filter((c) => c.situacao === s)
  const computador = tamanho === 'computador'

  // No computador o painel da direita mostra o selecionado, ou o primeiro da lista.
  const ordemVisivel = useMemo(() => COLUNAS.flatMap((c) => porColuna(c.id)), [visiveis]) // eslint-disable-line react-hooks/exhaustive-deps
  const painel = computador && aba === 'abertos' ? (visiveis.find((c) => c.id === selecionado) ?? ordemVisivel[0] ?? null) : null

  async function atualizar(c: Chamado, situacao: SituacaoChamado, resposta: string | null): Promise<string | void> {
    try {
      await fonteH20().atualizar(c.id, situacao, resposta)
      await recarregarAbertos()
      if (situacao === 'concluido') {
        if (periodoAtual.current) await carregarConcluidos(periodoAtual.current)
        setAberto(null)
        setSelecionado(null)
        setMensagem({ tom: 'positivo', titulo: 'Chamado concluído' })
      } else {
        setAberto((a) => (a && a.id === c.id ? null : a))
        setMensagem({ tom: 'positivo', titulo: situacao === 'em_andamento' ? 'Chamado em andamento' : 'Chamado atualizado' })
      }
    } catch (e) {
      return e instanceof Error ? e.message : 'Erro no servidor'
    }
  }

  function abrirChamado(c: Chamado) {
    setSelecionado(c.id)
    if (!computador) setAberto(c)
  }

  async function aoCriar() {
    setNovo(false)
    setMensagem({ tom: 'positivo', titulo: 'Chamado aberto' })
    try {
      await recarregarAbertos()
    } catch {
      setMensagem({ tom: 'erro', titulo: 'O chamado foi aberto, mas a lista não atualizou', texto: 'Abra a tela de novo' })
    }
  }

  const nomeUsuario = sessao?.usuario.nome ?? ''
  const sub = nomeUsuario ? `Só os chamados de ${nomeUsuario}` : ''

  if (!abertos || !concluidos || !periodo) {
    return (
      <div className="flex flex-col gap-5">
        <Cabecalho sub={sub} />
        {erroCarga ? (
          <Aviso tom="erro" titulo="Não foi possível carregar os chamados" acao={<Botao tamanho="compacto" onClick={() => void carregar()}>Tentar de novo</Botao>}>
            {erroCarga}
          </Aviso>
        ) : (
          <p className="text-celula text-apagado" aria-busy="true">
            Carregando
          </p>
        )}
      </div>
    )
  }

  const cartao = (c: Chamado) => (
    <CartaoChamado key={c.id} c={c} agora={agora} marcado={painel?.id === c.id || (!computador && selecionado === c.id)} aoClicar={() => abrirChamado(c)} compacto={tamanho === 'celular'} />
  )

  return (
    <div className="flex flex-col gap-5">
      <Cabecalho
        sub={sub}
        direita={
          <Botao variante="principal" icone="mais" onClick={() => setNovo(true)} className="max-tablet:w-full">
            Novo chamado
          </Botao>
        }
      />

      {mensagem && (
        <Aviso tom={mensagem.tom} titulo={mensagem.titulo} acao={<Botao tamanho="compacto" variante="fantasma" onClick={() => setMensagem(null)}>Fechar</Botao>}>
          {mensagem.texto}
        </Aviso>
      )}

      <Abas
        rotulo="Chamados"
        className="self-start max-tablet:self-stretch"
        itens={[
          { id: 'abertos', rotulo: 'Abertos', contagem: abertos.length },
          { id: 'concluidos', rotulo: 'Concluídos', contagem: concluidos.length },
        ]}
        ativa={aba}
        aoMudar={(id) => setAba(id as 'abertos' | 'concluidos')}
      />

      {aba === 'abertos' ? (
        <>
          <div className="flex flex-col gap-3 tablet:flex-row tablet:items-center">
            <Campo aria-label="Buscar chamado" placeholder="Buscar chamado" icone="busca" value={busca} onChange={(e) => setBusca(e.target.value)} className="tablet:w-56 computador:w-72" autoComplete="off" />
            <Filtros rotulo="Filtrar por categoria" opcoes={categorias} ativo={categorias.some((c) => c.id === categoria) ? categoria : 'todas'} aoMudar={setCategoria} className="min-w-0 flex-1" />
            {tamanho !== 'celular' && <Segmentado valor={visao} aoMudar={setVisao} />}
          </div>

          <div className={cx('grid gap-4', computador && 'grid-cols-[minmax(0,1fr)_380px] items-start')}>
            <div className="min-w-0">
              {visiveis.length === 0 && (
                <p className="rounded-cartao border border-linha bg-cartao px-5 py-8 text-center text-celula text-apagado">
                  {abertos.length === 0 ? 'Nenhum chamado aberto' : 'Nenhum chamado com esse filtro'}
                </p>
              )}
              {visiveis.length > 0 && (visao === 'quadro' || tamanho === 'celular') && (
                <div className="grid gap-4 tablet:grid-cols-2">
                  {COLUNAS.map((col) => {
                    const lista = porColuna(col.id)
                    return (
                      <section key={col.id} aria-label={col.rotulo} className="flex min-w-0 flex-col gap-2">
                        <h2 className="flex items-center gap-2 px-1 text-corpo tablet:hidden">
                          <Situacao tom={TOM[col.id]}>{col.rotulo}</Situacao>
                          <span className="font-mono text-meta text-apagado">{lista.length}</span>
                        </h2>
                        <div className={cx('flex flex-col gap-2 rounded-cartao tablet:min-h-80 tablet:bg-faixa tablet:p-2', 'max-tablet:overflow-hidden max-tablet:border max-tablet:border-linha max-tablet:bg-cartao')}>
                          <h2 className="hidden items-center gap-2 px-2 pb-1 pt-2 text-corpo tablet:flex">
                            <Situacao tom={TOM[col.id]}>{col.rotulo}</Situacao>
                            <span className="font-mono text-meta text-apagado">{lista.length}</span>
                          </h2>
                          {lista.length === 0 ? <p className="px-2 py-4 text-celula text-apagado">Nenhum chamado</p> : lista.map(cartao)}
                        </div>
                      </section>
                    )
                  })}
                </div>
              )}
              {visiveis.length > 0 && visao === 'lista' && tamanho !== 'celular' && (
                <Tabela
                  rotulo="Chamados abertos"
                  colunas={[
                    { id: 'categoria', titulo: 'Categoria', celula: (c) => c.categoria, largura: '100px' },
                    { id: 'titulo', titulo: 'Assunto', celula: (c) => c.titulo, principal: true, largura: 'minmax(0,2fr)' },
                    { id: 'de', titulo: 'De para', celula: (c) => `${c.aberto_por} para ${c.para}`, largura: 'minmax(0,1fr)', ocultarNoTablet: true },
                    { id: 'quando', titulo: 'Quando', celula: (c) => quando(c.criado_em, agora), mono: true, largura: '120px' },
                    { id: 'situacao', titulo: 'Situação', celula: (c) => <Situacao tom={TOM[c.situacao]}>{NOME_SITUACAO[c.situacao]}</Situacao>, largura: '140px' },
                  ]}
                  linhas={visiveis}
                  chave={(c) => c.id}
                  selecionada={painel?.id ?? selecionado}
                  aoSelecionar={(chave, c) => {
                    setSelecionado(chave)
                    if (!computador) setAberto(c)
                  }}
                  aoAbrir={(c) => setAberto(c)}
                />
              )}
            </div>
            {computador && (
              <aside aria-label="Detalhe do chamado" className="sticky top-4 flex min-h-[420px] min-w-0 flex-col rounded-cartao border border-linha bg-cartao p-5">
                {painel ? <Detalhe key={painel.id + painel.situacao} chamado={painel} aoAtualizar={(s, r) => atualizar(painel, s, r)} /> : <p className="my-auto text-center text-celula text-apagado">Escolha um chamado para ver os detalhes</p>}
              </aside>
            )}
          </div>
        </>
      ) : (
        <Concluidos
          lista={concluidos}
          periodo={periodo}
          hoje={hoje}
          agora={agora}
          carregando={carregandoConcl}
          aoMudarPeriodo={(p) => {
            setPeriodo(p)
            periodoAtual.current = p
            void carregarConcluidos(p).catch((e) => setMensagem({ tom: 'erro', titulo: 'Não foi possível carregar os concluídos', texto: e instanceof Error ? e.message : undefined }))
          }}
          aoAbrir={(c) => setAberto(c)}
          aoRelatorio={() => setRelatorio(true)}
        />
      )}

      {aberto && (
        <Janela aberta titulo="Chamado" aoFechar={() => setAberto(null)} largura={520}>
          <Detalhe chamado={aberto} aoAtualizar={(s, r) => atualizar(aberto, s, r)} />
        </Janela>
      )}
      {novo && <JanelaNovoChamado aoCriar={() => void aoCriar()} aoFechar={() => setNovo(false)} />}
      {relatorio && sessao && (
        <JanelaRelatorio dados={{ loja: sessao.loja.sigla, usuario: nomeUsuario, periodo, emitidoEm: agora, chamados: concluidos }} aoFechar={() => setRelatorio(false)} />
      )}
    </div>
  )
}

function Cabecalho({ sub, direita }: { sub: string; direita?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 tablet:flex-row tablet:items-start tablet:justify-between">
      <div>
        <h1 className="text-pagina-celular font-medium tablet:text-pagina">Chamados</h1>
        <p className="mt-1 text-celula text-secundario">{sub}</p>
      </div>
      {direita}
    </div>
  )
}

function CartaoChamado({ c, agora, marcado, aoClicar, compacto }: { c: Chamado; agora: string; marcado: boolean; aoClicar: () => void; compacto: boolean }) {
  const de = `${c.aberto_por} para ${c.para}`
  if (compacto) {
    return (
      <button
        type="button"
        onClick={aoClicar}
        aria-label={c.titulo}
        className={cx('flex w-full flex-col gap-1 border-b border-linha px-4 py-3 text-left last:border-b-0', marcado && 'selecionado')}
      >
        <span className="text-corpo">{c.titulo}</span>
        <span className="flex items-baseline justify-between gap-3 text-meta text-secundario">
          <span className="min-w-0 truncate">
            {de} · {quando(c.criado_em, agora)}
          </span>
          <span className="shrink-0 text-apagado">{c.categoria}</span>
        </span>
      </button>
    )
  }
  return (
    <button
      type="button"
      onClick={aoClicar}
      aria-label={c.titulo}
      className={cx('flex w-full flex-col gap-1.5 rounded-controle bg-cartao px-3.5 py-3 text-left transition-colors duration-150 ease-padrao hover:bg-campo', marcado && 'selecionado')}
    >
      <span className="flex items-baseline justify-between gap-3 text-meta text-apagado">
        <span>{c.categoria}</span>
        <span className="font-mono">{quando(c.criado_em, agora)}</span>
      </span>
      <span className="text-corpo">{c.titulo}</span>
      <span className="text-meta text-secundario">{de}</span>
    </button>
  )
}

function Segmentado({ valor, aoMudar }: { valor: 'quadro' | 'lista'; aoMudar: (v: 'quadro' | 'lista') => void }) {
  return (
    <div role="radiogroup" aria-label="Como mostrar" className="flex shrink-0 gap-1 rounded-controle bg-campo p-1">
      {(['quadro', 'lista'] as const).map((v) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={valor === v}
          onClick={() => aoMudar(v)}
          className={cx('h-8 min-w-20 rounded-tecla px-4 text-celula transition-colors duration-150 ease-padrao', valor === v ? 'bg-cartao font-medium text-tinta shadow-sm' : 'text-secundario hover:text-tinta')}
        >
          {v === 'quadro' ? 'Quadro' : 'Lista'}
        </button>
      ))}
    </div>
  )
}
