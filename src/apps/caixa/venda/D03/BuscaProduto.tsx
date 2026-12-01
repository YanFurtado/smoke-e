// D03 · Busca de produto. Abre por cima da área da tela de venda (o <main> da moldura do caixa), com a
// própria barra de busca, a lista e os detalhes do produto escolhido. Não lança nada: devolve a escolha
// em aoEscolher(produto, quantidade) e quem lança (lancar_item) é a tela de venda (D04 / N01).
//
// Teclado (com o foco na busca): ↑ ↓ Home End PgUp PgDn movem a seleção, Enter devolve o selecionado,
// Esc fecha. Código de barras ou cadastro exato + Enter devolve na hora, mesmo antes da lista aparecer.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { buscarProdutos, ErroRpc } from '@/lib/rpc'
import { useSessaoCaixa } from '@/apps/caixa/_moldura'
import { Aviso, BarraBusca, Botao, CamadaTeclas, Tabela, cx, reais, useNovaCamada, useTamanho, useTeclas, type ColunaTabela } from '@/ui'
import { FotoProduto } from './FotoProduto'
import { interpretarTexto, pareceCodigo, type ProdutoBusca } from './busca'
import { useEstoqueAoVivo } from './tempoReal'

export interface BuscaProdutoProps {
  aberta: boolean
  /** Texto que já vem na busca (o que o operador começou a digitar na tela de venda). */
  termoInicial?: string
  /** Produto escolhido (Enter, clique duplo, toque ou Lançar) e a quantidade de "2*produto" (1 sem asterisco). */
  aoEscolher: (produto: ProdutoBusca, quantidade: number) => void
  /** Esc ou Fechar. Deve fechar e devolver o foco à busca da venda. */
  aoFechar: () => void
  /** Ao abrir, seleciona todo o texto: a próxima leitura do código substitui (volta do aviso D05). */
  selecionarTexto?: boolean
  /** "-n" + Enter com a busca aberta: cancelar o item n do cupom. Sem esta função, "-n" não faz nada aqui. */
  aoCancelarItem?: (numero: number) => void
  /** Botão ☰ ao lado da busca (menu principal, F11). Sem ele, o botão não aparece. */
  aoMenu?: () => void
  /** Troca a busca no banco (testes, outras telas). Padrão: buscar_produtos da loja da sessão. */
  buscar?: (texto: string) => Promise<ProdutoBusca[]>
}

export function BuscaProduto({ aberta, ...props }: BuscaProdutoProps) {
  if (!aberta) return null
  return <BuscaAberta {...props} />
}

interface Resultado {
  termo: string
  linhas: ProdutoBusca[]
}

const LIMITE = 50
const ESPERA_NOME = 160
const ESPERA_CODIGO = 60
const PAGINA = 10

