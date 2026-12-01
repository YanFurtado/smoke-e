// H23 · Relatórios (/host/relatorios): os relatórios por categoria, com o filtro de período e operador
// (o mesmo de todos) e busca. Só aparecem os relatórios que o usuário pode ver. Pré-visualizar (ou Enter)
// abre a H24 com os filtros; os filtros ficam no endereço, então voltar da H24 traz tudo como estava.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useSessao } from '@/lib/sessao'
import { Aviso, Botao, Campo, Icone, cx, useTamanho, useTeclas } from '@/ui'
import { CATALOGO, CATEGORIAS, liberado, prontoParaAbrir, type RelatorioDoCatalogo } from '../_motor/catalogo'
import { FiltroPeriodoOperador } from '../_motor/FiltroPeriodoOperador'
import { enderecoDoRelatorio, periodoDoAtalho, validarFiltros, type Atalho, type ErrosFiltro } from '../_motor/filtros'
import { dataNaLoja } from '../_motor/formatos'
import { agoraDoServidor, listarOperadores, type Operador } from '../_motor/leituras'
import type { FiltrosRelatorio } from '../_motor/tipos'

const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Colunas dos cartões em cada tamanho (como na prévia). */
const COLUNAS: Record<'tablet' | 'computador', string[][]> = {
  computador: [['Vendas', 'Caixa'], ['Produtos e estoque'], ['Clientes', 'Financeiro']],
  tablet: [['Vendas', 'Caixa', 'Clientes'], ['Produtos e estoque', 'Financeiro']],
}
const ATALHOS_POR_TAMANHO: Record<string, Atalho[]> = {
  celular: [],
  tablet: ['hoje', '7dias'],
  computador: ['hoje', '7dias', 'este-mes', 'mes-passado'],
}

