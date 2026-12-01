// H06 · Estoque (cartão ES-01). Uma aba por local (Frente de loja, Fundo de loja), sem aba "Todos" (D1).
// Cada aba mostra só a quantidade daquele local; Entrada, Saída e Transferir partem do estoque aberto.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ErroRpc } from '@/lib/rpc'
import { useSessao } from '@/lib/sessao'
import { Abas, Aviso, Botao, Campo, Filtros, numero, reais, Situacao, Tabela, type ColunaTabela, type TomSituacao } from '@/ui'
import { urlDaTela, urlProduto } from '../H08/caminho'
import { assinarSaldos, contar, listar, type Contagens, type FiltroEstoque, type LinhaEstoque, type LocalEstoque } from './dados'

export const NOME_LOCAL: Record<LocalEstoque, string> = { frente: 'Frente de loja', fundo: 'Fundo de loja' }
const CURTO: Record<LocalEstoque, string> = { frente: 'Frente', fundo: 'Fundo' }
const SITUACAO: Record<string, { rotulo: string; tom: TomSituacao }> = {
  normal: { rotulo: 'Normal', tom: 'positivo' },
  repor: { rotulo: 'Repor', tom: 'aviso' },
  inativo: { rotulo: 'Inativo', tom: 'apagado' },
}

const FILTROS: FiltroEstoque[] = ['todos', 'repor', 'inativos']

function dataCurta(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d)
}

const pct = (n: number) => `${Math.round(Number(n))}%`
const valor = (n: number) => reais(Number(n), { simbolo: false })

