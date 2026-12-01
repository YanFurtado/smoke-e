// H12 · Importar XML de compra (cartão ES-06). Janela por cima da lista do estoque: arrasta ou escolhe o XML da
// NF-e, o banco lê fornecedor, número, data, valor e itens (e liga por código de barras ou código do fornecedor),
// cada item sem ligação é escolhido, cadastrado ou fica de fora, e Dar entrada grava tudo numa transação só:
// estoque do destino (Fundo já marcado), custo com histórico, fornecedor, conta a pagar com vencimento editável.
import { lazy, Suspense, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ErroRpc } from '@/lib/rpc'
import { useSessao } from '@/lib/sessao'
import { Aviso, Botao, Campo, Icone, numero, Opcao, reais, SimNao, Janela, useTeclas } from '@/ui'
import { urlDaTela, urlProduto } from '../H08/caminho'
import { useAutorizacao } from '../_comum/autorizacao'
import { dataBr as dataBrLocal, NOME_LOCAL, noLocal, type LocalEstoque } from '../_comum/locais'
import { darEntrada, dataDeHoje, lerArquivoXml, lerNota, type XmlCompraLido } from './dados'
import { ItensDaNota } from './Itens'
import { JanelaCadastrar, JanelaEscolher } from './Janelas'
import { dataBr, diasEntre, erroVencimento, formatarCnpj, formatarNumeroNota, isoDeBr, mascaraData, montarItens, motivoDeNaoEntrar, novosDaNota, pendencias, vencimentoPadrao, type Escolha, type ItemNota } from './regras'

// A lista do estoque fica atrás da janela, como na prévia.
const ListaEstoque = lazy(() => import('../H06/Tela'))

interface Resultado {
  novos: { id: string; nome: string }[]
  numero: string
  entraram: number
  destino: LocalEstoque
  valor: number
  vencimento: string
}