export default function Tela() {
  const { sessao, temPermissao } = useSessao()
  const tamanho = useTamanho()
  const navegar = useNavigate()
  const [params, setParams] = useSearchParams()
  const [hoje, setHoje] = useState<string | null>(null)
  const [semServidor, setSemServidor] = useState(false)
  const [tentativa, setTentativa] = useState(0)
  const [operadores, setOperadores] = useState<Operador[]>([])
  const [busca, setBusca] = useState('')
  const [erros, setErros] = useState<ErrosFiltro>({})

  useEffect(() => {
    let vivo = true
    setSemServidor(false)
    agoraDoServidor()
      .then((agora) => vivo && setHoje(dataNaLoja(agora)))
      .catch(() => vivo && setSemServidor(true))
    listarOperadores()
      .then((ops) => vivo && setOperadores(ops))
      .catch(() => undefined)
    return () => {
      vivo = false
    }
  }, [tentativa])

  // Filtros no endereço (?de=&ate=&op=&r=). Sem período: este mês, pela data do servidor.
  const padrao = hoje ? periodoDoAtalho('este-mes', hoje) : { inicio: '', fim: '' }
  const operadorId = params.get('op') || null
  const filtros: FiltrosRelatorio = {
    inicio: params.get('de') ?? padrao.inicio,
    fim: params.get('ate') ?? padrao.fim,
    operadorId,
    operadorNome: operadores.find((o) => o.id === operadorId)?.nome ?? null,
  }
  const mudarFiltros = (f: FiltrosRelatorio) => {
    // antes da data do servidor chegar não há período para gravar
    if (!hoje) return
    setErros({})
    setParams(
      (p) => {
        const n = new URLSearchParams(p)
        n.set('de', f.inicio)
        n.set('ate', f.fim)
        if (f.operadorId) n.set('op', f.operadorId)
        else n.delete('op')
        return n
      },
      { replace: true },
    )
  }

  // Relatórios que o usuário pode ver, filtrados pela busca, na ordem do catálogo
  const visiveis = useMemo(() => {
    const q = normalizar(busca.trim())
    return CATALOGO.filter((r) => liberado(r, temPermissao)).filter(
      (r) => !q || normalizar(r.definicao.titulo).includes(q) || normalizar(r.definicao.categoria).includes(q),
    )
  }, [busca, temPermissao])
  const abriveis = visiveis.filter(prontoParaAbrir)
  const selecionadoId = params.get('r') && abriveis.some((r) => r.definicao.id === params.get('r')) ? params.get('r') : (abriveis[0]?.definicao.id ?? null)
  const selecionar = (id: string) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p)
        n.set('r', id)
        return n
      },
      { replace: true },
    )

  const abrir = useCallback(
    (id: string | null) => {
      const rel = CATALOGO.find((r) => r.definicao.id === id)
      if (!rel || !prontoParaAbrir(rel) || !hoje) return
      const aceitos = rel.definicao.filtros
      // relatório sem filtro de operador (ex.: contas a pagar) abre sem ele
      const f: FiltrosRelatorio = aceitos.operador ? filtros : { ...filtros, operadorId: null, operadorNome: null }
      const v = validarFiltros(f, hoje, aceitos)
      if (!v.ok) return setErros(v.erros)
      navegar(enderecoDoRelatorio(rel.definicao.id, f))
    },
    [filtros, hoje, navegar],
  )

  const mover = (passo: 1 | -1) => {
    if (!abriveis.length) return
    const i = abriveis.findIndex((r) => r.definicao.id === selecionadoId)
    const j = Math.min(abriveis.length - 1, Math.max(0, (i < 0 ? 0 : i) + passo))
    selecionar(abriveis[j].definicao.id)
  }

  useTeclas(
    {
      Enter: (e) => {
        if (e.target instanceof HTMLInputElement && e.target.type === 'search') return false
        abrir(selecionadoId)
      },
    },
    { tambemEmCampo: true },
  )
  useTeclas({ ArrowDown: () => mover(1), ArrowUp: () => mover(-1) })

  const porCategoria = new Map<string, RelatorioDoCatalogo[]>()
  for (const r of visiveis) porCategoria.set(r.definicao.categoria, [...(porCategoria.get(r.definicao.categoria) ?? []), r])
  const colunas =
    tamanho === 'celular'
      ? [CATEGORIAS.filter((c) => porCategoria.has(c))]
      : COLUNAS[tamanho].map((col) => col.filter((c) => porCategoria.has(c))).filter((col) => col.length)

  const celular = tamanho === 'celular'
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 tablet:flex-row tablet:items-start tablet:justify-between">
        <div className="min-w-0">
          <h1 className="text-pagina-celular font-normal text-tinta tablet:text-pagina">Relatórios</h1>
          <p className="text-celula text-secundario">Dados reais e custo real do produto · emitido por {sessao?.usuario.nome ?? '…'}</p>
        </div>
        <Botao variante="principal" icone="olho" tecla={celular ? undefined : 'Enter'} larguraTotal={celular} onClick={() => abrir(selecionadoId)} disabled={!selecionadoId || !hoje}>
          Pré-visualizar
        </Botao>
      </div>

      {semServidor && (
        <Aviso
          tom="erro"
          titulo="Sem conexão com o servidor"
          acao={
            <Botao tamanho="compacto" onClick={() => setTentativa((n) => n + 1)}>
              Tentar de novo
            </Botao>
          }
        />
      )}

      <FiltroPeriodoOperador
        valor={filtros}
        aoMudar={mudarFiltros}
        operadores={operadores}
        hoje={hoje ?? ''}
        erros={erros}
        atalhos={ATALHOS_POR_TAMANHO[tamanho]}
      />

      <Campo
        type="search"
        icone="busca"
        aria-label="Buscar relatório"
        placeholder="Buscar relatório"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        className="tablet:w-80"
      />

      {visiveis.length === 0 ? (
        <p className="rounded-cartao border border-linha bg-cartao px-5 py-8 text-center text-celula text-apagado">
          {busca ? 'Nenhum relatório com esse nome' : 'Nenhum relatório liberado para o seu usuário'}
        </p>
      ) : (
        <div className={cx('grid gap-4', tamanho === 'computador' ? 'grid-cols-3' : tamanho === 'tablet' ? 'grid-cols-2' : 'grid-cols-1 gap-3')}>
          {colunas.map((col, i) => (
            <div key={i} className={cx('flex min-w-0 flex-col', celular ? 'gap-3' : 'gap-4')}>
              {col.map((cat) => (
                <Cartao
                  key={cat}
                  categoria={cat}
                  relatorios={porCategoria.get(cat)!}
                  selecionado={selecionadoId}
                  aoEscolher={(id) => (id === selecionadoId ? abrir(id) : selecionar(id))}
                  aoAbrir={abrir}
                />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Cartao({
  categoria,
  relatorios,
  selecionado,
  aoEscolher,
  aoAbrir,
}: {
  categoria: string
  relatorios: RelatorioDoCatalogo[]
  selecionado: string | null
  aoEscolher: (id: string) => void
  aoAbrir: (id: string) => void
}) {
  return (
    <section className="rounded-cartao border border-linha bg-cartao px-2 pb-2 pt-4" aria-label={categoria}>
      <header className="flex items-baseline justify-between px-3 pb-2">
        <h2 className="text-destaque font-normal text-tinta">{categoria}</h2>
        <span className="font-mono text-meta text-apagado" aria-label={`${relatorios.length} relatórios`}>
          {relatorios.length}
        </span>
      </header>
      <ul className="flex flex-col">
        {relatorios.map((r, i) => {
          const pronto = prontoParaAbrir(r)
          const marcado = pronto && r.definicao.id === selecionado
          return (
            <li key={r.definicao.id} className={cx('relative', i > 0 && !marcado && 'before:absolute before:inset-x-3 before:top-0 before:h-px before:bg-linha')}>
              <button
                type="button"
                disabled={!pronto}
                aria-pressed={pronto ? marcado : undefined}
                onClick={() => aoEscolher(r.definicao.id)}
                onDoubleClick={() => aoAbrir(r.definicao.id)}
                className={cx(
                  'flex h-10 w-full items-center justify-between gap-3 rounded-controle px-3 text-left text-corpo transition-colors duration-150 ease-padrao',
                  marcado ? 'selecionado text-tinta' : pronto ? 'text-secundario hover:bg-campo hover:text-tinta' : 'cursor-default text-apagado',
                )}
              >
                <span className="min-w-0 truncate">{r.definicao.titulo}</span>
                {pronto ? <Icone nome="seta-direita" className={marcado ? 'text-tinta' : 'text-apagado'} /> : <span className="shrink-0 text-meta">Em preparação</span>}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