export default function Tela() {
  const navegar = useNavigate()
  const [busca, setBusca] = useSearchParams()
  const local: LocalEstoque = busca.get('local') === 'fundo' ? 'fundo' : 'frente'
  const filtroUrl = busca.get('filtro') as FiltroEstoque | null
  const filtro: FiltroEstoque = filtroUrl && FILTROS.includes(filtroUrl) ? filtroUrl : 'todos'
  const { sessao, temPermissao } = useSessao()
  const lojaId = sessao?.loja.id ?? ''

  const [texto, setTexto] = useState(busca.get('busca') ?? '')
  const [termo, setTermo] = useState(texto)
  const [linhas, setLinhas] = useState<LinhaEstoque[] | null>(null)
  const [contagens, setContagens] = useState<Record<LocalEstoque, Contagens | null>>({ frente: null, fundo: null })
  const [erro, setErro] = useState<string | null>(null)
  const [selecionada, setSelecionada] = useState<string | null>(null)
  const pedido = useRef(0)

  // Busca com uma pausa curta, para não ir ao banco a cada letra.
  useEffect(() => {
    const t = setTimeout(() => setTermo(texto), 250)
    return () => clearTimeout(t)
  }, [texto])

  const carregar = useCallback(async () => {
    if (!lojaId) return
    const n = ++pedido.current
    try {
      const [l, cf, cd] = await Promise.all([listar(lojaId, local, filtro, termo), contar(lojaId, 'frente'), contar(lojaId, 'fundo')])
      if (n !== pedido.current) return
      setLinhas(l)
      setContagens({ frente: cf, fundo: cd })
      setErro(null)
    } catch (e) {
      if (n === pedido.current) setErro(e instanceof ErroRpc ? e.message : 'Não foi possível carregar o estoque')
    }
  }, [lojaId, local, filtro, termo])

  useEffect(() => {
    void carregar()
  }, [carregar])

  // Saldo mudou em outro terminal (venda, entrada, transferência): relê.
  const carregarRef = useRef(carregar)
  carregarRef.current = carregar
  useEffect(() => {
    if (!lojaId) return
    let espera: ReturnType<typeof setTimeout> | undefined
    const parar = assinarSaldos(lojaId, () => {
      clearTimeout(espera)
      espera = setTimeout(() => void carregarRef.current(), 400)
    })
    return () => {
      clearTimeout(espera)
      parar()
    }
  }, [lojaId])

  function mudarUrl(muda: Record<string, string | null>) {
    const q = new URLSearchParams(busca)
    for (const [k, v] of Object.entries(muda)) {
      if (v == null || v === '') q.delete(k)
      else q.set(k, v)
    }
    setBusca(q, { replace: true })
  }

  const trocarLocal = (l: LocalEstoque) => {
    setSelecionada(null)
    mudarUrl({ local: l === 'frente' ? null : l })
  }

  const contagem = contagens[local]
  const abrir = (l: LinhaEstoque) => navegar(urlProduto(l.id, local))

  // Ações do estoque aberto (as telas são achadas pelo código; a que ainda não existe fica desativada).
  const produtoSel = selecionada ?? undefined
  const urlEntrada = urlDaTela('H09', { tipo: 'entrada', local, produto: produtoSel })
  const urlSaida = urlDaTela('H09', { tipo: 'saida', local, produto: produtoSel })
  const urlTransferir = urlDaTela('H07', { origem: local })
  const urlImportar = urlDaTela('H12')
  const urlTransferencias = urlDaTela('H10')

  const abas = [
    { id: 'frente', rotulo: NOME_LOCAL.frente, contagem: contagens.frente?.repor },
    { id: 'fundo', rotulo: NOME_LOCAL.fundo, contagem: contagens.fundo?.repor },
    ...(urlTransferencias ? [{ id: 'transferencias', rotulo: 'Transferências' }] : []),
  ]

  const colunas = useMemo<ColunaTabela<LinhaEstoque>[]>(
    () => [
      { id: 'codigo', titulo: 'Código', largura: '72px', mono: true, celula: (l) => l.codigo_formatado },
      {
        id: 'produto',
        titulo: 'Produto',
        largura: 'minmax(0,3fr)',
        principal: true,
        celula: (l) => (
          <div className="flex min-w-0 flex-col">
            <span className="truncate">{l.descricao}</span>
            <span className="truncate text-meta text-apagado">
              {[l.categoria, l.codigo_barras].filter(Boolean).join(' · ') || 'Sem categoria'}
            </span>
          </div>
        ),
      },
      { id: 'custo', titulo: 'Custo', largura: '80px', alinhar: 'direita', mono: true, ocultarNoTablet: true, celula: (l) => valor(l.custo) },
      { id: 'venda', titulo: 'Venda', largura: '80px', alinhar: 'direita', mono: true, celula: (l) => valor(l.preco_venda) },
      { id: 'margem', titulo: 'Margem', largura: '64px', alinhar: 'direita', mono: true, celula: (l) => pct(l.margem_pct) },
      {
        id: 'estoque',
        titulo: `${CURTO[local]}/mín.`,
        largura: '88px',
        alinhar: 'direita',
        mono: true,
        celula: (l) => (
          <span className={l.quantidade === 0 && l.ativo ? 'text-erro' : undefined} aria-label={`${l.quantidade} no ${NOME_LOCAL[local].toLowerCase()}, mínimo ${l.minimo}`}>
            {numero(l.quantidade)}/{numero(l.minimo)}
          </span>
        ),
      },
      { id: 'cadastro', titulo: 'Cadastro', largura: '88px', mono: true, ocultarNoTablet: true, celula: (l) => dataCurta(l.criado_em) },
      {
        id: 'situacao',
        titulo: 'Situação',
        largura: '96px',
        celula: (l) => {
          const s = SITUACAO[l.situacao] ?? SITUACAO.normal
          return <Situacao tom={s.tom}>{s.rotulo}</Situacao>
        },
      },
    ],
    [local],
  )

  const acoes = (
    <div className="grid grid-cols-3 gap-2 tablet:flex tablet:items-center tablet:gap-3">
      <span className="hidden text-meta text-apagado computador:inline">Estoque aberto: {NOME_LOCAL[local]}</span>
      {temPermissao('estoque.entrada') && (
        <Botao icone="mais" disabled={!urlEntrada} onClick={() => urlEntrada && navegar(urlEntrada)} title={urlEntrada ? `Entrada no ${NOME_LOCAL[local]}` : 'Entrada manual ainda não disponível'}>
          Entrada
        </Botao>
      )}
      {temPermissao('estoque.saida') && (
        <Botao icone="menos" disabled={!urlSaida} onClick={() => urlSaida && navegar(urlSaida)} title={urlSaida ? `Saída do ${NOME_LOCAL[local]}` : 'Saída manual ainda não disponível'}>
          Saída
        </Botao>
      )}
      {temPermissao('estoque.transferir') && (
        <Botao icone="transferir" disabled={!urlTransferir} onClick={() => urlTransferir && navegar(urlTransferir)} title={urlTransferir ? undefined : 'Transferir ainda não disponível'}>
          Transferir
        </Botao>
      )}
    </div>
  )

  return (
    <div className="flex flex-col gap-4" data-testid="h06">
      <header className="flex flex-col gap-3 tablet:flex-row tablet:items-start tablet:justify-between">
        <div className="min-w-0">
          <h1 className="text-pagina-celular text-tinta tablet:text-pagina">Estoque</h1>
          <p className="mt-1 text-celula text-secundario" data-testid="h06-resumo">
            {NOME_LOCAL[local]}
            {contagem && (
              <>
                {' · '}
                {numero(contagem.todos)} produtos · {numero(contagem.repor)} abaixo do mínimo
              </>
            )}
          </p>
        </div>
        <div className="hidden shrink-0 gap-3 tablet:flex">
          {temPermissao('estoque.importar_xml') && (
            <Botao icone="upload" disabled={!urlImportar} onClick={() => urlImportar && navegar(urlImportar)} title={urlImportar ? undefined : 'Importar XML ainda não disponível'}>
              Importar XML
            </Botao>
          )}
          {temPermissao('produtos.editar') && (
            <Botao variante="principal" icone="mais" onClick={() => navegar(urlProduto('novo', local))}>
              Novo produto
            </Botao>
          )}
        </div>
      </header>

      <div className="flex flex-col gap-3 tablet:flex-row tablet:items-end tablet:justify-between">
        <Abas
          rotulo="Estoque por local"
          itens={abas}
          ativa={local}
          aoMudar={(id) => (id === 'transferencias' ? urlTransferencias && navegar(urlTransferencias) : trocarLocal(id as LocalEstoque))}
          className="-mx-4 px-4 tablet:mx-0 tablet:px-0"
        />
        {acoes}
      </div>

      <div className="flex flex-col gap-3 tablet:flex-row tablet:items-center tablet:justify-between">
        <Filtros
          rotulo="Filtrar produtos"
          ativo={filtro}
          aoMudar={(id) => {
            setSelecionada(null)
            mudarUrl({ filtro: id === 'todos' ? null : id })
          }}
          opcoes={[
            { id: 'todos', rotulo: 'Todos', contagem: contagem?.todos },
            { id: 'repor', rotulo: 'Para repor', contagem: contagem?.repor },
            { id: 'inativos', rotulo: 'Inativos', contagem: contagem?.inativos },
          ]}
        />
        <Campo
          type="search"
          icone="busca"
          aria-label="Buscar no estoque"
          placeholder="Código, EAN, referência ou nome"
          className="tablet:w-[300px] computador:w-[360px]"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value)
            setSelecionada(null)
          }}
          autoComplete="off"
          enterKeyHint="search"
        />
      </div>

      {erro && <Aviso tom="erro" titulo={erro} acao={<Botao tamanho="compacto" onClick={() => void carregar()}>Tentar de novo</Botao>} />}

      {linhas === null && !erro ? (
        <div aria-busy="true" className="rounded-cartao border border-linha bg-cartao px-4 py-10 text-center text-corpo text-apagado">
          Carregando o estoque
        </div>
      ) : (
        linhas && (
          <Tabela
            rotulo={`Produtos · ${NOME_LOCAL[local]}`}
            colunas={colunas}
            linhas={linhas}
            chave={(l) => l.id}
            selecionada={selecionada}
            aoSelecionar={(k) => setSelecionada(k)}
            aoAbrir={abrir}
            capturarSetas
            alturaLinha={56}
            apagada={(l) => !l.ativo}
            cartao={(l) => {
              const s = SITUACAO[l.situacao] ?? SITUACAO.normal
              return {
                titulo: l.descricao,
                sub: `${l.codigo_formatado} · ${CURTO[local].toLowerCase()} ${l.quantidade} · mín. ${l.minimo}`,
                direita: reais(Number(l.preco_venda)),
                direitaSub: <Situacao tom={s.tom}>{s.rotulo}</Situacao>,
              }
            }}
            vazio={termo ? `Nada encontrado para "${termo}" no ${NOME_LOCAL[local]}` : filtro === 'repor' ? 'Nenhum produto abaixo do mínimo' : 'Nenhum produto'}
          />
        )
      )}

      {temPermissao('produtos.editar') && (
        <div className="tablet:hidden">
          <Botao variante="principal" icone="mais" larguraTotal onClick={() => navegar(urlProduto('novo', local))}>
            Novo produto
          </Botao>
        </div>
      )}
    </div>
  )
}
