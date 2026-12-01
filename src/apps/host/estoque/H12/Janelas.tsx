// Janelas do H12: escolher o produto de um item sem ligação e cadastrar o produto novo que veio na nota.
import { useEffect, useRef, useState } from 'react'
import { Aviso, Botao, Campo, CampoSelecao, Janela, reais } from '@/ui'
import { lerDinheiro } from '../H09/regras'
import { cadastrarProduto, procurarProdutos, type ProdutoMov } from './dados'
import { dadosFiscaisDaNota, errosFiscais, nomeSugerido, unidadeDoCadastro, type ItemNota } from './regras'

export function JanelaEscolher({ lojaId, item, aoEscolher, aoFechar }: { lojaId: string; item: ItemNota; aoEscolher: (p: ProdutoMov) => void; aoFechar: () => void }) {
  const [texto, setTexto] = useState(item.gtin ?? '')
  const [lista, setLista] = useState<ProdutoMov[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const pedido = useRef(0)

  useEffect(() => {
    const t = texto.trim()
    if (t.length < 2) {
      setLista(null)
      return
    }
    const n = ++pedido.current
    const espera = setTimeout(() => {
      procurarProdutos(lojaId, t)
        .then((l) => {
          if (n === pedido.current) {
            setLista(l)
            setErro(null)
          }
        })
        .catch((e) => n === pedido.current && setErro(e instanceof Error ? e.message : 'Não foi possível buscar'))
    }, 250)
    return () => clearTimeout(espera)
  }, [texto, lojaId])

  return (
    <Janela aberta titulo="Escolher produto" aoFechar={aoFechar} largura={560} rodape={<Botao onClick={aoFechar}>Voltar</Botao>}>
      <div className="flex flex-col gap-3">
        <p className="text-celula text-secundario">
          Item da nota: <span className="text-tinta">{item.descricao}</span>
        </p>
        <Campo type="search" icone="busca" aria-label="Buscar produto" placeholder="Código, EAN, referência ou nome" value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" data-autofoco />
        {erro && <Aviso tom="erro" titulo={erro} />}
        {lista && lista.length === 0 && <p className="py-4 text-center text-celula text-apagado">Nenhum produto encontrado</p>}
        {lista && lista.length > 0 && (
          <ul aria-label="Produtos encontrados" className="flex flex-col">
            {lista.map((p) => (
              <li key={p.id} className="border-t border-linha first:border-t-0">
                <button type="button" onClick={() => aoEscolher(p)} className="flex min-h-14 w-full items-center justify-between gap-3 px-1 py-2 text-left hover:bg-campo">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-corpo text-tinta">{p.descricao}</span>
                    <span className="truncate font-mono text-meta text-apagado">
                      {p.codigo_formatado}
                      {p.codigo_barras ? ` · ${p.codigo_barras}` : ''}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-meta text-apagado">
                    Frente {p.frente} · Fundo {p.fundo}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Janela>
  )
}

interface FormNovo {
  descricao: string
  codigo_barras: string
  unidade: string
  custo: string
  venda: string
  ncm: string
  cest: string
}

export function JanelaCadastrar({
  lojaId,
  item,
  executar,
  aoCadastrar,
  aoFechar,
}: {
  lojaId: string
  item: ItemNota
  /** Grava com a senha de quem tem permissão, se o banco pedir (produtos.editar). */
  executar: <T>(acao: string, motivo: string, gravar: (token: string | null) => Promise<T>) => Promise<T>
  aoCadastrar: (id: string, nome: string) => void
  aoFechar: () => void
}) {
  const fiscal = dadosFiscaisDaNota(item)
  const [f, setF] = useState<FormNovo>({
    descricao: nomeSugerido(item.descricao),
    codigo_barras: item.gtin ?? '',
    unidade: unidadeDoCadastro(item.unidade),
    custo: item.valor_unitario.toFixed(2).replace('.', ','),
    venda: '',
    ncm: fiscal.ncm,
    cest: fiscal.cest,
  })
  const [erros, setErros] = useState<Partial<Record<keyof FormNovo | 'geral', string>>>({})
  const [gravando, setGravando] = useState(false)
  const mudar = (k: keyof FormNovo, v: string) => {
    setF((x) => ({ ...x, [k]: v }))
    setErros((e) => ({ ...e, [k]: undefined, geral: undefined }))
  }

  async function salvar() {
    const custo = lerDinheiro(f.custo)
    const venda = lerDinheiro(f.venda)
    const e: typeof erros = {}
    if (!f.descricao.trim()) e.descricao = 'Informe a descrição'
    if (custo == null || custo <= 0) e.custo = 'O custo precisa ser maior que zero'
    if (venda == null || venda <= 0) e.venda = 'Informe o preço de venda'
    else if (custo != null && venda < custo) e.venda = `O preço não pode ficar abaixo do custo (${reais(custo)})`
    Object.assign(e, errosFiscais(f.ncm, f.cest))
    setErros(e)
    if (Object.values(e).some(Boolean)) return
    setGravando(true)
    try {
      const id = await executar('produtos.editar', `Cadastrar ${f.descricao.trim()} (nota de compra)`, (token) =>
        cadastrarProduto(lojaId, { descricao: f.descricao, codigo_barras: f.codigo_barras, unidade: f.unidade, custo: custo!, preco_venda: venda!, ncm: f.ncm, cest: f.cest, origem: fiscal.origem }, token),
      )
      aoCadastrar(id, f.descricao.trim())
    } catch (x) {
      setErros({ geral: x instanceof Error ? x.message : 'Não foi possível cadastrar' })
    } finally {
      setGravando(false)
    }
  }

  return (
    <Janela
      aberta
      titulo="Cadastrar produto novo"
      aoFechar={aoFechar}
      largura={560}
      rodape={
        <>
          <Botao onClick={aoFechar}>Voltar</Botao>
          <Botao variante="principal" onClick={() => void salvar()} disabled={gravando}>
            {gravando ? 'Cadastrando' : 'Cadastrar'}
          </Botao>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {erros.geral && <Aviso tom="erro" titulo={erros.geral} />}
        <Campo rotulo="Descrição" value={f.descricao} onChange={(e) => mudar('descricao', e.target.value)} erro={erros.descricao} autoComplete="off" data-autofoco />
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Código de barras" mono inputMode="numeric" value={f.codigo_barras} onChange={(e) => mudar('codigo_barras', e.target.value.replace(/\D/g, ''))} autoComplete="off" />
          <CampoSelecao rotulo="Unidade" value={f.unidade} onChange={(e) => mudar('unidade', e.target.value)}>
            {['UN', 'CX', 'PCT', 'KIT', 'PAR'].map((u) => (
              <option key={u}>{u}</option>
            ))}
          </CampoSelecao>
          <Campo rotulo="Custo (da nota)" mono inputMode="decimal" value={f.custo} onChange={(e) => mudar('custo', e.target.value)} erro={erros.custo} autoComplete="off" />
          <Campo rotulo="Preço de venda" mono inputMode="decimal" value={f.venda} onChange={(e) => mudar('venda', e.target.value)} erro={erros.venda} autoComplete="off" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="NCM (opcional)" mono inputMode="numeric" maxLength={8} value={f.ncm} onChange={(e) => mudar('ncm', e.target.value.replace(/\D/g, ''))} erro={erros.ncm} autoComplete="off" />
          <Campo rotulo="CEST (opcional)" mono inputMode="numeric" maxLength={7} value={f.cest} onChange={(e) => mudar('cest', e.target.value.replace(/\D/g, ''))} erro={erros.cest} autoComplete="off" />
        </div>
        <p className="text-meta text-apagado">O produto nasce fora do site, com os dados fiscais pendentes. CSOSN, CFOP e o resto completam-se no cadastro.</p>
      </div>
    </Janela>
  )
}
