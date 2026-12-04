// H03 Caixas (RT-01), só leitura: caixas do dia escolhido e os abertos (caixas_do_dia), conferência por forma de
// pagamento do caixa clicado (resumo_caixa), comprovante que abre direto a impressão (o mesmo do D22) e desfazer
// divergência no mesmo dia, com permissão. Dia de hoje, "mesmo dia" e horas vêm do servidor, nunca do computador.
// O caixa só fecha pelo DAV: aqui não existe fechar nem abrir.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { montarComprovanteFechamento } from '@/apps/caixa/movimentos/D22/comprovante'
import { configAtual, imprimir } from '@/lib/dispositivos'
import { ErroRpc, type ResumoCaixa } from '@/lib/rpc'
import { autorizacaoCancelada, useAutorizacao, useSessao } from '@/lib/sessao'
import { Aviso, Botao, reais, Situacao, Tabela, useTamanho, type ColunaTabela, type TomSituacao } from '@/ui'
import { CampoDia } from './CampoDia'
import { Conferencia } from './Conferencia'
import { fonteH03, type CaixaDoDia } from './fonte'
import { diaValido, hora, terminal } from './formato'
import { JanelaDesfazer, valorComSinal } from './JanelaDesfazer'
import { conferirComRelatorio, divergenciasAtivas, ROTULO_SITUACAO, situacaoNaLista, somaDoVendido, type SituacaoNaLista } from './regras'

const MINUTO = 60_000
const sem = (n: number) => reais(n, { simbolo: false })
const mensagem = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Erro no servidor. Tente de novo')

const TOM: Record<SituacaoNaLista, TomSituacao> = {
  aberto: 'info',
  fechado: 'apagado',
  fechado_automaticamente: 'apagado',
  divergencia: 'aviso',
  sem_fechamento: 'erro',
}

type TotalRelatorio = { estado: 'ok'; valor: number } | { estado: 'sem_permissao' } | { estado: 'erro' }

interface AvisoTela {
  tom: 'positivo' | 'aviso'
  titulo: string
  texto?: string
}

