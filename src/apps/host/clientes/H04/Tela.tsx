// H04 · Clientes (/host/clientes) · CL-04. Quadros (ativos, novos no mês, recorrentes, vendas identificadas hoje),
// filtros com contagem, busca em linha própria, tabela e ficha ao lado (folha no celular).
// Etiquetas, contagens e quadros são calculados no servidor; as regras das etiquetas se editam aqui.
// Filtro, busca e cliente escolhido ficam no endereço, para a volta da edição trazer tudo como estava.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { HistoricoCliente } from '@/apps/caixa/clientes/D15'
import { useSessao } from '@/lib/sessao'
import { Aviso, Botao, Campo, Filtros, FolhaDeBaixo, Quadro, Situacao, Tabela, cx, numero, reais, useTamanho, useTeclas, type ColunaTabela } from '@/ui'
import { dataDoServidor, cidadeUF } from '@/apps/caixa/clientes/D15/formato'
import { telefoneFormatado } from '@/apps/caixa/clientes/D13/formato'
import type { FichaCliente } from '@/lib/rpc'
import { carregarFicha, carregarPagina, carregarResumo, TAMANHO_PAGINA, type Resumo } from './dados'
import { FichaLateral } from './FichaLateral'
import { lerRegrasEtiquetas } from './leituras'
import { RegistroExclusoes } from './RegistroExclusoes'
import { RegrasEtiquetasJanela } from './RegrasEtiquetas'
import {
  CAMINHO_NOVO,
  caminhoEditar,
  ehFiltro,
  FILTROS,
  primeiroDiaDoMes,
  REGRAS_PADRAO,
  rotuloFiltro,
  situacaoDoCliente,
  textoCadastrados,
  type FiltroCliente,
  type LinhaCliente,
  type RegrasEtiquetas,
} from './regras'

const ESPERA_BUSCA = 250
const valores = (n: number) => reais(n, { simbolo: false })
const textoErro = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Erro no servidor. Tente de novo')