function BuscaAberta({
  termoInicial = '',
  aoEscolher,
  aoFechar,
  selecionarTexto = false,
  aoCancelarItem,
  aoMenu,
  buscar,
}: Omit<BuscaProdutoProps, 'aberta'>) {
  const { loja } = useSessaoCaixa()
  const lojaId = loja?.id ?? null
  const tamanho = useTamanho()
  const camada = useNovaCamada()
  const campo = useRef<HTMLInputElement>(null)

  const [texto, setTexto] = useState(termoInicial)
  const textoAtual = useRef(texto)
  textoAtual.current = texto
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [selecionada, setSelecionada] = useState<string | null>(null)
  const pedido = useRef(0)

  const entendido = interpretarTexto(texto)
  const termo = entendido.tipo === 'busca' ? entendido.termo : ''
  const quantidade = entendido.tipo === 'busca' ? entendido.quantidade : 1
  const linhas = resultado && resultado.termo === termo ? resultado.linhas : (resultado?.linhas ?? [])
  const atualizado = !!resultado && resultado.termo === termo && !carregando
  const produto = linhas.find((l) => l.id === selecionada) ?? null

  // lida na hora: quem passa `buscar` em linha não refaz a busca a cada render
  const consulta = useRef<(t: string) => Promise<ProdutoBusca[]>>(async () => [])
  consulta.current = async (t: string) => {
    if (buscar) return buscar(t)
    if (!lojaId) throw new ErroRpc('sem_loja', 'Terminal sem loja definida')
    return (await buscarProdutos({ p_loja_id: lojaId, p_texto: t, p_limite: LIMITE })) ?? []
  }

  /** Busca agora. Devolve as linhas só se o texto ainda é o mesmo quando a resposta chega. */
  const executar = useCallback(
    async (t: string): Promise<ProdutoBusca[] | null> => {
      const n = ++pedido.current
      setCarregando(true)
      try {
        const r = await consulta.current(t)
        if (n !== pedido.current) return null
        setErro(null)
        setResultado({ termo: t, linhas: r })
        setSelecionada((atual) => (atual && r.some((l) => l.id === atual) ? atual : (r[0]?.id ?? null)))
        return r
      } catch (e) {
        if (n !== pedido.current) return null
        setErro(e instanceof ErroRpc ? e.message : 'Não foi possível buscar. Tente de novo')
        setResultado({ termo: t, linhas: [] })
        setSelecionada(null)
        return null
      } finally {
        if (n === pedido.current) setCarregando(false)
      }
    },
    [],
  )

  // busca enquanto digita (leitor de código: quase na hora; nome: espera a digitação parar)
  useEffect(() => {
    if (!termo) {
      pedido.current++
      setResultado(null)
      setCarregando(false)
      setErro(null)
      setSelecionada(null)
      return
    }
    const espera = setTimeout(() => void executar(termo), pareceCodigo(termo) ? ESPERA_CODIGO : ESPERA_NOME)
    return () => clearTimeout(espera)
  }, [termo, executar])

  // outro terminal vendeu ou reservou: atualiza o disponível sem mexer na seleção
  useEstoqueAoVivo(lojaId, !buscar && !!termo, () => {
    const t = interpretarTexto(textoAtual.current)
    if (t.tipo === 'busca') void executar(t.termo)
  })

  // foco na busca ao abrir: cursor no fim ou o texto todo selecionado
  useLayoutEffect(() => {
    const anterior = document.activeElement as HTMLElement | null
    const el = campo.current
    if (el) {
      el.focus({ preventScroll: true })
      if (selecionarTexto) el.select()
      else el.setSelectionRange(el.value.length, el.value.length)
    }
    return () => {
      if (anterior && anterior !== document.body && document.contains(anterior)) anterior.focus({ preventScroll: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const escolher = useCallback(
    (p: ProdutoBusca | null | undefined) => {
      if (!p) return
      const t = interpretarTexto(textoAtual.current)
      aoEscolher(p, t.tipo === 'busca' ? t.quantidade : 1)
    },
    [aoEscolher],
  )

  async function confirmar() {
    if (entendido.tipo === 'cancelar') {
      aoCancelarItem?.(entendido.numero)
      return
    }
    if (entendido.tipo !== 'busca') return
    if (atualizado) {
      escolher(produto ?? linhas[0])
      return
    }
    // Enter antes da lista chegar (o leitor digita e aperta Enter de uma vez): só lança se bater exato.
    // Consulta própria, fora do contador de pedidos: a busca automática (60 ms depois da última tecla)
    // pode sair antes desta resposta e não pode descartá-la (máquina carregada perdia o lançamento).
    const enviado = textoAtual.current
    let r: ProdutoBusca[]
    try {
      r = await consulta.current(entendido.termo)
    } catch {
      void executar(entendido.termo) // mostra o erro na lista
      return
    }
    if (textoAtual.current !== enviado) return
    const exato = r.find((l) => l.exato)
    if (exato) escolher(exato)
    else void executar(entendido.termo)
  }

  function mover(passo: number | 'inicio' | 'fim') {
    if (linhas.length === 0) return
    const i = linhas.findIndex((l) => l.id === selecionada)
    let j: number
    if (passo === 'inicio') j = 0
    else if (passo === 'fim') j = linhas.length - 1
    else if (i < 0) j = passo > 0 ? 0 : linhas.length - 1
    else j = Math.max(0, Math.min(linhas.length - 1, i + passo))
    setSelecionada(linhas[j].id)
  }

  function aoTeclarNoCampo(e: KeyboardEvent<HTMLInputElement>) {
    const acoes: Record<string, () => void> = {
      Enter: () => void confirmar(),
      PageDown: () => mover(PAGINA),
      PageUp: () => mover(-PAGINA),
      Home: () => mover('inicio'),
      End: () => mover('fim'),
    }
    const fn = acoes[e.key]
    if (!fn || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    // Home e End só pegam a lista quando há lista; sem ela, continuam movendo o cursor no texto
    if ((e.key === 'Home' || e.key === 'End') && linhas.length === 0) return
    e.preventDefault()
    if (e.key === 'Enter' && e.repeat) return
    fn()
  }

  useTeclas({ Esc: () => aoFechar() }, { camada })

  const colunas: ColunaTabela<ProdutoBusca>[] = [
    { id: 'foto', titulo: '', largura: '40px', celula: (p) => <FotoProduto produto={p} /> },
    { id: 'produto', titulo: 'Produto', principal: true, celula: (p) => <span className="block truncate">{p.descricao}</span> },
    { id: 'preco', titulo: 'Preço', alinhar: 'direita', mono: true, largura: '88px', celula: (p) => reais(p.preco_venda, { simbolo: false }) },
    { id: 'estoque', titulo: 'Estoque', alinhar: 'direita', mono: true, largura: '64px', celula: (p) => <Disponivel p={p} /> },
    { id: 'id', titulo: 'ID', alinhar: 'direita', mono: true, largura: '64px', celula: (p) => p.codigo_formatado },
    { id: 'gtin', titulo: 'GTIN', alinhar: 'direita', mono: true, largura: '128px', ocultarNoTablet: true, celula: (p) => p.codigo_barras || '—' },
    { id: 'un', titulo: 'Un.', alinhar: 'centro', largura: '40px', celula: (p) => p.unidade },
  ]

  let lista: ReactNode
  if (!termo) {
    lista = entendido.tipo === 'quantidade_invalida' ? null : <Vazio>Digite o nome, o código de barras ou o número de cadastro</Vazio>
  } else if (erro && atualizado) {
    lista = (
      <Aviso tom="erro" titulo="Não foi possível buscar">
        {erro}
      </Aviso>
    )
  } else if (linhas.length === 0) {
    lista = <Vazio>{atualizado ? `Nenhum produto ativo encontrado para "${termo}"` : 'Buscando'}</Vazio>
  } else {
    lista = (
      <Tabela
        rotulo="Produtos encontrados"
        colunas={colunas}
        linhas={linhas}
        chave={(p) => p.id}
        selecionada={selecionada}
        aoSelecionar={(k) => setSelecionada(k)}
        aoAbrir={escolher}
        capturarSetas
        alturaLinha={56}
        cartao={(p) => ({
          titulo: p.descricao,
          sub: (
            <span className={cx('font-mono', p.disponivel <= 0 && 'text-erro')}>
              {p.codigo_formatado} · {p.unidade} · frente {p.disponivel}
            </span>
          ),
          direita: reais(p.preco_venda),
        })}
        className="min-h-full"
      />
    )
  }

  const conteudo = (
    <CamadaTeclas.Provider value={camada}>
      <div className="flex h-full min-h-0 flex-col gap-3 px-4 pt-4 pb-4 tablet:gap-3 tablet:px-5 computador:px-6">
        <BarraBusca
          ref={campo}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={aoTeclarNoCampo}
          aoMenu={aoMenu}
        />
        {entendido.tipo === 'quantidade_invalida' && <Aviso tom="erro" titulo={entendido.mensagem}>Ex.: 2*seda lança 2 unidades</Aviso>}
        <p aria-live="polite" className="sr-only">
          {atualizado && termo ? (linhas.length === 1 ? '1 produto' : `${linhas.length} produtos`) : ''}
        </p>
        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] items-start gap-4 tablet:grid-cols-[minmax(0,1fr)_minmax(0,418px)] computador:grid-cols-[minmax(0,1fr)_512px]">
          <div className="max-h-full min-h-0 overflow-y-auto rounded-cartao">{lista}</div>
          {tamanho !== 'celular' && produto && (
            <Detalhes produto={produto} quantidade={quantidade} aoLancar={() => escolher(produto)} />
          )}
        </div>
      </div>
    </CamadaTeclas.Provider>
  )

  return <SobreAVenda>{conteudo}</SobreAVenda>
}

function Disponivel({ p }: { p: ProdutoBusca }) {
  return <span className={p.disponivel <= 0 ? 'text-erro' : undefined}>{p.disponivel}</span>
}

function Vazio({ children }: { children: ReactNode }) {
  return <div className="rounded-cartao border border-linha bg-cartao px-4 py-10 text-center text-corpo text-apagado">{children}</div>
}

function Detalhes({ produto: p, quantidade, aoLancar }: { produto: ProdutoBusca; quantidade: number; aoLancar: () => void }) {
  const linhas: [string, ReactNode][] = [
    ['Cadastro', p.codigo_formatado],
    ['GTIN', p.codigo_barras || '—'],
    ['Unidade', p.unidade],
    ['Frente de loja', <Disponivel key="d" p={p} />],
  ]
  if (p.reservado > 0) linhas.push(['Reservado em outras vendas', p.reservado])
  linhas.push(['Fundo de loja', p.fundo])
  if (quantidade > 1) linhas.push(['Quantidade', `${quantidade} × ${reais(p.preco_venda, { simbolo: false })} = ${reais(p.preco_venda * quantidade, { simbolo: false })}`])
  return (
    <aside aria-label="Detalhes do produto" className="flex max-h-full min-h-0 flex-col gap-4 overflow-y-auto rounded-cartao border border-linha bg-cartao p-5">
      <FotoProduto produto={p} tamanho="grande" />
      <div className="flex flex-col gap-1">
        <h2 className="text-janela">{p.descricao}</h2>
        <p className="text-quadro">{reais(p.preco_venda)}</p>
      </div>
      <dl className="flex flex-col gap-2 text-celula">
        {linhas.map(([rotulo, valor]) => (
          <div key={rotulo} className="flex items-baseline justify-between gap-3">
            <dt className="text-secundario">{rotulo}</dt>
            <dd className="font-mono text-tinta">{valor}</dd>
          </div>
        ))}
      </dl>
      <Botao variante="principal" tecla="Enter" larguraTotal onClick={aoLancar} className="mt-auto">
        Lançar na venda
      </Botao>
    </aside>
  )
}

/**
 * Põe a busca exatamente por cima do <main> da moldura (a área da tela de venda): o topo, as abas e o
 * rodapé de teclas continuam à vista, como no FigCraft. Fora da moldura, cobre a janela toda.
 */
function SobreAVenda({ children }: { children: ReactNode }) {
  const marcador = useRef<HTMLSpanElement>(null)
  // já nasce no portal (o campo existe no 1º efeito da busca, para receber o foco); a medida vem antes da pintura
  const [alvo, setAlvo] = useState<{ app?: string; caixa: CSSProperties }>({ caixa: { inset: 0 } })

  useLayoutEffect(() => {
    const el = marcador.current
    const main = el?.closest('main') ?? null
    const app = el?.closest('[data-app]')?.getAttribute('data-app') ?? undefined
    const medir = () => {
      if (!main) return setAlvo({ app, caixa: { inset: 0 } })
      const r = main.getBoundingClientRect()
      setAlvo({ app, caixa: { top: r.top, left: r.left, width: r.width, height: r.height } })
    }
    medir()
    window.addEventListener('resize', medir)
    const obs = main && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(medir) : null
    if (main) obs?.observe(main)
    return () => {
      window.removeEventListener('resize', medir)
      obs?.disconnect()
    }
  }, [])

  return (
    <>
      <span ref={marcador} hidden />
      {typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Busca de produto"
            data-app={alvo.app}
            style={alvo.caixa}
            onKeyDown={prenderFoco}
            className="fixed z-40 overflow-hidden bg-fundo text-tinta"
          >
            {children}
          </div>,
          document.body,
        )}
    </>
  )
}

const FOCAVEIS = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Tab não sai da busca para a tela de trás. */
function prenderFoco(e: KeyboardEvent<HTMLDivElement>) {
  if (e.key !== 'Tab') return
  const lista = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(FOCAVEIS))
  if (lista.length === 0) return
  const primeiro = lista[0]
  const ultimo = lista[lista.length - 1]
  if (e.shiftKey && document.activeElement === primeiro) {
    e.preventDefault()
    ultimo.focus()
  } else if (!e.shiftKey && document.activeElement === ultimo) {
    e.preventDefault()
    primeiro.focus()
  }
}
