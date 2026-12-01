// H13 · Contas a receber (/host/financeiro/receber) · FI-01. Só clientes a prazo da loja atual.
// Quadros Em aberto, Vencido, Vence em 7 dias e Recebido em 30 dias (contas_receber_quadros); filtros com
// contagem e busca por nome, CPF, CNPJ ou telefone (contas_receber_lista); ↑ ↓ escolhe, Enter abre a ficha (H14).
// Valores e datas vêm do banco (hora do servidor). Filtro, busca e cliente escolhido ficam no endereço, para a
// volta da ficha trazer tudo como estava.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useSessao } from '@/lib/sessao'
import { Aviso, Botao, Campo, Filtros, Quadro, Situacao, Tabela, cx, reais, useTamanho, type ColunaTabela } from '@/ui'
import { carregarListas, carregarResumo, type ListasReceber } from './dados'
import { UsoLimite } from './UsoLimite'
import {
  FILTROS,
  caminhoFicha,
  dataCurta,
  diaMes,
  hojeNaLoja,
  plural,
  situacaoDoCliente,
  type FiltroReceber,
  type LinhaReceber,
  type QuadrosReceber,
} from './regras'

const ESPERA_BUSCA = 250
const valores = (n: number) => reais(n, { simbolo: false })
const textoErro = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Erro no servidor. Tente de novo')

function ehFiltro(v: string | null): v is FiltroReceber {
  return FILTROS.some((f) => f.id === v)
}

