// H21 Fornecedores (RT-05): lista com busca, Novo e Editar. Computador e tablet: lista e painel lado a lado;
// celular: o toque abre o formulário numa folha. CNPJ conferido e sem repetir; excluir tira dos produtos.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ErroRpc } from '@/lib/rpc'
import { Aviso, Botao, Campo, Janela, SimNao, Tabela, cx, useTamanho } from '@/ui'
import { fonteH21 } from './fonte'
import { Formulario } from './Formulario'
import { cidadeUf, filtrar, mascaraCnpj, ondeFica, ordenar, plural, type ErrosFornecedor, type FormFornecedor, type Fornecedor } from './regras'

type Modo = { tipo: 'editar'; id: string } | { tipo: 'novo' }

export default function TelaFornecedores() {
  const tamanho = useTamanho()
  const celular = tamanho === 'celular'
  const [lista, setLista] = useState<Fornecedor[] | null>(null)
  const [erroCarga, setErroCarga] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [modo, setModo] = useState<Modo | null>(null)
  const [janela, setJanela] = useState(false)
  const [produtos, setProdutos] = useState<Record<string, number>>({})
  const [mensagem, setMensagem] = useState<{ tom: 'positivo' | 'erro'; titulo: string } | null>(null)
  // Há algo digitado e não salvo: trocar de fornecedor (ou fechar a folha) pede confirmação.
  const sujo = useRef(false)
  const [descartar, setDescartar] = useState<{ seguir: () => void } | null>(null)
  const seguirOuPerguntar = (seguir: () => void) => (sujo.current ? setDescartar({ seguir }) : seguir())

  const carregar = useCallback(async () => {
    try {
      setErroCarga(null)
      const l = ordenar(await fonteH21().listar())
      setLista(l)
      return l
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : 'Erro no servidor')
      return null
    }
  }, [])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const visiveis = useMemo(() => (lista ? filtrar(lista, busca) : []), [lista, busca])
  const emPainel = !celular
  // Computador e tablet: o painel abre no primeiro da lista (como no desenho) e daí fica no que foi escolhido.
  // A escolha é guardada, então buscar no meio de uma edição não troca o fornecedor nem perde o que foi digitado.
  useEffect(() => {
    if (emPainel && lista && !modo && lista[0]) setModo({ tipo: 'editar', id: lista[0].id })
  }, [emPainel, lista, modo])
  const escolhido = lista && modo?.tipo === 'editar' ? (lista.find((f) => f.id === modo.id) ?? null) : null
  const atual: Fornecedor | null = modo?.tipo === 'novo' ? null : escolhido
  const painelNovo = modo?.tipo === 'novo'

  // Quantos produtos usam o fornecedor do painel.
  useEffect(() => {
    const id = atual?.id
    if (!id || produtos[id] !== undefined) return
    let vivo = true
    fonteH21()
      .produtosLigados(id)
      .then((n) => vivo && setProdutos((p) => ({ ...p, [id]: n })))
      .catch(() => undefined)
    return () => {
      vivo = false
    }
  }, [atual?.id, produtos])

  async function salvar(id: string | null, f: FormFornecedor): Promise<ErrosFornecedor | void> {
    try {
      const novo = await fonteH21().salvar(id, f)
      await carregar()
      setModo({ tipo: 'editar', id: novo })
      setJanela(false)
      setMensagem({ tom: 'positivo', titulo: id ? 'Fornecedor salvo' : 'Fornecedor criado' })
    } catch (e) {
      const codigo = e instanceof ErroRpc ? e.codigo : 'erro'
      if (codigo === 'fornecedor_inexistente') void carregar()
      return { [ondeFica(codigo)]: e instanceof Error ? e.message : 'Erro no servidor' }
    }
  }

  async function excluir(f: Fornecedor): Promise<string | void> {
    try {
      await fonteH21().excluir(f.id)
      await carregar()
      setModo(null)
      setJanela(false)
      setProdutos((p) => {
        const { [f.id]: _fora, ...resto } = p
        void _fora
        return resto
      })
      setMensagem({ tom: 'positivo', titulo: 'Fornecedor excluído' })
    } catch (e) {
      return e instanceof Error ? e.message : 'Erro no servidor'
    }
  }

  function escolher(f: Fornecedor) {
    if (modo?.tipo === 'editar' && modo.id === f.id && emPainel) return
    seguirOuPerguntar(() => {
      setModo({ tipo: 'editar', id: f.id })
      setMensagem(null)
      if (celular) setJanela(true)
    })
  }

  function novo() {
    if (painelNovo && emPainel) return
    seguirOuPerguntar(() => {
      setModo({ tipo: 'novo' })
      setMensagem(null)
      if (celular) setJanela(true)
    })
  }

  const sub = lista ? (busca.trim() ? `${visiveis.length} de ${plural(lista.length, 'fornecedor', 'fornecedores')}` : plural(lista.length, 'fornecedor', 'fornecedores')) : ''

  if (!lista) {
    return (
      <div className="flex flex-col gap-5">
        <Cabecalho sub={sub} />
        {erroCarga ? (
          <Aviso tom="erro" titulo="Não foi possível carregar os fornecedores" acao={<Botao tamanho="compacto" onClick={() => void carregar()}>Tentar de novo</Botao>}>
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

  const painelTitulo = painelNovo ? 'Novo fornecedor' : 'Editar fornecedor'

  return (
    <div className="flex flex-col gap-5">
      <Cabecalho
        sub={sub}
        direita={
          <Botao variante="principal" icone="mais" onClick={novo} className="max-tablet:w-full">
            Novo fornecedor
          </Botao>
        }
      />
      {mensagem && (
        <Aviso tom={mensagem.tom} titulo={mensagem.titulo} acao={<Botao tamanho="compacto" variante="fantasma" onClick={() => setMensagem(null)}>Fechar</Botao>} />
      )}

      <div className={cx('grid gap-4', emPainel && 'grid-cols-[minmax(0,1fr)_340px] items-start computador:grid-cols-[minmax(0,1fr)_380px]')}>
        <div className="flex min-w-0 flex-col gap-4">
          <Campo aria-label="Buscar fornecedor" placeholder="Razão social, CNPJ ou cidade" icone="busca" value={busca} onChange={(e) => setBusca(e.target.value)} autoComplete="off" />
          <Tabela
            rotulo="Fornecedores"
            colunas={[
              { id: 'razao', titulo: 'Razão social', celula: (f) => f.razao_social, principal: true, largura: 'minmax(0,2fr)' },
              { id: 'cnpj', titulo: 'CNPJ', celula: (f) => (f.cnpj ? mascaraCnpj(f.cnpj) : ''), mono: true, largura: '170px', ocultarNoTablet: true },
              { id: 'contato', titulo: 'Contato', celula: (f) => f.contato ?? '', largura: 'minmax(0,1fr)', ocultarNoTablet: true },
              { id: 'cidade', titulo: 'Cidade', celula: (f) => cidadeUf(f), largura: 'minmax(0,1fr)' },
            ]}
            linhas={visiveis}
            chave={(f) => f.id}
            selecionada={painelNovo ? null : (atual?.id ?? null)}
            aoSelecionar={(_c, f) => escolher(f)}
            aoAbrir={escolher}
            cartao={(f) => ({ titulo: f.razao_social, sub: [f.cnpj ? mascaraCnpj(f.cnpj) : null, cidadeUf(f)].filter(Boolean).join(' · ') })}
            vazio={<p className="py-8 text-center text-celula text-apagado">{lista.length === 0 ? 'Nenhum fornecedor cadastrado' : 'Nenhum fornecedor encontrado'}</p>}
          />
        </div>

        {emPainel && (
          <aside aria-label={painelTitulo} className="sticky top-4 flex min-h-[560px] min-w-0 flex-col rounded-cartao border border-linha bg-cartao px-5 py-4">
            <h2 className="mb-3 text-destaque">{painelTitulo}</h2>
            {painelNovo || atual ? (
              <Formulario
                key={painelNovo ? 'novo' : atual!.id + JSON.stringify(atual)}
                fornecedor={painelNovo ? null : atual}
                todos={lista}
                produtos={atual ? produtos[atual.id] : undefined}
                focar={painelNovo}
                aoSalvar={(f) => salvar(painelNovo ? null : atual!.id, f)}
                aoExcluir={painelNovo ? undefined : () => excluir(atual!)}
                aoCancelar={painelNovo ? () => seguirOuPerguntar(() => setModo(null)) : undefined}
                aoMudarSujo={(s) => (sujo.current = s)}
              />
            ) : (
              <p className="my-auto text-center text-celula text-apagado">Nenhum fornecedor para editar</p>
            )}
          </aside>
        )}
      </div>

      {celular && janela && (
        <Janela aberta titulo={painelNovo ? 'Novo fornecedor' : 'Editar fornecedor'} aoFechar={() => seguirOuPerguntar(() => setJanela(false))}>
          <Formulario
            fornecedor={painelNovo ? null : escolhido}
            todos={lista}
            produtos={escolhido ? produtos[escolhido.id] : undefined}
            focar={painelNovo}
            aoSalvar={(f) => salvar(painelNovo ? null : escolhido!.id, f)}
            aoExcluir={painelNovo || !escolhido ? undefined : () => excluir(escolhido)}
            aoMudarSujo={(s) => (sujo.current = s)}
          />
        </Janela>
      )}
      <SimNao
        aberta={!!descartar}
        titulo="Alterações não salvas"
        pergunta="Descartar o que foi digitado?"
        detalhe="O fornecedor aberto tem alterações que ainda não foram salvas."
        rotuloSim="Descartar"
        rotuloNao="Continuar editando"
        perigo
        aoSim={() => {
          const d = descartar
          sujo.current = false
          setDescartar(null)
          d?.seguir()
        }}
        aoNao={() => setDescartar(null)}
      />
    </div>
  )
}

function Cabecalho({ sub, direita }: { sub: string; direita?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 tablet:flex-row tablet:items-start tablet:justify-between">
      <div>
        <h1 className="text-pagina-celular font-medium tablet:text-pagina">Fornecedores</h1>
        <p className="mt-1 text-celula text-secundario">{sub}</p>
      </div>
      {direita}
    </div>
  )
}