export default function Tela() {
  const navegar = useNavigate()
  const { sessao } = useSessao()
  const lojaId = sessao?.loja.id ?? ''
  const { executar, janela: janelaSenha } = useAutorizacao(lojaId)
  const entrada = useRef<HTMLInputElement>(null)

  const [nomeArquivo, setNomeArquivo] = useState<string | null>(null)
  const [xml, setXml] = useState<string | null>(null)
  const [nota, setNota] = useState<XmlCompraLido | null>(null)
  const [lendo, setLendo] = useState(false)
  const [erroLeitura, setErroLeitura] = useState<string | null>(null)
  const [arrastando, setArrastando] = useState(false)
  const [escolhas, setEscolhas] = useState<Record<number, Escolha>>({})
  const [destino, setDestino] = useState<LocalEstoque>('fundo')
  const [vencTexto, setVencTexto] = useState('')
  const vencimento = isoDeBr(vencTexto)
  const [escolhendo, setEscolhendo] = useState<ItemNota | null>(null)
  const [cadastrando, setCadastrando] = useState<ItemNota | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [erroEntrada, setErroEntrada] = useState<string | null>(null)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [descartar, setDescartar] = useState(false)

  const urlEstoque = urlDaTela('H06') ?? '/host'
  const sair = () => navegar(urlEstoque)
  // Com uma nota lida e ainda não gravada, fechar pergunta antes de perder as escolhas.
  const fechar = () => (nota && !resultado && !enviando ? setDescartar(true) : sair())

  async function abrirArquivo(arquivo: File | undefined | null) {
    if (!arquivo) return
    setErroLeitura(null)
    if (!/\.xml$/i.test(arquivo.name) && !/xml/i.test(arquivo.type)) return setErroLeitura('Escolha o arquivo XML da NF-e')
    setLendo(true)
    try {
      const texto = await lerArquivoXml(arquivo)
      const lida = await lerNota(lojaId, texto)
      // Sem emissão na nota, o prazo conta de hoje; hoje é a data do servidor (nunca a do computador).
      const base = lida.data_emissao ?? (await dataDeHoje().catch(() => null))
      if (!base) throw new Error('Não foi possível obter a data do servidor para sugerir o vencimento. Tente de novo')
      setXml(texto)
      setNomeArquivo(arquivo.name)
      setNota(lida)
      setEscolhas({})
      setDestino('fundo')
      setVencTexto(dataBr(vencimentoPadrao(lida.data_emissao, base)))
      setErroEntrada(null)
    } catch (e) {
      setErroLeitura(e instanceof Error && e.message ? e.message : 'Não foi possível ler o arquivo')
    } finally {
      setLendo(false)
      if (entrada.current) entrada.current.value = ''
    }
  }

  const aoEscolherArquivo = (e: ChangeEvent<HTMLInputElement>) => void abrirArquivo(e.target.files?.[0])
  const aoSoltar = (e: DragEvent) => {
    e.preventDefault()
    setArrastando(false)
    void abrirArquivo(e.dataTransfer.files?.[0])
  }

  const decidir = (n: number, e: Escolha | null) =>
    setEscolhas((m) => {
      const { [n]: _, ...resto } = m
      return e ? { ...resto, [n]: e } : resto
    })

  const motivoNao = nota ? motivoDeNaoEntrar(nota, escolhas, vencimento) : null
  const erroVenc = nota && vencTexto.length === 10 ? erroVencimento(vencimento, nota.data_emissao) : null
  const p = nota ? pendencias(nota.itens, escolhas) : null

  async function confirmar() {
    if (!nota || !xml || motivoNao || enviando) return
    setEnviando(true)
    setErroEntrada(null)
    try {
      await darEntrada({ lojaId, xml, itens: montarItens(nota.itens, escolhas), destino, vencimento })
      setResultado({ novos: novosDaNota(nota.itens, escolhas), numero: nota.numero, entraram: p?.entram ?? 0, destino, valor: nota.valor_total, vencimento })
    } catch (e) {
      // nota repetida (resposta perdida e novo toque): o banco já tem a nota; o aviso de nota importada explica
      if (e instanceof ErroRpc && e.codigo === 'nota_repetida') setNota({ ...nota, ja_importada: true })
      else setErroEntrada(e instanceof ErroRpc ? e.message : 'Não foi possível dar entrada. Tente de novo')
    } finally {
      setEnviando(false)
    }
  }

  function limpar() {
    setNota(null)
    setXml(null)
    setNomeArquivo(null)
    setEscolhas({})
    setResultado(null)
    setErroEntrada(null)
    setErroLeitura(null)
  }

  const conteudo = !nota ? (
    <Dropzone lendo={lendo} erro={erroLeitura} arrastando={arrastando} setArrastando={setArrastando} aoSoltar={aoSoltar} escolher={() => entrada.current?.click()} />
  ) : resultado ? (
    <Concluido r={resultado} completar={(id) => navegar(urlProduto(id))} />
  ) : (
    <Conferir
      nota={nota}
      nomeArquivo={nomeArquivo ?? ''}
      erroLeitura={erroLeitura}
      trocarArquivo={() => entrada.current?.click()}
      escolhas={escolhas}
      acoes={{
        escolher: setEscolhendo,
        cadastrar: setCadastrando,
        deixarDeFora: (i) => decidir(i.n_item, { tipo: 'fora' }),
        voltar: (i) => decidir(i.n_item, null),
      }}
      destino={destino}
      setDestino={setDestino}
      vencimentoTexto={vencTexto}
      setVencimentoTexto={setVencTexto}
      diasDoVencimento={nota.data_emissao && vencimento && !erroVenc ? diasEntre(nota.data_emissao, vencimento) : null}
      erroVencimento={erroVenc}
      motivoNao={motivoNao}
      erroEntrada={erroEntrada}
      aoConfirmar={() => void confirmar()}
    />
  )

  const rodape = resultado ? (
    <>
      <Botao onClick={limpar}>Importar outra nota</Botao>
      <Botao variante="principal" onClick={sair}>
        Concluir
      </Botao>
    </>
  ) : (
    <>
      <Botao onClick={fechar}>Cancelar</Botao>
      {nota && (
        <Botao variante="principal" tecla="Enter" disabled={!!motivoNao || enviando} onClick={() => void confirmar()} aria-describedby={motivoNao ? 'h12-motivo' : undefined}>
          {enviando ? 'Dando entrada' : 'Dar entrada'}
        </Botao>
      )}
    </>
  )

  return (
    <>
      <div aria-hidden="true" ref={(el) => el?.setAttribute('inert', '')}>
        <Suspense fallback={null}>
          <ListaEstoque />
        </Suspense>
      </div>
      <input ref={entrada} type="file" accept=".xml,text/xml,application/xml" className="sr-only" tabIndex={-1} aria-label="Arquivo XML da NF-e" onChange={aoEscolherArquivo} data-testid="h12-arquivo" />
      <Janela aberta titulo="Importar XML de compra" aoFechar={fechar} largura={1180} rodape={rodape}>
        {conteudo}
        {nota && !resultado && motivoNao && !nota.ja_importada && !erroVenc && (
          <p id="h12-motivo" className="mt-3 text-right text-celula text-secundario" data-testid="h12-motivo">
            {motivoNao}
          </p>
        )}
      </Janela>

      {escolhendo && (
        <JanelaEscolher
          lojaId={lojaId}
          item={escolhendo}
          aoFechar={() => setEscolhendo(null)}
          aoEscolher={(prod) => {
            decidir(escolhendo.n_item, { tipo: 'produto', produto_id: prod.id, nome: prod.descricao })
            setEscolhendo(null)
          }}
        />
      )}
      {cadastrando && (
        <JanelaCadastrar
          lojaId={lojaId}
          item={cadastrando}
          executar={executar}
          aoFechar={() => setCadastrando(null)}
          aoCadastrar={(id, nomeNovo) => {
            decidir(cadastrando.n_item, { tipo: 'novo', produto_id: id, nome: nomeNovo })
            setCadastrando(null)
          }}
        />
      )}
      <SimNao
        aberta={descartar}
        titulo="Importação não concluída"
        pergunta="Descartar a importação?"
        detalhe="A nota foi lida, mas nenhuma entrada foi dada. As escolhas dos itens se perdem."
        rotuloSim="Descartar"
        rotuloNao="Continuar"
        perigo
        aoSim={sair}
        aoNao={() => setDescartar(false)}
      />
      {janelaSenha}
    </>
  )
}

