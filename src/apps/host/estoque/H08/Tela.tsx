// H08 · Cadastro de produto (cartão ES-02). Novo (/host/estoque/produtos/novo) ou edição (/host/estoque/produtos/<id>).
// Título e botões ficam sempre visíveis; só o meio rola. Esc ou Cancelar com alteração pergunta "Descartar alterações?".
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBlocker, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ErroRpc } from '@/lib/rpc'
import { useSessao } from '@/lib/sessao'
import { Aviso, Botao, Chave, Icone, SimNao, useTamanho, useTeclas } from '@/ui'
import { BlocoEstoque, BlocoFiscal, BlocoFoto, BlocoHistorico, BlocoIdentificacao, BlocoMovimentos, BlocoPreco, idCampo } from './blocos'
import { urlDaTela, urlProduto, type LocalEstoque } from './caminho'
import { carregarCadastros, carregarHistoricoPreco, carregarProduto, gerarCodigo, gravarProduto, idDaMarca, type Cadastros, type ProdutoDetalhe, type RegistroPreco } from './dados'
import { dataCurta } from './datas'
import { JanelaCategoria } from './JanelaCategoria'
import {
  ERRO_PARA_CAMPO,
  formatarCest,
  formatarNcm,
  lerNumero,
  margemDe,
  montarDados,
  padroesDaCategoria,
  recalcular,
  textoDinheiro,
  textoPct,
  validar,
  type CampoForm,
  type CampoPreco,
  type CategoriaFiscal,
  type Erros,
  type Formulario,
} from './regras'
import { enviarFotoProduto, urlFotoProduto } from '@/lib/supabase/fotos'

/** Limite do bucket produtos (Storage). */
export const TAMANHO_MAX_FOTO = 5 * 1024 * 1024

export const PERMISSAO_EDITAR = 'produtos.editar'

const NOME_LOCAL: Record<LocalEstoque, string> = { frente: 'Frente de loja', fundo: 'Fundo de loja' }

export function formularioVazio(local: LocalEstoque): Formulario {
  return {
    ativo: true,
    descricao: '',
    codigo_barras: '',
    referencia: '',
    categoria_id: '',
    marca: '',
    unidade: 'UN',
    fornecedor_id: '',
    custo: '',
    margem: '',
    venda: '',
    atacado: '',
    qtd_min_atacado: '',
    desconto_max: '0',
    estoque_inicial: '',
    local_inicial: local,
    minimo_frente: '0',
    minimo_fundo: '0',
    localizacao: '',
    ncm: '',
    cest: '',
    cfop: '',
    csosn: '',
    origem: '0',
    cst_ibscbs: '',
    cclass_trib: '',
  }
}

export function formularioDoProduto(p: ProdutoDetalhe, local: LocalEstoque): Formulario {
  return {
    ...formularioVazio(local),
    ativo: p.ativo,
    descricao: p.descricao,
    codigo_barras: p.codigo_barras ?? '',
    referencia: p.referencia ?? '',
    categoria_id: p.categoria_id ?? '',
    marca: p.marca ?? '',
    unidade: p.unidade,
    fornecedor_id: p.fornecedor_id ?? '',
    custo: textoDinheiro(p.custo),
    margem: textoPct(margemDe(p.custo, p.preco_venda)),
    venda: textoDinheiro(p.preco_venda),
    atacado: p.preco_atacado == null ? '' : textoDinheiro(p.preco_atacado),
    qtd_min_atacado: p.qtd_min_atacado == null ? '' : String(p.qtd_min_atacado),
    desconto_max: String(p.desconto_max_pct ?? 0).replace('.', ','),
    minimo_frente: String(p.minimo_frente ?? 0),
    minimo_fundo: String(p.minimo_fundo ?? 0),
    localizacao: p.localizacao ?? '',
    ncm: formatarNcm(p.ncm),
    cest: formatarCest(p.cest),
    cfop: p.cfop ?? '',
    csosn: p.csosn ?? '',
    origem: String(p.origem ?? 0),
    cst_ibscbs: p.cst_ibscbs ?? '',
    cclass_trib: p.cclass_trib ?? '',
  }
}

/** Iniciais para o quadro sem foto: "Isqueiro Clipper Largo" → "ICL" (marca, se houver: "CLI"). */
export function iniciaisDe(descricao: string, marca: string): string {
  const base = marca.trim() || descricao.trim()
  if (!base) return '—'
  const palavras = base.split(/\s+/).filter(Boolean)
  return (palavras.length === 1 ? palavras[0].slice(0, 3) : palavras.slice(0, 3).map((p) => p[0]).join('')).toUpperCase()
}