export default function TelaCaixas() {
  const { sessao, temPermissao } = useSessao()
  const lojaId = sessao?.loja.id ?? ''
  const tamanho = useTamanho()
  const [busca, setBusca] = useSearchParams()
  const aut = useAutorizacao({ lojaId })
  const verRelatorio = temPermissao('relatorios.ver')

  const [hoje, setHoje] = useState<string | null>(null)
  const [erroHoje, setErroHoje] = useState<string | null>(null)
  const [lista, setLista] = useState<CaixaDoDia[] | null>(null)
  const [erroLista, setErroLista] = useState<string | null>(null)
  const [total, setTotal] = useState<TotalRelatorio | null>(null)
  const [selId, setSelId] = useState<string | null>(null)
  const [resumo, setResumo] = useState<ResumoCaixa | null>(null)
  const [erroResumo, setErroResumo] = useState<string | null>(null)
  const [recarga, setRecarga] = useState(0)
  const [fantasia, setFantasia] = useState<string | null>(null)
  const [aviso, setAviso] = useState<AvisoTela | null>(null)
  const [imprimindo, setImprimindo] = useState(false)
  const [erroImpressao, setErroImpressao] = useState<string | null>(null)
  const [janelaDesfazer, setJanelaDesfazer] = useState(false)
  const [desfazendo, setDesfazendo] = useState(false)
  const [erroDesfazer, setErroDesfazer] = useState<string | null>(null)
  const travaImpressao = useRef(false)
  const travaDesfazer = useRef(false)

  // O dia da URL só vale se existe e não é futuro; sem dia na URL é hoje.
  const doUrl = busca.get('data')
  const dia = hoje ? (diaValido(doUrl) && doUrl <= hoje ? doUrl : hoje) : null

  // Hoje do servidor: ao entrar e a cada minuto (passou da meia-noite, "hoje" muda sozinho).
  const lerHoje = useCallback(() => {
    fonteH03()
      .hoje()
      .then((h) => {
        setHoje(h)
        setErroHoje(null)
      })
      .catch((e) => setErroHoje(mensagem(e)))
  }, [])
  useEffect(() => {
    if (lojaId) lerHoje()
  }, [lojaId, lerHoje])

  // Tempo real da loja (venda e caixa) e releitura a cada minuto; várias mudanças seguidas viram uma leitura.
  useEffect(() => {
    if (!lojaId) return
    let espera: ReturnType<typeof setTimeout> | undefined
    const cancelar = fonteH03().assinar(lojaId, () => {
      clearTimeout(espera)
      espera = setTimeout(() => setRecarga((n) => n + 1), 800)
    })
    const relogio = setInterval(() => {
      if (document.visibilityState === 'hidden') return
      lerHoje()
      setRecarga((n) => n + 1)
    }, MINUTO)
    return () => {
      cancelar()
      clearTimeout(espera)
      clearInterval(relogio)
    }
  }, [lojaId, lerHoje])

  useEffect(() => {
    if (!lojaId) return
    let vivo = true
    fonteH03()
      .fantasia(lojaId)
      .then((f) => vivo && setFantasia(f))
      .catch(() => vivo && setFantasia(null))
    return () => {
      vivo = false
    }
  }, [lojaId])

  // Mudou o dia ou a loja: recomeça a lista.
  useEffect(() => {
    setLista(null)
    setErroLista(null)
    setTotal(null)
    setSelId(null)
    setResumo(null)
    setAviso(null)
  }, [lojaId, dia])

  useEffect(() => {
    if (!lojaId || !dia) return
    let vivo = true
    const f = fonteH03()
    const comparar: Promise<TotalRelatorio> = verRelatorio
      ? f
          .totalVendasPorPeriodo(lojaId, dia)
          .then((valor): TotalRelatorio => ({ estado: 'ok', valor }))
          .catch((e): TotalRelatorio => (e instanceof ErroRpc && e.codigo === 'sem_permissao' ? { estado: 'sem_permissao' } : { estado: 'erro' }))
      : Promise.resolve({ estado: 'sem_permissao' })
    Promise.allSettled([f.caixas(lojaId, dia), comparar]).then(([c, t]) => {
      if (!vivo) return
      if (c.status === 'fulfilled') {
        setLista(c.value)
        setErroLista(null)
        setSelId((atual) => (c.value.some((x) => x.id === atual) ? atual : (c.value[0]?.id ?? null)))
        if (t.status === 'fulfilled') setTotal(t.value)
      } else {
        setErroLista(mensagem(c.reason))
      }
    })
    return () => {
      vivo = false
    }
  }, [lojaId, dia, recarga, verRelatorio])

  useEffect(() => {
    if (!selId) {
      setResumo(null)
      return
    }
    let vivo = true
    fonteH03()
      .resumo(selId)
      .then((r) => {
        if (!vivo) return
        setResumo(r)
        setErroResumo(null)
      })
      .catch((e) => vivo && setErroResumo(mensagem(e)))
    return () => {
      vivo = false
    }
  }, [selId, recarga])

  function mudarDia(novo: string) {
    if (!hoje) return
    const q = new URLSearchParams(busca)
    if (novo === hoje) q.delete('data')
    else q.set('data', novo)
    setBusca(q, { replace: true })
  }

  const colunas = useMemo<ColunaTabela<CaixaDoDia>[]>(
    () => [
      { id: 'terminal', titulo: 'Terminal', largura: '96px', principal: true, celula: (c) => terminal(c.terminal) },
      { id: 'operador', titulo: 'Operador', celula: (c) => <span className="block truncate">{c.operador}</span> },
      { id: 'abertura', titulo: 'Abertura', largura: '64px', alinhar: 'direita', mono: true, ocultarNoTablet: true, celula: (c) => hora(c.abertoEm) },
      { id: 'fechamento', titulo: 'Fechamento', largura: '84px', alinhar: 'direita', mono: true, ocultarNoTablet: true, celula: (c) => (c.fechadoEm ? hora(c.fechadoEm) : '—') },
      { id: 'vendido', titulo: 'Vendido', largura: '88px', alinhar: 'direita', mono: true, celula: (c) => sem(c.vendido) },
      { id: 'situacao', titulo: 'Situação', largura: '132px', celula: (c) => <SituacaoDoCaixa c={c} hoje={hoje ?? ''} /> },
    ],
    [hoje],
  )

  const soma = lista ? somaDoVendido(lista) : 0
  const conferencia = lista && total?.estado === 'ok' ? conferirComRelatorio(soma, total.valor) : null
  const resumoDoSelecionado = resumo && resumo.caixa_id === selId ? resumo : null

  async function comprovante() {
    if (!resumoDoSelecionado || travaImpressao.current) return
    travaImpressao.current = true
    setImprimindo(true)
    setErroImpressao(null)
    try {
      // Caixa aberto muda a cada venda: relê para a prévia sair com os valores de agora. O fechado não muda.
      const r = resumoDoSelecionado.fechado_em ? resumoDoSelecionado : await fonteH03().resumo(resumoDoSelecionado.caixa_id)
      const doc = montarComprovanteFechamento(
        r,
        { fantasia: fantasia || 'Smoke House', linha: sessao ? `${sessao.loja.nome} · ${sessao.loja.uf}` : undefined },
        { colunas: configAtual().colunas },
      )
      const saida = await imprimir(doc)
      if (saida.aviso) setAviso({ tom: 'aviso', titulo: saida.aviso })
    } catch (e) {
      setErroImpressao(mensagem(e))
    } finally {
      travaImpressao.current = false
      setImprimindo(false)
    }
  }

  async function confirmarDesfazer(d: ResumoCaixa['divergencias'][number], motivo: string) {
    if (!resumoDoSelecionado || travaDesfazer.current) return
    travaDesfazer.current = true
    setDesfazendo(true)
    setErroDesfazer(null)
    const f = fonteH03()
    const caixaId = resumoDoSelecionado.caixa_id
    const concluir = (ja: boolean) => {
      setJanelaDesfazer(false)
      setAviso(
        ja
          ? { tom: 'aviso', titulo: `A divergência em ${d.forma} já tinha sido desfeita` }
          : { tom: 'positivo', titulo: `Divergência em ${d.forma} desfeita`, texto: 'O caixa voltou a mostrar o valor do sistema nessa forma' },
      )
      setRecarga((n) => n + 1)
    }
    try {
      await aut.executar('caixa.desfazer_divergencia', `Desfazer divergência em ${d.forma} (${valorComSinal(d.diferenca)}) do caixa de ${resumoDoSelecionado.caixa_de}`, (token) =>
        f.desfazer({ divergenciaId: d.id, motivo: motivo || undefined, token }),
      )
      concluir(false)
    } catch (e) {
      if (autorizacaoCancelada(e)) return
      // Resposta perdida ou divergência que já não está lá: relê o banco antes de afirmar qualquer coisa.
      if (e instanceof ErroRpc && ['sem_conexao', 'erro_servidor', 'divergencia_inexistente'].includes(e.codigo)) {
        const r = await f.resumo(caixaId).catch(() => null)
        if (r && !r.divergencias.some((x) => x.id === d.id)) return concluir(e.codigo === 'divergencia_inexistente')
        if (!r) {
          setErroDesfazer('Não deu para confirmar se a divergência foi desfeita. Confira o caixa e tente de novo')
          return
        }
      }
      setErroDesfazer(mensagem(e))
    } finally {
      travaDesfazer.current = false
      setDesfazendo(false)
    }
  }

  const visiveis = colunas.filter((c) => (tamanho === 'tablet' ? !c.ocultarNoTablet : true))
  const grade = visiveis.map((c) => c.largura ?? 'minmax(0,1fr)').join(' ')
  const iVendido = visiveis.findIndex((c) => c.id === 'vendido')

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-4 tablet:flex-row tablet:items-start tablet:justify-between">
        <div>
          <h1 className="text-pagina-celular font-normal text-tinta tablet:text-pagina">Caixas</h1>
          <p className="mt-1 text-celula text-secundario">Caixas do dia e os abertos · só leitura</p>
        </div>
        {dia && hoje && <CampoDia valor={dia} maximo={hoje} aoMudar={mudarDia} />}
      </header>

      {(erroHoje && !hoje) && (
        <Aviso tom="erro" titulo="Não foi possível saber a data do servidor" acao={<Botao tamanho="compacto" onClick={lerHoje}>Tentar de novo</Botao>}>
          {erroHoje}
        </Aviso>
      )}
      {erroLista && (
        <Aviso tom={lista ? 'aviso' : 'erro'} titulo={lista ? 'Não deu para atualizar os caixas' : 'Não foi possível carregar os caixas'} acao={<Botao tamanho="compacto" onClick={() => setRecarga((n) => n + 1)}>Tentar de novo</Botao>}>
          {erroLista}
        </Aviso>
      )}
      {aviso && (
        <Aviso tom={aviso.tom} titulo={aviso.titulo}>
          {aviso.texto}
        </Aviso>
      )}
      {erroImpressao && (
        <Aviso tom="erro" titulo={erroImpressao} acao={<Botao tamanho="compacto" onClick={() => void comprovante()}>Imprimir de novo</Botao>} />
      )}

      {!lista ? (
        !erroLista &&
        !erroHoje && (
          <p className="text-celula text-apagado" aria-busy="true">
            Carregando
          </p>
        )
      ) : (
        <div className="grid items-start gap-4 tablet:grid-cols-[minmax(0,1fr)_420px] computador:grid-cols-[minmax(0,1fr)_472px]">
          <div className="flex min-w-0 flex-col">
            <Tabela
              rotulo="Caixas do dia"
              colunas={colunas}
              linhas={lista}
              chave={(c) => c.id}
              selecionada={selId}
              aoSelecionar={(k) => {
                if (k !== selId) {
                  setSelId(k)
                  setAviso(null)
                  setErroImpressao(null)
                }
              }}
              cartao={(c) => ({
                titulo: `${terminal(c.terminal)} · ${c.operador}`,
                sub: c.fechadoEm ? `${hora(c.abertoEm)} às ${hora(c.fechadoEm)}` : `aberto às ${hora(c.abertoEm)}`,
                direita: reais(c.vendido),
                direitaSub: <SituacaoDoCaixa c={c} hoje={hoje ?? ''} />,
              })}
              vazio="Nenhum caixa neste dia"
            />

            {lista.length > 0 && (
              <div className="px-4 pt-3 tablet:px-[17px]">
                {tamanho === 'celular' ? (
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-celula text-secundario">Total do dia</span>
                    <span className="font-mono text-corpo text-tinta">{reais(soma)}</span>
                  </div>
                ) : (
                  <div className="grid items-baseline gap-x-3" style={{ gridTemplateColumns: grade }}>
                    <span className="text-celula text-secundario" style={{ gridColumn: `1 / span ${iVendido}` }}>
                      Total do dia
                    </span>
                    <span className="text-right font-mono text-corpo text-tinta">{sem(soma)}</span>
                  </div>
                )}
                {conferencia?.estado === 'igual' && <p className="mt-1 text-meta text-apagado">Soma igual ao relatório Vendas por período</p>}
                {total?.estado === 'erro' && <p className="mt-1 text-meta text-apagado">Não foi possível conferir com o relatório Vendas por período</p>}
              </div>
            )}
            {conferencia?.estado === 'difere' && (
              <Aviso tom="aviso" titulo="A soma não bate com o relatório Vendas por período" className="mt-3">
                Relatório {reais(conferencia.relatorio)} · diferença {valorComSinal(conferencia.diferenca)}
              </Aviso>
            )}
          </div>

          <div className="min-w-0">
            {selId &&
              (resumoDoSelecionado ? (
                <Conferencia
                  resumo={resumoDoSelecionado}
                  hoje={hoje ?? ''}
                  imprimindo={imprimindo}
                  aoComprovante={() => void comprovante()}
                  aoDesfazer={() => {
                    setErroDesfazer(null)
                    setJanelaDesfazer(true)
                  }}
                />
              ) : erroResumo ? (
                <Aviso tom="erro" titulo="Não foi possível carregar o caixa" acao={<Botao tamanho="compacto" onClick={() => setRecarga((n) => n + 1)}>Tentar de novo</Botao>}>
                  {erroResumo}
                </Aviso>
              ) : (
                <p className="text-celula text-apagado" aria-busy="true">
                  Carregando o caixa
                </p>
              ))}
          </div>
        </div>
      )}

      {janelaDesfazer && resumoDoSelecionado && hoje && (
        <JanelaDesfazer
          divergencias={divergenciasAtivas(resumoDoSelecionado)}
          hoje={hoje}
          aoFechar={() => setJanelaDesfazer(false)}
          aoConfirmar={(d, motivo) => void confirmarDesfazer(d, motivo)}
          desfazendo={desfazendo}
          erro={erroDesfazer}
        />
      )}
      {aut.janela}
    </div>
  )
}

function SituacaoDoCaixa({ c, hoje }: { c: CaixaDoDia; hoje: string }) {
  const s = situacaoNaLista(c, hoje)
  return <Situacao tom={TOM[s]}>{ROTULO_SITUACAO[s]}</Situacao>
}