export default function TelaClientes() {
  const { sessao, temPermissao } = useSessao()
  const lojaId = sessao?.loja.id ?? null
  const tamanho = useTamanho()
  const celular = tamanho === 'celular'
  const navegar = useNavigate()
  const [params, setParams] = useSearchParams()
  const filtro: FiltroCliente = ehFiltro(params.get('f')) ? (params.get('f') as FiltroCliente) : 'todos'
  const buscaEndereco = params.get('q') ?? ''
  const [busca, setBusca] = useState(buscaEndereco)
  const [buscaFeita, setBuscaFeita] = useState(buscaEndereco.trim())

  const [resumo, setResumo] = useState<Resumo | null>(null)
  const [regras, setRegras] = useState<RegrasEtiquetas>(REGRAS_PADRAO)
  const [linhas, setLinhas] = useState<LinhaCliente[] | null>(null)
  const [temMais, setTemMais] = useState(false)
  const [carregandoMais, setCarregandoMais] = useState(false)
  const [fichas, setFichas] = useState<Record<string, FichaCliente>>({})
  const [erroFicha, setErroFicha] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [recarga, setRecarga] = useState(0)
  const [historico, setHistorico] = useState(false)
  const [regrasAberta, setRegrasAberta] = useState(false)
  const [registro, setRegistro] = useState(false)
  const [folha, setFolha] = useState(false)
  const pedido = useRef(0)

  const mudarParams = useCallback(
    (mudar: (p: URLSearchParams) => void) =>
      setParams(
        (p) => {
          const n = new URLSearchParams(p)
          mudar(n)
          return n
        },
        { replace: true },
      ),
    [setParams],
  )

  // Quadros, contagens, hora do servidor e as regras que dão nome aos filtros.
  useEffect(() => {
    if (!lojaId) return
    let vivo = true
    carregarResumo(lojaId)
      .then((r) => vivo && setResumo(r))
      .catch((e) => vivo && setErro(textoErro(e)))
    lerRegrasEtiquetas()
      .then((r) => vivo && setRegras(r))
      .catch(() => undefined) // sem a leitura, ficam os valores da especificação
    return () => {
      vivo = false
    }
  }, [lojaId, recarga])

  // A busca espera a pessoa parar de digitar.
  useEffect(() => {
    const t = setTimeout(() => setBuscaFeita(busca.trim()), ESPERA_BUSCA)
    return () => clearTimeout(t)
  }, [busca])

  useEffect(() => {
    mudarParams((n) => (buscaFeita ? n.set('q', buscaFeita) : n.delete('q')))
  }, [buscaFeita, mudarParams])

  // Primeira página do filtro e da busca; a resposta velha não sobrescreve a nova.
  useEffect(() => {
    const meu = ++pedido.current
    setErro(null)
    carregarPagina(filtro, buscaFeita, 0)
      .then((l) => {
        if (meu !== pedido.current) return
        setLinhas(l)
        setTemMais(l.length >= TAMANHO_PAGINA)
      })
      .catch((e) => meu === pedido.current && setErro(textoErro(e)))
  }, [filtro, buscaFeita, recarga])

  async function mostrarMais() {
    if (!linhas || carregandoMais) return
    const meu = pedido.current
    setCarregandoMais(true)
    try {
      const mais = await carregarPagina(filtro, buscaFeita, linhas.length)
      if (meu !== pedido.current) return
      setLinhas((a) => [...(a ?? []), ...mais])
      setTemMais(mais.length >= TAMANHO_PAGINA)
    } catch (e) {
      setErro(textoErro(e))
    } finally {
      setCarregandoMais(false)
    }
  }

  const lista = linhas ?? []
  const escolhidoEndereco = params.get('c')
  const escolhido = lista.some((l) => l.id === escolhidoEndereco) ? escolhidoEndereco : (lista[0]?.id ?? null)
  const ficha = escolhido ? fichas[escolhido] : undefined

  // Ficha do cliente escolhido (guardada até recarregar a tela).
  useEffect(() => {
    setErroFicha(null)
    if (!escolhido || fichas[escolhido]) return
    let vivo = true
    const t = setTimeout(() => {
      carregarFicha(escolhido)
        .then((f) => vivo && setFichas((a) => ({ ...a, [escolhido]: f })))
        .catch((e) => vivo && setErroFicha(textoErro(e)))
    }, 60)
    return () => {
      vivo = false
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [escolhido, recarga])

  const escolher = (id: string) => mudarParams((n) => n.set('c', id))
  const editar = (id: string) => navegar(caminhoEditar(id))
  const podeEditar = temPermissao('clientes.editar')
  const abrirHistorico = () => {
    if (escolhido) setHistorico(true)
  }
  useTeclas({ F4: abrirHistorico })

  const mudarFiltro = (id: string) =>
    mudarParams((n) => {
      if (id === 'todos') n.delete('f')
      else n.set('f', id)
    })

  const opcoes = FILTROS.map((f) => ({ id: f, rotulo: rotuloFiltro(f, regras), contagem: resumo?.contagens[f] }))
  const nomeEscolhido = lista.find((l) => l.id === escolhido)?.nome

  const colunas: ColunaTabela<LinhaCliente>[] = [
    {
      id: 'cliente',
      titulo: 'Cliente',
      principal: true,
      largura: 'minmax(180px,2.4fr)',
      celula: (l) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate">{l.nome}</span>
          {(l.cidade || l.uf) && <span className="truncate text-meta text-apagado">{cidadeUF(l)}</span>}
        </span>
      ),
    },
    { id: 'telefone', titulo: 'Telefone', mono: true, largura: 'minmax(124px,1fr)', ocultarNoTablet: true, celula: (l) => telefoneFormatado(l.telefone) || '—' },
    { id: 'ultima', titulo: 'Última compra', mono: true, largura: 'minmax(112px,1fr)', ocultarNoTablet: true, celula: (l) => (l.ultima_compra ? dataDoServidor(l.ultima_compra) : '—') },
    { id: 'compras', titulo: 'Compras', alinhar: 'direita', mono: true, largura: 'minmax(72px,0.6fr)', ocultarNoTablet: true, celula: (l) => numero(l.compras) },
    { id: 'total', titulo: 'Total gasto', alinhar: 'direita', mono: true, largura: 'minmax(104px,1fr)', celula: (l) => valores(l.total_gasto) },
    {
      id: 'situacao',
      titulo: 'Situação',
      largura: 'minmax(120px,1fr)',
      celula: (l) => {
        const s = situacaoDoCliente(l)
        return s ? <Situacao tom={s.tom}>{s.rotulo}</Situacao> : <span className="text-apagado">—</span>
      },
    },
  ]

  const cartao = (l: LinhaCliente) => {
    const s = situacaoDoCliente(l)
    return {
      titulo: l.nome,
      sub: [cidadeUF(l) !== '—' ? cidadeUF(l) : null, telefoneFormatado(l.telefone) || null].filter(Boolean).join(' · '),
      direita: reais(l.total_gasto),
      direitaSub: s ? <Situacao tom={s.tom}>{s.rotulo}</Situacao> : undefined,
    }
  }

  const q = resumo?.quadros
  const desde = primeiroDiaDoMes(resumo?.agora ?? null)
  const loja = sessao?.loja.sigla ? `Loja ${sessao.loja.sigla}` : ''
  const carregando = !linhas && !erro
  const pctIdentificadas = q?.vendas_hoje ? Math.round((q.vendas_identificadas_hoje / q.vendas_hoje) * 100) : null

  const painel = (
    <FichaLateral
      ficha={ficha ?? null}
      erro={erroFicha}
      carregando={!!escolhido && !ficha && !erroFicha}
      aoHistorico={abrirHistorico}
      aoEditar={() => escolhido && editar(escolhido)}
      podeEditar={podeEditar}
      className={celular ? 'border-0 p-0' : 'tablet:sticky tablet:top-4'}
    />
  )

  return (
    <div className="flex flex-col gap-5" aria-busy={carregando}>
      <div className="flex flex-col gap-3 tablet:flex-row tablet:items-start tablet:justify-between">
        <div className="min-w-0">
          <h1 className="text-pagina-celular font-normal text-tinta tablet:text-pagina">Clientes</h1>
          <p className="text-celula text-secundario">{[resumo ? textoCadastrados(resumo.contagens.todos) : null, loja].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Botao onClick={() => setRegrasAberta(true)}>Regras das etiquetas</Botao>
          {podeEditar && (
            <Botao variante="principal" icone="mais" onClick={() => navegar(CAMINHO_NOVO)}>
              Novo cliente
            </Botao>
          )}
        </div>
      </div>

      {erro && (
        <Aviso
          tom="erro"
          titulo="Não foi possível carregar os clientes"
          acao={
            <Botao tamanho="compacto" onClick={() => setRecarga((n) => n + 1)}>
              Tentar de novo
            </Botao>
          }
        >
          {erro}
        </Aviso>
      )}

      <section aria-label="Resumo" className="grid grid-cols-2 gap-3 tablet:grid-cols-4 tablet:gap-4">
        <Quadro rotulo={celular ? 'Ativos' : 'Clientes ativos'} valor={q ? numero(q.ativos) : '—'} nota={celular ? undefined : 'compraram nos últimos 30 dias'} />
        <Quadro rotulo="Novos no mês" valor={q ? numero(q.novos_no_mes) : '—'} nota={celular || !desde ? undefined : `desde ${desde}`} />
        <Quadro
          rotulo="Recorrentes"
          valor={q ? numero(q.recorrentes) : '—'}
          nota={celular ? undefined : `1 compra por semana, ${regras.etiqueta_recorrente_semanas} ${regras.etiqueta_recorrente_semanas === 1 ? 'semana' : 'semanas'}`}
        />
        <Quadro
          rotulo={celular ? 'Identificadas hoje' : 'Vendas identificadas hoje'}
          valor={q ? (q.vendas_hoje != null ? `${numero(q.vendas_identificadas_hoje)} de ${numero(q.vendas_hoje)}` : numero(q.vendas_identificadas_hoje)) : '—'}
          nota={celular ? undefined : pctIdentificadas != null ? `${pctIdentificadas}% das vendas` : 'vendas com cliente identificado'}
        />
      </section>

      <Filtros rotulo="Filtrar clientes" opcoes={opcoes} ativo={filtro} aoMudar={mudarFiltro} />
      <Campo
        type="search"
        icone="busca"
        aria-label="Buscar cliente"
        placeholder={celular ? 'Nome, CPF, CNPJ ou telefone' : 'Buscar por nome, CPF, CNPJ ou telefone'}
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
      />

      <div className={cx('flex flex-col gap-5', 'tablet:grid tablet:grid-cols-[minmax(0,1fr)_320px] tablet:items-start tablet:gap-4 computador:grid-cols-[minmax(0,1fr)_340px]')}>
        <div className="flex min-w-0 flex-col gap-3">
          {carregando ? (
            <p className="rounded-cartao border border-linha bg-cartao px-4 py-10 text-center text-corpo text-apagado">Carregando clientes</p>
          ) : (
            <Tabela
              rotulo="Clientes"
              colunas={colunas}
              linhas={lista}
              chave={(l) => l.id}
              selecionada={escolhido}
              aoSelecionar={(id) => escolher(id)}
              aoAbrir={(l) => {
                escolher(l.id)
                if (celular) setFolha(true)
                else if (podeEditar) editar(l.id)
              }}
              cartao={cartao}
              alturaLinha={56}
              capturarSetas
              vazio={buscaFeita ? 'Nenhum cliente com essa busca' : filtro === 'todos' ? 'Nenhum cliente cadastrado' : 'Nenhum cliente neste filtro'}
            />
          )}
          {temMais && (
            <Botao className="self-center" onClick={() => void mostrarMais()} disabled={carregandoMais}>
              {carregandoMais ? 'Carregando' : 'Mostrar mais clientes'}
            </Botao>
          )}
          {temPermissao('clientes.excluir') && (
            <button type="button" onClick={() => setRegistro(true)} className="self-start text-celula text-secundario underline-offset-2 hover:text-tinta hover:underline">
              Ver registro de exclusões
            </button>
          )}
        </div>
        {!celular && painel}
      </div>

      {celular && (
        <FolhaDeBaixo aberta={folha && !!escolhido} aoFechar={() => setFolha(false)} titulo={nomeEscolhido ?? 'Cliente'}>
          {painel}
        </FolhaDeBaixo>
      )}

      <HistoricoCliente aberta={historico && !!escolhido} clienteId={escolhido ?? ''} nome={nomeEscolhido} aoFechar={() => setHistorico(false)} />
      <RegrasEtiquetasJanela
        aberta={regrasAberta}
        regras={regras}
        lojaId={lojaId}
        aoFechar={() => setRegrasAberta(false)}
        aoSalvar={() => {
          setRegrasAberta(false)
          setFichas({})
          setRecarga((n) => n + 1)
        }}
      />
      <RegistroExclusoes aberta={registro} aoFechar={() => setRegistro(false)} />
    </div>
  )
}