function Dropzone({ lendo, erro, arrastando, setArrastando, aoSoltar, escolher }: { lendo: boolean; erro: string | null; arrastando: boolean; setArrastando: (v: boolean) => void; aoSoltar: (e: DragEvent) => void; escolher: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <div
        data-testid="h12-solte"
        onDragOver={(e) => {
          e.preventDefault()
          setArrastando(true)
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={aoSoltar}
        className={`flex min-h-48 flex-col items-center justify-center gap-3 rounded-cartao border border-dashed px-4 py-8 text-center transition-colors duration-150 ease-padrao ${arrastando ? 'border-app bg-campo' : 'border-linha-forte'}`}
      >
        <Icone nome="upload" className="size-6 text-apagado" />
        <p className="text-corpo text-tinta">{lendo ? 'Lendo a nota' : 'Arraste o arquivo XML da NF-e para cá'}</p>
        <Botao icone="doc" onClick={escolher} disabled={lendo}>
          Escolher arquivo
        </Botao>
      </div>
      {erro && <Aviso tom="erro" titulo={erro} />}
    </div>
  )
}

function Dado({ rotulo, children, sub, direita }: { rotulo: string; children: React.ReactNode; sub?: React.ReactNode; direita?: boolean }) {
  return (
    <div className={`flex min-w-0 flex-col ${direita ? 'tablet:items-end' : ''}`}>
      <span className="text-celula text-secundario">{rotulo}</span>
      <span className="truncate text-corpo text-tinta">{children}</span>
      {sub && <span className="truncate text-meta text-apagado">{sub}</span>}
    </div>
  )
}

function Conferir({
  nota,
  nomeArquivo,
  erroLeitura,
  trocarArquivo,
  escolhas,
  acoes,
  destino,
  setDestino,
  vencimentoTexto,
  setVencimentoTexto,
  diasDoVencimento: dias,
  erroVencimento: erroVenc,
  erroEntrada,
  aoConfirmar,
}: {
  nota: XmlCompraLido
  nomeArquivo: string
  /** Falha ao trocar o arquivo: a nota anterior continua aberta e o erro aparece aqui. */
  erroLeitura: string | null
  trocarArquivo: () => void
  escolhas: Record<number, Escolha>
  acoes: React.ComponentProps<typeof ItensDaNota>['acoes']
  destino: LocalEstoque
  setDestino: (l: LocalEstoque) => void
  vencimentoTexto: string
  setVencimentoTexto: (v: string) => void
  diasDoVencimento: number | null
  erroVencimento: string | null
  motivoNao: string | null
  erroEntrada: string | null
  aoConfirmar: () => void
}) {
  // Enter dá entrada (a Janela abre uma camada de teclado; este componente está dentro dela).
  useTeclas({ Enter: () => aoConfirmar() }, { tambemEmCampo: true })
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3 rounded-controle bg-campo px-3 py-2.5">
        <span className="flex min-w-0 items-center gap-2 font-mono text-celula text-tinta">
          <Icone nome="doc" className="shrink-0 text-apagado" />
          <span className="truncate" data-testid="h12-nome-arquivo">
            {nomeArquivo}
          </span>
        </span>
        <Botao tamanho="compacto" variante="fantasma" onClick={trocarArquivo}>
          Trocar arquivo
        </Botao>
      </div>

      {erroLeitura && <Aviso tom="erro" titulo={`Não foi possível trocar o arquivo: ${erroLeitura}`}>A nota {formatarNumeroNota(nota.numero)} continua aberta.</Aviso>}

      {nota.ja_importada && (
        <Aviso tom="erro" titulo="Esta nota já foi importada">
          A nota {formatarNumeroNota(nota.numero)} do CNPJ {formatarCnpj(nota.cnpj_emitente)} já deu entrada. A mesma nota não entra duas vezes.
        </Aviso>
      )}
      {!nota.fornecedor_id && !nota.ja_importada && (
        <Aviso tom="info" titulo="Fornecedor novo">
          {nota.fornecedor_nome ?? 'Este fornecedor'} ainda não está cadastrado. Ele é cadastrado junto com a entrada.
        </Aviso>
      )}

      <div className="grid grid-cols-2 gap-x-4 gap-y-3 tablet:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr]" data-testid="h12-nota">
        <div className="col-span-2 tablet:col-span-1">
          <Dado rotulo="Fornecedor" sub={`CNPJ ${formatarCnpj(nota.cnpj_emitente)}`}>
            {nota.fornecedor_nome ?? 'Fornecedor'}
          </Dado>
        </div>
        <Dado rotulo="Número" sub={nota.serie ? `série ${nota.serie}` : undefined}>
          <span className="font-mono">{formatarNumeroNota(nota.numero)}</span>
        </Dado>
        <Dado rotulo="Emissão">
          <span className="font-mono">{dataBr(nota.data_emissao)}</span>
        </Dado>
        <Dado rotulo="Valor da nota" sub={`${numero(nota.itens.length)} ${nota.itens.length === 1 ? 'item' : 'itens'}`}>
          <span className="font-mono">{reais(nota.valor_total)}</span>
        </Dado>
      </div>

      <section aria-label="Itens da nota" className="flex flex-col gap-2">
        <h3 className="text-destaque text-tinta tablet:sr-only">Itens da nota</h3>
        <ItensDaNota itens={nota.itens} escolhas={escolhas} acoes={acoes} />
      </section>

      {erroEntrada && <Aviso tom="erro" titulo={erroEntrada} />}

      <div className="grid gap-4 border-t border-linha pt-4 tablet:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <fieldset className="flex flex-col gap-1">
          <legend className="text-celula text-secundario">Estoque de destino</legend>
          <div className="mt-1 flex flex-col gap-1 tablet:flex-row tablet:gap-6" role="radiogroup" aria-label="Estoque de destino">
            {(['fundo', 'frente'] as const).map((l) => (
              <Opcao key={l} name="h12-destino" rotulo={NOME_LOCAL[l]} checked={destino === l} onChange={() => setDestino(l)} />
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-2 tablet:grid tablet:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.2fr)] tablet:items-end tablet:gap-4">
          <Dado rotulo="Conta a pagar">{nota.fornecedor_nome ?? 'Fornecedor'}</Dado>
          <Dado rotulo="Valor">
            <span className="font-mono">{reais(nota.valor_total)}</span>
          </Dado>
          <Campo
            rotulo="Vencimento"
            icone="calendario"
            mono
            inputMode="numeric"
            placeholder="dd/mm/aaaa"
            value={vencimentoTexto}
            onChange={(e) => setVencimentoTexto(mascaraData(e.target.value))}
            autoComplete="off"
            erro={erroVenc ?? undefined}
            sufixo={dias !== null ? <span className="text-meta text-apagado">{dias} {dias === 1 ? 'dia' : 'dias'}</span> : undefined}
          />
        </div>
      </div>
    </div>
  )
}

function Concluido({ r, completar }: { r: Resultado; completar: (id: string) => void }) {
  return (
    <div className="flex flex-col gap-3" data-testid="h12-concluido">
      <Aviso tom="positivo" titulo={`Nota ${formatarNumeroNota(r.numero)} importada`}>
        {r.entraram} {r.entraram === 1 ? 'item deu' : 'itens deram'} entrada {noLocal(r.destino)}. A conta a pagar de {reais(r.valor)} vence em {dataBrLocal(r.vencimento)}.
      </Aviso>
      {r.novos.length > 0 && (
        <Aviso tom="aviso" titulo={`${r.novos.length} ${r.novos.length === 1 ? 'produto novo está' : 'produtos novos estão'} com os dados fiscais pendentes`}>
          Ficam fora do site e sem CSOSN e CFOP até você completar o cadastro. Sem isso a nota fiscal de venda pode ser recusada.
          <ul className="mt-2 flex flex-col gap-1" aria-label="Produtos com dados fiscais pendentes">
            {r.novos.map((n) => (
              <li key={n.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-tinta">{n.nome}</span>
                <Botao tamanho="compacto" onClick={() => completar(n.id)} aria-label={`Completar o cadastro de ${n.nome}`}>
                  Completar cadastro
                </Botao>
              </li>
            ))}
          </ul>
        </Aviso>
      )}
    </div>
  )
}