export default function Tela() {
  const { id = 'novo' } = useParams()
  // key: trocar de produto (ou sair do "novo" depois de salvar) começa a tela do zero
  return <Cadastro key={id} id={id} />
}

interface Foto {
  arquivo: File | null
  previa: string | null
  removida: boolean
}

function Cadastro({ id }: { id: string }) {
  const novo = id === 'novo'
  const navegar = useNavigate()
  const local = useLocation()
  const [busca] = useSearchParams()
  const localAberto: LocalEstoque = busca.get('local') === 'fundo' ? 'fundo' : 'frente'
  const { sessao, temPermissao } = useSessao()
  const lojaId = sessao?.loja.id ?? ''
  const leitura = !temPermissao(PERMISSAO_EDITAR)
  const tamanho = useTamanho()

  const [cadastros, setCadastros] = useState<Cadastros | null>(null)
  const [produto, setProduto] = useState<ProdutoDetalhe | null>(null)
  const [precos, setPrecos] = useState<RegistroPreco[]>([])
  const [erroCarga, setErroCarga] = useState<string | null>(null)
  const [form, setForm] = useState<Formulario>(() => formularioVazio(localAberto))
  const [inicial, setInicial] = useState<Formulario>(() => formularioVazio(localAberto))
  const [foto, setFoto] = useState<Foto>({ arquivo: null, previa: null, removida: false })
  const [erroFoto, setErroFoto] = useState<string | null>(null)
  const [erros, setErros] = useState<Erros>({})
  const [falha, setFalha] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(((local.state as { salvo?: string } | null)?.salvo) ?? null)
  const [salvando, setSalvando] = useState(false)
  const [gerando, setGerando] = useState(false)
  const [preenchidos, setPreenchidos] = useState<string[]>([])
  const [janelaCategoria, setJanelaCategoria] = useState<'nova' | 'editar' | null>(null)
  const margemExata = useRef<number | null>(null)
  const liberarSaida = useRef(false)

  // Carga ------------------------------------------------------------------
  useEffect(() => {
    let vivo = true
    if (!lojaId) return
    ;(async () => {
      try {
        const [cad, prod, hist] = await Promise.all([
          carregarCadastros(),
          novo ? Promise.resolve(null) : carregarProduto(id, lojaId),
          novo ? Promise.resolve([]) : carregarHistoricoPreco(id).catch(() => [] as RegistroPreco[]),
        ])
        if (!vivo) return
        setCadastros(cad)
        setProduto(prod)
        setPrecos(hist)
        if (prod) {
          const f = formularioDoProduto(prod, localAberto)
          setForm(f)
          setInicial(f)
          margemExata.current = margemDe(prod.custo, prod.preco_venda)
        }
      } catch (e) {
        if (vivo) setErroCarga(e instanceof ErroRpc ? e.message : 'Não foi possível abrir o cadastro')
      }
    })()
    return () => {
      vivo = false
    }
  }, [id, lojaId]) // eslint-disable-line react-hooks/exhaustive-deps

  // A foto escolhida e não salva some ao sair (libera a prévia da memória).
  useEffect(() => () => void (foto.previa && URL.revokeObjectURL(foto.previa)), [foto.previa])

  const alterado = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(inicial) || !!foto.arquivo || foto.removida,
    [form, inicial, foto],
  )

  // "Descartar alterações?" ao sair por qualquer caminho (Cancelar, Esc, menu, voltar do navegador).
  const bloqueio = useBlocker(({ currentLocation, nextLocation }) => alterado && !liberarSaida.current && currentLocation.pathname !== nextLocation.pathname)
  useEffect(() => {
    if (!alterado) return
    const antes = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', antes)
    return () => window.removeEventListener('beforeunload', antes)
  }, [alterado])

  // Edição -----------------------------------------------------------------
  const limparErro = (c: CampoForm) => setErros((e) => (e[c] ? { ...e, [c]: undefined } : e))

  const mudar = useCallback(<K extends CampoForm>(campo: K, valor: Formulario[K]) => {
    setForm((f) => ({ ...f, [campo]: valor }))
    limparErro(campo)
    setAviso(null)
    if (['ncm', 'cest', 'cfop', 'csosn'].includes(campo)) setPreenchidos((p) => p.filter((x) => x !== campo))
  }, [])

  const mudarPreco = (campo: CampoPreco, texto: string) => {
    setForm((f) => {
      const n = recalcular(f, campo, texto, campo === 'custo' ? margemExata.current : null)
      const c = lerNumero(n.custo)
      const v = lerNumero(n.venda)
      if (campo === 'margem') margemExata.current = lerNumero(n.margem)
      else if (c != null && v != null) margemExata.current = margemDe(c, v)
      return { ...f, ...n }
    })
    setErros((e) => ({ ...e, custo: undefined, margem: undefined, venda: undefined }))
    setAviso(null)
  }

  const escolherCategoria = (catId: string, lista = cadastros?.categorias ?? []) => {
    const cat = lista.find((c) => c.id === catId) ?? null
    const { campos, preenchidos: p } = padroesDaCategoria(cat, { ncm: form.ncm, cest: form.cest, cfop: form.cfop, csosn: form.csosn })
    setPreenchidos(p)
    setForm((f) => ({ ...f, categoria_id: catId, ...campos }))
    setErros((e) => ({ ...e, ncm: undefined, cest: undefined, cfop: undefined, csosn: undefined }))
    setAviso(null)
  }

  const categoriaSalva = (cat: CategoriaFiscal) => {
    const lista = [...(cadastros?.categorias ?? []).filter((c) => c.id !== cat.id), cat].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    setCadastros((c) => (c ? { ...c, categorias: lista } : c))
    setJanelaCategoria(null)
    escolherCategoria(cat.id, lista)
  }

  async function gerar() {
    setGerando(true)
    try {
      mudar('codigo_barras', await gerarCodigo())
    } catch (e) {
      setErros((x) => ({ ...x, codigo_barras: e instanceof ErroRpc ? e.message : 'Não foi possível gerar o código' }))
    } finally {
      setGerando(false)
    }
  }

  function escolherFoto(arquivo: File) {
    setErroFoto(null)
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(arquivo.type)) return setErroFoto('Foto em JPG, PNG ou WebP')
    if (arquivo.size > TAMANHO_MAX_FOTO) return setErroFoto('Foto com até 5 MB')
    setFoto({ arquivo, previa: URL.createObjectURL(arquivo), removida: false })
  }

  // Salvar -----------------------------------------------------------------
  async function salvar() {
    if (leitura || salvando || !cadastros) return
    const e = validar(form, novo)
    setFalha(null)
    setAviso(null)
    if (Object.keys(e).length) {
      setErros(e)
      setFalha('Confira os campos em vermelho')
      focar(Object.keys(e)[0] as CampoForm)
      return
    }
    setSalvando(true)
    try {
      const marcaId = await idDaMarca(form.marca, cadastros.marcas)
      const fotoAtual = foto.removida ? null : (produto?.foto_path ?? null)
      // O caminho da foto leva o id do produto: no cadastro novo, grava primeiro e manda a foto depois.
      let fotoPath = fotoAtual
      if (foto.arquivo && !novo) {
        try {
          fotoPath = await enviarFotoProduto(id, foto.arquivo)
        } catch (err) {
          setErroFoto(err instanceof Error ? err.message : 'Não foi possível enviar a foto')
          setFalha('A foto não foi enviada. Remova a foto nova para salvar o resto')
          return
        }
      }
      const salvoId = await gravarProduto(novo ? null : id, montarDados(form, { novo, marca_id: marcaId, foto_path: fotoPath }), lojaId)
      liberarSaida.current = true
      if (novo) {
        let salvo = 'Produto cadastrado'
        if (foto.arquivo) {
          try {
            const caminho = await enviarFotoProduto(salvoId, foto.arquivo)
            // segunda gravação só para ligar a foto (edição: não repete o estoque inicial)
            await gravarProduto(salvoId, montarDados(form, { novo: false, marca_id: marcaId, foto_path: caminho }), lojaId)
          } catch (err) {
            salvo = `Produto cadastrado sem a foto: ${err instanceof Error ? err.message : 'não foi possível enviar'}`
          }
        }
        navegar(urlProduto(salvoId, localAberto), { replace: true, state: { salvo } })
        return
      }
      const [prod, hist, cad] = await Promise.all([
        carregarProduto(id, lojaId),
        carregarHistoricoPreco(id).catch(() => precos),
        carregarCadastros().catch(() => cadastros),
      ])
      const f = formularioDoProduto(prod, localAberto)
      setProduto(prod)
      setPrecos(hist)
      setCadastros(cad)
      setForm(f)
      setInicial(f)
      setFoto({ arquivo: null, previa: null, removida: false })
      setPreenchidos([])
      setAviso('Alterações salvas')
      liberarSaida.current = false
    } catch (err) {
      if (err instanceof ErroRpc) {
        const campo = ERRO_PARA_CAMPO[err.codigo]
        if (campo) {
          setErros((x) => ({ ...x, [campo]: err.message }))
          focar(campo)
        }
        setFalha(campo ? 'Confira os campos em vermelho' : err.message)
      } else setFalha('Não foi possível salvar. Tente de novo')
    } finally {
      setSalvando(false)
    }
  }

  function focar(c: CampoForm) {
    requestAnimationFrame(() => document.getElementById(idCampo(c))?.focus())
  }

  const urlEstoque = urlDaTela('H06', { local: localAberto })
  function cancelar() {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) navegar(-1)
    else navegar(urlEstoque ?? '/host')
  }

  useTeclas(
    {
      Esc: () => cancelar(),
      Enter: (e) => {
        const alvo = e.target as HTMLElement | null
        if (alvo?.tagName === 'TEXTAREA' || alvo?.tagName === 'SELECT' || alvo?.getAttribute('role') === 'combobox') return false
        if (leitura) return false
        void salvar()
      },
    },
    { tambemEmCampo: true, ativo: !bloqueio.location },
  )

  // Desenho ----------------------------------------------------------------
  if (erroCarga) {
    return (
      <div className="flex max-w-[560px] flex-col gap-4">
        <Aviso tom="erro" titulo={erroCarga} />
        <div>
          <Botao icone="seta-esquerda" onClick={cancelar}>
            Voltar
          </Botao>
        </div>
      </div>
    )
  }
  if (!cadastros || (!novo && !produto)) {
    return (
      <div aria-busy="true" className="py-10 text-celula text-apagado">
        Carregando cadastro
      </div>
    )
  }

  const categoria = cadastros.categorias.find((c) => c.id === form.categoria_id) ?? null
  const urlFoto = foto.previa ?? (foto.removida ? null : urlFotoProduto(produto?.foto_path))
  const irPara = (url: string) => navegar(url)
  const prodId = produto?.id ?? null
  const titulo = novo ? form.descricao.trim() || 'Novo produto' : form.descricao.trim() || produto!.descricao

  const blocoIdent = (
    <BlocoIdentificacao
      form={form}
      erros={erros}
      mudar={mudar}
      leitura={leitura}
      cadastros={cadastros}
      gerando={gerando}
      aoGerar={() => void gerar()}
      aoEscolherCategoria={(c) => escolherCategoria(c)}
      aoNovaCategoria={() => setJanelaCategoria('nova')}
    />
  )
  const blocoPreco = <BlocoPreco form={form} erros={erros} mudar={mudar} leitura={leitura} aoMudarPreco={mudarPreco} />
  const blocoFiscal = (
    <BlocoFiscal
      form={form}
      erros={erros}
      mudar={mudar}
      leitura={leitura}
      cadastros={cadastros}
      preenchidos={preenchidos}
      categoriaNome={categoria?.nome ?? null}
      aoVerCategoria={categoria && !leitura ? () => setJanelaCategoria('editar') : null}
    />
  )
  const blocoFoto = (
    <BlocoFoto
      url={urlFoto}
      pendente={!!foto.arquivo}
      iniciais={iniciaisDe(form.descricao, form.marca)}
      leitura={leitura}
      erro={erroFoto}
      aoEscolher={escolherFoto}
      aoRemover={() => {
        setErroFoto(null)
        setFoto({ arquivo: null, previa: null, removida: !!produto?.foto_path })
      }}
    />
  )
  const blocoEstoque = (
    <BlocoEstoque
      form={form}
      erros={erros}
      mudar={mudar}
      leitura={leitura}
      produto={produto}
      linkEntrada={prodId ? urlDaTela('H09', { produto: prodId, tipo: 'entrada', local: localAberto }) : null}
      linkSaida={prodId ? urlDaTela('H09', { produto: prodId, tipo: 'saida', local: localAberto }) : null}
      irPara={irPara}
    />
  )
  const blocoHistorico = produto && (
    <BlocoHistorico
      produto={produto}
      precos={precos}
      irPara={irPara}
      linkRelatorio={(t) => urlDaTela('H24', { r: t === 'custo' ? 'historico-custo' : 'precos-alterados', prod: produto.id })}
    />
  )
  const blocoMov = produto && (
    <BlocoMovimentos
      produto={produto}
      irPara={irPara}
      linkRelatorio={urlDaTela('H24', { r: 'entrada-saida-estoque', prod: produto.id })}
      linkRastrear={urlDaTela('H11', { produto: produto.id, local: localAberto })}
    />
  )

  return (
    <div className="pb-[88px] tablet:pb-0" data-testid="h08">
      {/* Cabeçalho fixo: título, quem cadastrou, Produto ativo, Cancelar e Salvar */}
      <header className="-mx-4 border-b border-linha bg-fundo px-4 pb-4 tablet:sticky tablet:top-14 tablet:z-20 tablet:-mx-0 tablet:-mt-7 tablet:px-0 tablet:pt-3">
        <button
          type="button"
          onClick={() => (urlEstoque ? navegar(urlEstoque) : cancelar())}
          className="inline-flex min-h-10 items-center gap-1 text-celula text-secundario hover:text-tinta computador:min-h-6"
        >
          <Icone nome="seta-esquerda" className="size-3.5" />
          Estoque · {NOME_LOCAL[localAberto]}
        </button>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="truncate text-pagina-celular text-tinta tablet:text-pagina">{titulo}</h1>
            <p className="mt-1 text-meta text-secundario" data-testid="h08-meta">
              {novo ? (
                <>O código é gerado ao salvar · cadastro por {sessao?.usuario.nome}</>
              ) : (
                <>
                  Código <span className="font-mono">{produto!.codigo_formatado}</span> · cadastrado em {dataCurta(produto!.criado_em)}
                  {produto!.criado_por_nome ? ` por ${produto!.criado_por_nome}` : ''} · última alteração {dataCurta(produto!.atualizado_em)}
                  {produto!.atualizado_por_nome ? ` por ${produto!.atualizado_por_nome}` : ''}
                </>
              )}
            </p>
          </div>
          <div className="hidden shrink-0 gap-3 tablet:flex">
            <Botao tecla="Esc" onClick={cancelar}>
              Cancelar
            </Botao>
            {!leitura && (
              <Botao variante="principal" tecla="Enter" onClick={() => void salvar()} disabled={salvando}>
                {salvando ? 'Salvando' : 'Salvar'}
              </Botao>
            )}
          </div>
        </div>
        <Chave
          className="mt-2"
          ligada={form.ativo}
          aoMudar={(v) => mudar('ativo', v)}
          desativada={leitura}
          rotulo="Produto ativo"
          sub={form.ativo ? undefined : 'Inativo não aparece no caixa nem na loja'}
        />
      </header>

      <div className="mt-4 flex flex-col gap-3 tablet:mt-5">
        {leitura && (
          <Aviso tom="info" titulo="Só leitura">
            O seu perfil vê o cadastro, mas não cadastra nem edita produtos.
          </Aviso>
        )}
        {falha && <Aviso tom="erro" titulo={falha} />}
        {aviso && <Aviso tom={aviso.includes('sem a foto') ? 'aviso' : 'positivo'} titulo={aviso} />}
      </div>

      {tamanho === 'celular' ? (
        <div className="mt-3 flex flex-col gap-3">
          {blocoIdent}
          {blocoPreco}
          {blocoEstoque}
          {blocoFiscal}
          {blocoFoto}
          {blocoHistorico}
          {blocoMov}
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,400px)] items-start gap-4 computador:grid-cols-[minmax(0,1fr)_minmax(0,466px)]">
          <div className="flex min-w-0 flex-col gap-4">
            {blocoIdent}
            {blocoPreco}
            {blocoFiscal}
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            {blocoFoto}
            {blocoEstoque}
            {blocoHistorico}
            {blocoMov}
          </div>
        </div>
      )}

      {/* Celular: Cancelar e Salvar fixos embaixo */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex gap-3 border-t border-linha bg-cartao px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] tablet:hidden">
        <Botao className="flex-1" onClick={cancelar}>
          Cancelar
        </Botao>
        {!leitura && (
          <Botao className="flex-1" variante="principal" onClick={() => void salvar()} disabled={salvando}>
            {salvando ? 'Salvando' : 'Salvar'}
          </Botao>
        )}
      </div>

      <JanelaCategoria
        aberta={janelaCategoria !== null}
        categoria={janelaCategoria === 'editar' ? categoria : null}
        aoFechar={() => setJanelaCategoria(null)}
        aoSalvar={categoriaSalva}
      />

      <SimNao
        aberta={bloqueio.state === 'blocked'}
        titulo="Alterações não salvas"
        pergunta="Descartar alterações?"
        detalhe="O que foi digitado neste cadastro (e a foto escolhida) se perde."
        rotuloSim="Descartar"
        rotuloNao="Continuar editando"
        perigo
        aoSim={() => bloqueio.proceed?.()}
        aoNao={() => bloqueio.reset?.()}
      />
    </div>
  )
}