export default function TelaContasReceber() {
  const { sessao } = useSessao()
  const lojaId = sessao?.loja.id ?? null
  const tamanho = useTamanho()
  const navegar = useNavigate()
  const [params, setParams] = useSearchParams()
  const filtro: FiltroReceber = ehFiltro(params.get('f')) ? (params.get('f') as FiltroReceber) : 'todos'
  const buscaEndereco = params.get('q') ?? ''
  const [busca, setBusca] = useState(buscaEndereco)
  const [buscaFeita, setBuscaFeita] = useState(buscaEndereco)

  const [quadros, setQuadros] = useState<QuadrosReceber | null>(null)
  const [hoje, setHoje] = useState<string | null>(null)
  const [base, setBase] = useState<ListasReceber | null>(null) // sem busca: notas dos quadros
  const [listas, setListas] = useState<ListasReceber | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)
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

  // Quadros, hoje e as listas sem busca (para as notas "23 clientes").
  useEffect(() => {
    if (!lojaId) return
    let vivo = true
    setErro(null)
    Promise.all([carregarResumo(lojaId), carregarListas(lojaId, '')])
      .then(([r, l]) => {
        if (!vivo) return
        setQuadros(r.quadros)
        setHoje(hojeNaLoja(r.agora))
        setBase(l)
      })
      .catch((e) => vivo && setErro(textoErro(e)))
    return () => {
      vivo = false
    }
  }, [lojaId, tentativa])

  // A busca espera o operador parar de digitar.
  useEffect(() => {
    const t = setTimeout(() => setBuscaFeita(busca.trim()), ESPERA_BUSCA)
    return () => clearTimeout(t)
  }, [busca])

  useEffect(() => {
    mudarParams((n) => (buscaFeita ? n.set('q', buscaFeita) : n.delete('q')))
  }, [buscaFeita, mudarParams])

  // Listas com a busca. Sem busca, reaproveita as da carga inicial.
  useEffect(() => {
    if (!lojaId) return
    // Incrementa também sem busca: invalida a resposta atrasada de uma busca anterior.
    const meu = ++pedido.current
    if (!buscaFeita) {
      setListas(base)
      return
    }
    carregarListas(lojaId, buscaFeita)
      .then((l) => meu === pedido.current && setListas(l))
      .catch((e) => meu === pedido.current && setErro(textoErro(e)))
  }, [lojaId, buscaFeita, base])

  const linhas = useMemo(() => listas?.porFiltro[filtro] ?? [], [listas, filtro])
  const venceNaSemana = useMemo(() => new Set((listas?.porFiltro.vence_semana ?? []).map((l) => l.cliente_id)), [listas])
  const escolhidoEndereco = params.get('c')
  const escolhido = linhas.some((l) => l.cliente_id === escolhidoEndereco) ? escolhidoEndereco : (linhas[0]?.cliente_id ?? null)

  const escolher = (id: string) => mudarParams((n) => n.set('c', id))
  const abrir = (l: LinhaReceber) => {
    escolher(l.cliente_id)
    navegar(caminhoFicha(l.cliente_id))
  }
  const mudarFiltro = (id: string) =>
    mudarParams((n) => {
      if (id === 'todos') n.delete('f')
      else n.set('f', id)
    })

  const opcoes = FILTROS.map((f) => ({ ...f, contagem: listas ? listas.porFiltro[f.id].length : undefined }))
  const comAberto = base ? base.porFiltro.todos.filter((l) => l.em_aberto > 0).length : null
  const comVencido = base ? base.porFiltro.em_atraso.length : null
  const naSemana = base ? base.porFiltro.vence_semana.length : null

  const colunas: ColunaTabela<LinhaReceber>[] = [
    { id: 'cliente', titulo: 'Cliente', principal: true, largura: 'minmax(0,2.2fr)', celula: (l) => <span className="block truncate">{l.nome}</span> },
    { id: 'limite', titulo: 'Limite', alinhar: 'direita', mono: true, largura: 'minmax(84px,1fr)', celula: (l) => valores(l.limite) },
    { id: 'aberto', titulo: 'Em aberto', alinhar: 'direita', mono: true, largura: 'minmax(84px,1fr)', celula: (l) => valores(l.em_aberto) },
    {
      id: 'vencido',
      titulo: 'Vencido',
      alinhar: 'direita',
      mono: true,
      largura: 'minmax(84px,1fr)',
      celula: (l) => <span className={l.vencido > 0 ? 'text-erro' : undefined}>{valores(l.vencido)}</span>,
    },
    {
      id: 'proximo',
      titulo: 'Próximo vencimento',
      alinhar: 'direita',
      mono: true,
      largura: 'minmax(132px,1.2fr)',
      ocultarNoTablet: true,
      celula: (l) => dataCurta(l.proximo_vencimento),
    },
    { id: 'uso', titulo: 'Uso do limite', largura: '128px', celula: (l) => <UsoLimite pct={l.uso_limite_pct} limite={l.limite} /> },
    {
      id: 'situacao',
      titulo: 'Situação',
      largura: 'minmax(150px,1.3fr)',
      celula: (l) => {
        const s = situacaoDoCliente(l, venceNaSemana)
        return <Situacao tom={s.tom}>{s.rotulo}</Situacao>
      },
    },
  ]

  const cartao = (l: LinhaReceber) => {
    const s = situacaoDoCliente(l, venceNaSemana)
    const prox = l.proximo_vencimento ? diaMes(l.proximo_vencimento) : null
    return {
      titulo: l.nome,
      sub:
        l.vencido > 0
          ? `Vencido ${reais(l.vencido)}${prox ? ` · próx. ${prox}` : ''}`
          : prox
            ? `Próximo vencimento ${prox}`
            : `Limite ${reais(l.limite)}`,
      direita: reais(l.em_aberto),
      direitaSub: <Situacao tom={s.tom}>{s.rotulo}</Situacao>,
    }
  }

  const loja = sessao?.loja.sigla ? `Loja ${sessao.loja.sigla}` : ''
  const carregando = !listas && !erro
  const rotuloBusca = 'Nome, CPF, CNPJ ou telefone'

  return (
    <div className="flex flex-col gap-5" aria-busy={carregando}>
      <div className="min-w-0">
        <h1 className="text-pagina-celular font-normal text-tinta tablet:text-pagina">Contas a receber</h1>
        <p className="text-celula text-secundario">
          Clientes a prazo{loja ? ` · ${loja}` : ''}
          {hoje ? ` · hoje, ${hoje}` : ''}
        </p>
      </div>

      {erro && (
        <Aviso
          tom="erro"
          titulo="Não foi possível carregar as contas a receber"
          acao={
            <Botao tamanho="compacto" onClick={() => setTentativa((n) => n + 1)}>
              Tentar de novo
            </Botao>
          }
        >
          {erro}
        </Aviso>
      )}

      <section aria-label="Resumo" className="grid grid-cols-2 gap-3 tablet:grid-cols-4 tablet:gap-4">
        <Quadro rotulo="Em aberto" valor={quadros ? reais(quadros.em_aberto) : '—'} nota={comAberto != null ? plural(comAberto, 'cliente', 'clientes') : undefined} />
        <Quadro
          rotulo="Vencido"
          tom={quadros && quadros.vencido > 0 ? 'erro' : 'normal'}
          valor={quadros ? reais(quadros.vencido) : '—'}
          nota={comVencido != null ? plural(comVencido, 'cliente', 'clientes') : undefined}
        />
        <Quadro rotulo="Vence em 7 dias" valor={quadros ? reais(quadros.vence_7_dias) : '—'} nota={naSemana != null ? plural(naSemana, 'cliente', 'clientes') : undefined} />
        <Quadro rotulo="Recebido em 30 dias" valor={quadros ? reais(quadros.recebido_30_dias) : '—'} />
      </section>

      <div className={cx('flex flex-col gap-3', tamanho !== 'celular' && 'flex-row items-center justify-between gap-4')}>
        <Filtros rotulo="Filtrar clientes" opcoes={opcoes} ativo={filtro} aoMudar={mudarFiltro} />
        <Campo
          type="search"
          icone="busca"
          aria-label="Buscar cliente"
          placeholder={tamanho === 'tablet' ? 'Buscar cliente' : rotuloBusca}
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          className={cx(tamanho === 'computador' && 'w-[340px]', tamanho === 'tablet' && 'w-[260px]')}
        />
      </div>

      {carregando ? (
        <p className="rounded-cartao border border-linha bg-cartao px-4 py-10 text-center text-corpo text-apagado">Carregando clientes a prazo</p>
      ) : (
        <Tabela
          rotulo="Clientes a prazo"
          colunas={colunas}
          linhas={linhas}
          chave={(l) => l.cliente_id}
          selecionada={escolhido}
          aoSelecionar={(id) => escolher(id)}
          aoAbrir={abrir}
          cartao={cartao}
          capturarSetas
          vazio={buscaFeita ? 'Nenhum cliente a prazo com essa busca' : filtro === 'todos' ? 'Nenhum cliente a prazo nesta loja' : 'Nenhum cliente neste filtro'}
        />
      )}
    </div>
  )
}
