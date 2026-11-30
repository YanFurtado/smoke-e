// Blocos do H08 (Identificação, Preço e margem, Estoque, Fiscal, Foto, Histórico, Últimas movimentações).
import { useRef, useState, type ReactNode } from 'react'
import { Botao, Campo, CampoCombo, CampoSelecao, cx, Icone, reais } from '@/ui'
import { GraficoLinha } from './GraficoLinha'
import { dataCurta, diaHora, mesAno } from './datas'
import type { Cadastros, CodigoRtc, ProdutoDetalhe, RegistroPreco } from './dados'
import { ehCodigoInterno, lerNumero, lucroMarkup, textoPct, UNIDADES, variacao, type CampoForm, type CampoPreco, type Erros, type Formulario } from './regras'

export const idCampo = (c: CampoForm) => `h08-${c}`

// promover
/** Cartão de bloco do cadastro: título 15 e, à direita, uma ação ou nota. */
export function Cartao({ titulo, lado, children, className }: { titulo: string; lado?: ReactNode; children: ReactNode; className?: string }) {
  const id = `h08-bloco-${titulo.toLowerCase().replace(/\W+/g, '-')}`
  return (
    <section aria-labelledby={id} className={cx('rounded-cartao border border-linha bg-cartao p-4 tablet:p-5', className)}>
      <div className="mb-4 flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id={id} className="text-destaque text-tinta">
          {titulo}
        </h2>
        {lado}
      </div>
      {children}
    </section>
  )
}

interface BaseBloco {
  form: Formulario
  erros: Erros
  mudar: <K extends CampoForm>(campo: K, valor: Formulario[K]) => void
  leitura: boolean
}

// ── Identificação ───────────────────────────────────────────────────────────

export function BlocoIdentificacao({
  form,
  erros,
  mudar,
  leitura,
  cadastros,
  gerando,
  aoGerar,
  aoEscolherCategoria,
  aoNovaCategoria,
}: BaseBloco & {
  cadastros: Cadastros
  gerando: boolean
  aoGerar: () => void
  aoEscolherCategoria: (id: string) => void
  aoNovaCategoria: () => void
}) {
  const marcaNova = !!form.marca.trim() && !cadastros.marcas.some((m) => m.nome.toLocaleLowerCase('pt-BR') === form.marca.trim().toLocaleLowerCase('pt-BR'))
  return (
    <Cartao titulo="Identificação">
      <div className="grid grid-cols-1 gap-x-4 gap-y-3 tablet:grid-cols-3">
        <Campo
          id={idCampo('descricao')}
          rotulo="Descrição"
          className="tablet:col-span-3"
          value={form.descricao}
          onChange={(e) => mudar('descricao', e.target.value)}
          erro={erros.descricao}
          readOnly={leitura}
          maxLength={120}
          autoComplete="off"
        />
        <div className="flex items-start gap-2 tablet:col-span-2">
          <Campo
            id={idCampo('codigo_barras')}
            rotulo="Código de barras"
            className="flex-1"
            mono
            inputMode="numeric"
            value={form.codigo_barras}
            onChange={(e) => mudar('codigo_barras', e.target.value.replace(/\D/g, '').slice(0, 14))}
            erro={erros.codigo_barras}
            ajuda={!erros.codigo_barras && ehCodigoInterno(form.codigo_barras) ? 'Código interno da loja (começa com 2)' : undefined}
            readOnly={leitura}
            autoComplete="off"
          />
          {!leitura && (
            <Botao className="mt-5 w-24 shrink-0" onClick={aoGerar} disabled={gerando}>
              {gerando ? 'Gerando' : 'Gerar'}
            </Botao>
          )}
        </div>
        <Campo
          id={idCampo('referencia')}
          rotulo="Referência"
          mono
          value={form.referencia}
          onChange={(e) => mudar('referencia', e.target.value)}
          readOnly={leitura}
          autoComplete="off"
        />
        <CampoSelecao
          id={idCampo('categoria_id')}
          rotulo="Categoria"
          value={form.categoria_id}
          disabled={leitura}
          onChange={(e) => (e.target.value === '__nova__' ? aoNovaCategoria() : aoEscolherCategoria(e.target.value))}
        >
          <option value="">Sem categoria</option>
          {cadastros.categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
          {!leitura && <option value="__nova__">Nova categoria…</option>}
        </CampoSelecao>
        {leitura ? (
          <Campo id={idCampo('marca')} rotulo="Marca" value={form.marca} readOnly />
        ) : (
          <CampoCombo
            id={idCampo('marca')}
            rotulo="Marca"
            texto={form.marca}
            opcoes={cadastros.marcas}
            chaveDe={(m) => m.id}
            rotuloDe={(m) => m.nome}
            aoMudar={(t) => mudar('marca', t)}
            rotuloBotao="Escolher marca"
          />
        )}
        <CampoSelecao
          id={idCampo('unidade')}
          rotulo="Unidade"
          value={form.unidade}
          disabled={leitura}
          erro={erros.unidade}
          onChange={(e) => mudar('unidade', e.target.value as Formulario['unidade'])}
        >
          {UNIDADES.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </CampoSelecao>
        {marcaNova && !leitura && <p className="-mt-2 text-meta text-apagado tablet:col-start-2">Marca nova: entra no cadastro ao salvar</p>}
        <CampoSelecao
          id={idCampo('fornecedor_id')}
          rotulo="Fornecedor principal"
          className="tablet:col-span-3"
          value={form.fornecedor_id}
          disabled={leitura}
          onChange={(e) => mudar('fornecedor_id', e.target.value)}
        >
          <option value="">Nenhum</option>
          {cadastros.fornecedores.map((f) => (
            <option key={f.id} value={f.id}>
              {f.nome}
            </option>
          ))}
        </CampoSelecao>
      </div>
    </Cartao>
  )
}

// ── Preço e margem ──────────────────────────────────────────────────────────

export function BlocoPreco({ form, erros, mudar, leitura, aoMudarPreco }: BaseBloco & { aoMudarPreco: (c: CampoPreco, texto: string) => void }) {
  const { lucro, markup } = lucroMarkup(lerNumero(form.custo), lerNumero(form.venda))
  const dinheiro = (c: CampoPreco | 'atacado', rotulo: string, aoMudar: (t: string) => void) => (
    <Campo
      id={idCampo(c === 'atacado' ? 'atacado' : c)}
      rotulo={rotulo}
      mono
      inputMode="decimal"
      sufixo="R$"
      value={form[c]}
      onChange={(e) => aoMudar(e.target.value.replace(/[^\d.,]/g, ''))}
      erro={erros[c]}
      readOnly={leitura}
      autoComplete="off"
    />
  )
  return (
    <Cartao titulo="Preço e margem">
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 tablet:grid-cols-3">
        {dinheiro('custo', 'Custo', (t) => aoMudarPreco('custo', t))}
        <Campo
          id={idCampo('margem')}
          rotulo="Margem"
          mono
          inputMode="decimal"
          sufixo="%"
          value={form.margem}
          onChange={(e) => aoMudarPreco('margem', e.target.value.replace(/[^\d.,]/g, ''))}
          erro={erros.margem}
          readOnly={leitura}
          autoComplete="off"
        />
        {dinheiro('venda', 'Preço de venda', (t) => aoMudarPreco('venda', t))}
        <div className="col-span-2 grid grid-cols-2 rounded-controle bg-campo px-3 py-2 tablet:col-span-3" aria-live="polite">
          <div className="flex flex-col">
            <span className="text-meta text-secundario">Lucro por unidade</span>
            <span className="numeros font-mono text-corpo text-tinta" data-testid="h08-lucro">
              {lucro == null ? '—' : reais(lucro)}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-meta text-secundario">Markup</span>
            <span className="numeros font-mono text-corpo text-tinta" data-testid="h08-markup">
              {markup == null ? '—' : `${textoPct(markup)}%`}
            </span>
          </div>
        </div>
        {dinheiro('atacado', 'Preço de atacado', (t) => mudar('atacado', t))}
        <Campo
          id={idCampo('qtd_min_atacado')}
          rotulo="Qtde mínima atacado"
          mono
          inputMode="numeric"
          sufixo={form.unidade}
          value={form.qtd_min_atacado}
          onChange={(e) => mudar('qtd_min_atacado', e.target.value.replace(/\D/g, ''))}
          erro={erros.qtd_min_atacado}
          readOnly={leitura}
          autoComplete="off"
        />
        <Campo
          id={idCampo('desconto_max')}
          rotulo="Desconto máximo"
          mono
          inputMode="decimal"
          sufixo="%"
          value={form.desconto_max}
          onChange={(e) => mudar('desconto_max', e.target.value.replace(/[^\d.,]/g, ''))}
          erro={erros.desconto_max}
          readOnly={leitura}
          autoComplete="off"
        />
      </div>
    </Cartao>
  )
}

// ── Estoque ─────────────────────────────────────────────────────────────────

export function BlocoEstoque({
  form,
  erros,
  mudar,
  leitura,
  produto,
  linkEntrada,
  linkSaida,
  irPara,
}: BaseBloco & { produto: ProdutoDetalhe | null; linkEntrada: string | null; linkSaida: string | null; irPara: (url: string) => void }) {
  const inteiro = (c: 'minimo_frente' | 'minimo_fundo' | 'estoque_inicial', rotulo: string) => (
    <Campo
      id={idCampo(c)}
      rotulo={rotulo}
      mono
      inputMode="numeric"
      sufixo={form.unidade}
      value={form[c]}
      onChange={(e) => mudar(c, e.target.value.replace(/[^\d.,-]/g, ''))}
      erro={erros[c]}
      readOnly={leitura}
      autoComplete="off"
    />
  )
  return (
    <Cartao titulo="Estoque">
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">
        {produto ? (
          <>
            <Saldo rotulo="Frente de loja" valor={produto.frente} nota={produto.reservado > 0 ? `${produto.reservado} em vendas abertas` : undefined} />
            <Saldo rotulo="Fundo de loja" valor={produto.fundo} />
          </>
        ) : (
          <>
            {inteiro('estoque_inicial', 'Estoque inicial')}
            <CampoSelecao
              id={idCampo('local_inicial')}
              rotulo="Local do estoque inicial"
              value={form.local_inicial}
              disabled={leitura}
              erro={erros.local_inicial}
              onChange={(e) => mudar('local_inicial', e.target.value as Formulario['local_inicial'])}
            >
              <option value="frente">Frente de loja</option>
              <option value="fundo">Fundo de loja</option>
            </CampoSelecao>
            <p className="col-span-2 -mt-1 text-meta text-apagado">Só no cadastro novo. Depois o estoque muda por Entrada, Saída e Transferir</p>
          </>
        )}
        {inteiro('minimo_frente', 'Mínimo da frente')}
        {inteiro('minimo_fundo', 'Mínimo do fundo')}
        <Campo
          id={idCampo('localizacao')}
          rotulo="Localização"
          className="col-span-2"
          value={form.localizacao}
          onChange={(e) => mudar('localizacao', e.target.value)}
          readOnly={leitura}
          placeholder="Ex.: Gôndola 2 · prateleira B"
          autoComplete="off"
        />
        {produto && (
          <>
            <Botao icone="mais" disabled={!linkEntrada} onClick={() => linkEntrada && irPara(linkEntrada)} title={linkEntrada ? undefined : 'Entrada manual ainda não disponível'}>
              Entrada
            </Botao>
            <Botao icone="menos" disabled={!linkSaida} onClick={() => linkSaida && irPara(linkSaida)} title={linkSaida ? undefined : 'Saída manual ainda não disponível'}>
              Saída
            </Botao>
          </>
        )}
      </div>
    </Cartao>
  )
}

function Saldo({ rotulo, valor, nota }: { rotulo: string; valor: number; nota?: string }) {
  return (
    <div className="flex min-h-16 flex-col rounded-controle bg-campo px-3 py-2">
      <span className="text-meta text-secundario">{rotulo}</span>
      <span className="numeros text-quadro-celular text-tinta">{valor}</span>
      {nota && <span className="text-meta text-apagado">{nota}</span>}
    </div>
  )
}

// ── Fiscal ──────────────────────────────────────────────────────────────────

/** Tabela do Simples Nacional (CSOSN). Domínio da NF-e, não regra da loja. */
export const CSOSN = [
  ['101', 'Tributada com permissão de crédito'],
  ['102', 'Tributada sem permissão de crédito'],
  ['103', 'Isenção do ICMS por faixa de receita'],
  ['201', 'Com crédito e com ICMS por ST'],
  ['202', 'Sem crédito e com ICMS por ST'],
  ['203', 'Isenção e com ICMS por ST'],
  ['300', 'Imune'],
  ['400', 'Não tributada'],
  ['500', 'ICMS cobrado antes por ST'],
  ['900', 'Outros'],
] as const

export const ORIGENS = [
  ['0', 'Nacional'],
  ['1', 'Estrangeira, importação direta'],
  ['2', 'Estrangeira, mercado interno'],
  ['3', 'Nacional, importado acima de 40%'],
  ['4', 'Nacional, processos básicos'],
  ['5', 'Nacional, importado até 40%'],
  ['6', 'Estrangeira direta, sem similar (CAMEX)'],
  ['7', 'Estrangeira interna, sem similar (CAMEX)'],
  ['8', 'Nacional, importado acima de 70%'],
] as const

/** CFOPs de venda a consumidor no balcão (sugestões; o campo aceita outro de 4 dígitos). */
export const CFOPS: CodigoRtc[] = [
  { codigo: '5102', descricao: 'Venda de mercadoria de terceiros' },
  { codigo: '5405', descricao: 'Venda com ICMS retido antes por ST' },
]

function ComboCodigo({
  campo,
  rotulo,
  form,
  erros,
  mudar,
  leitura,
  opcoes,
  tamanho,
  ajuda,
}: BaseBloco & { campo: CampoForm; rotulo: string; opcoes: CodigoRtc[]; tamanho: number; ajuda?: string }) {
  const valor = String(form[campo])
  const achado = opcoes.find((o) => o.codigo === valor)
  const mensagem = erros[campo]
  if (leitura) return <Campo id={idCampo(campo)} rotulo={rotulo} mono value={valor} readOnly ajuda={achado?.descricao ?? ajuda} />
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <CampoCombo
        id={idCampo(campo)}
        rotulo={rotulo}
        texto={valor}
        opcoes={opcoes}
        chaveDe={(o) => o.codigo}
        rotuloDe={(o) => o.codigo}
        detalheDe={(o) => o.descricao ?? undefined}
        aoMudar={(t) => mudar(campo, t.replace(/\D/g, '').slice(0, tamanho) as never)}
        erro={mensagem}
        rotuloBotao={`Escolher ${rotulo}`}
      />
      {!mensagem && (achado?.descricao || ajuda) && <p className="truncate text-meta text-apagado">{achado?.descricao ?? ajuda}</p>}
    </div>
  )
}

export function BlocoFiscal(
  props: BaseBloco & {
    cadastros: Cadastros
    preenchidos: string[]
    categoriaNome: string | null
    aoVerCategoria: (() => void) | null
  },
) {
  const { form, erros, mudar, leitura, cadastros, preenchidos, categoriaNome, aoVerCategoria } = props
  const daCategoria = (c: string) => (preenchidos.includes(c) && categoriaNome ? `Padrão da categoria ${categoriaNome}` : undefined)
  const csosn = CSOSN.some(([c]) => c === form.csosn) || !form.csosn ? CSOSN : [...CSOSN, [form.csosn, 'Código atual'] as const]
  const semRtc = cadastros.cst.length === 0 && cadastros.cclass.length === 0
  return (
    <Cartao
      titulo="Fiscal"
      lado={
        <span className="inline-flex items-center gap-1.5 text-meta text-aviso" data-testid="h08-aviso-p5">
          <Icone nome="info" className="size-3.5" />
          Regra fiscal provisória · aguarda contador
        </span>
      }
    >
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 tablet:grid-cols-3">
        <Campo
          id={idCampo('ncm')}
          rotulo="NCM"
          mono
          inputMode="numeric"
          value={form.ncm}
          onChange={(e) => mudar('ncm', formatarParcial(e.target.value, 'ncm'))}
          erro={erros.ncm}
          ajuda={daCategoria('ncm')}
          readOnly={leitura}
          placeholder="Opcional"
          autoComplete="off"
        />
        <Campo
          id={idCampo('cest')}
          rotulo="CEST"
          mono
          inputMode="numeric"
          value={form.cest}
          onChange={(e) => mudar('cest', formatarParcial(e.target.value, 'cest'))}
          erro={erros.cest}
          ajuda={daCategoria('cest')}
          readOnly={leitura}
          placeholder="Não se aplica"
          autoComplete="off"
        />
        <ComboCodigo {...props} campo="cfop" rotulo="CFOP" opcoes={CFOPS} tamanho={4} ajuda={daCategoria('cfop')} />
        <CampoSelecao
          id={idCampo('csosn')}
          rotulo="CSOSN"
          value={form.csosn}
          disabled={leitura}
          erro={erros.csosn}
          ajuda={daCategoria('csosn') ?? csosn.find(([c]) => c === form.csosn)?.[1]}
          onChange={(e) => mudar('csosn', e.target.value)}
        >
          <option value="">Escolher</option>
          {csosn.map(([c, d]) => (
            <option key={c} value={c} title={d}>
              {c}
            </option>
          ))}
        </CampoSelecao>
        <CampoSelecao
          id={idCampo('origem')}
          rotulo="Origem"
          className="col-span-2"
          value={form.origem}
          disabled={leitura}
          onChange={(e) => mudar('origem', e.target.value)}
        >
          {ORIGENS.map(([c, d]) => (
            <option key={c} value={c}>
              {c} · {d}
            </option>
          ))}
        </CampoSelecao>
      </div>
      {aoVerCategoria && (
        <button type="button" onClick={aoVerCategoria} className="mt-3 inline-flex min-h-10 items-center gap-1.5 text-celula text-secundario underline-offset-2 hover:text-tinta hover:underline computador:min-h-0">
          <Icone nome="etiqueta" className="size-3.5" />
          Padrões fiscais da categoria {categoriaNome}
        </button>
      )}
      <div className="mt-4 border-t border-linha pt-4">
        <p className="mb-3 text-celula text-secundario">Reforma tributária · IBS e CBS</p>
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          <ComboCodigo {...props} campo="cst_ibscbs" rotulo="CST do IBS/CBS" opcoes={cadastros.cst} tamanho={3} />
          <ComboCodigo {...props} campo="cclass_trib" rotulo="cClassTrib" opcoes={cadastros.cclass} tamanho={6} />
        </div>
        {semRtc && !leitura && <p className="mt-2 text-meta text-apagado">Tabela da reforma ainda não carregada (HOST › Fiscal): digite o código</p>}
      </div>
    </Cartao>
  )
}

function formatarParcial(texto: string, tipo: 'ncm' | 'cest'): string {
  const d = texto.replace(/\D/g, '')
  if (tipo === 'ncm') {
    const s = d.slice(0, 8)
    return s.length <= 4 ? s : s.length <= 6 ? `${s.slice(0, 4)}.${s.slice(4)}` : `${s.slice(0, 4)}.${s.slice(4, 6)}.${s.slice(6)}`
  }
  const s = d.slice(0, 7)
  return s.length <= 2 ? s : s.length <= 5 ? `${s.slice(0, 2)}.${s.slice(2)}` : `${s.slice(0, 2)}.${s.slice(2, 5)}.${s.slice(5)}`
}

// ── Foto ────────────────────────────────────────────────────────────────────

export function BlocoFoto({
  url,
  pendente,
  iniciais,
  leitura,
  erro,
  aoEscolher,
  aoRemover,
}: {
  url: string | null
  pendente: boolean
  iniciais: string
  leitura: boolean
  erro: string | null
  aoEscolher: (arquivo: File) => void
  aoRemover: () => void
}) {
  const entrada = useRef<HTMLInputElement>(null)
  const [falhou, setFalhou] = useState<string | null>(null)
  const mostrar = url && falhou !== url
  return (
    <Cartao titulo="Foto">
      <div className="flex items-center gap-4">
        <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-cartao bg-faixa">
          {mostrar ? (
            <img src={url} alt="Foto do produto" className="size-full object-cover" onError={() => setFalhou(url)} />
          ) : (
            <span aria-label="Sem foto" className="font-mono text-janela font-medium text-secundario">
              {iniciais}
            </span>
          )}
        </div>
        {!leitura && (
          <div className="flex flex-col items-start gap-1">
            <Botao icone="upload" onClick={() => entrada.current?.click()}>
              {url ? 'Trocar foto' : 'Acrescentar foto'}
            </Botao>
            {url && (
              <Botao variante="fantasma" icone="lixo" onClick={aoRemover}>
                Remover
              </Botao>
            )}
            <input
              ref={entrada}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              data-testid="h08-arquivo-foto"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) aoEscolher(f)
                e.target.value = ''
              }}
            />
          </div>
        )}
      </div>
      {pendente && !erro && <p className="mt-3 text-meta text-apagado">Foto nova: entra ao salvar. Fechar sem salvar descarta</p>}
      {erro && <p className="mt-3 text-meta text-erro">{erro}</p>}
    </Cartao>
  )
}

// ── Histórico de custo e de preço ───────────────────────────────────────────

const ORIGEM_CUSTO: Record<string, string> = {
  cadastro: 'Cadastro',
  nota_compra: 'Nota',
  alteracao_manual: 'Alteração manual',
  entrada_manual: 'Entrada manual',
}

interface Registro {
  data: string
  valor: number
  anterior: number | null
  origem: string
  usuario: string | null
}

export function BlocoHistorico({
  produto,
  precos,
  linkRelatorio,
  irPara,
}: {
  produto: ProdutoDetalhe
  precos: RegistroPreco[]
  linkRelatorio: (tipo: 'custo' | 'preco') => string | null
  irPara: (url: string) => void
}) {
  const [aba, setAba] = useState<'custo' | 'preco'>('custo')
  const registros: Registro[] =
    aba === 'custo'
      ? produto.historico_custo.map((h) => ({
          data: h.criado_em,
          valor: h.custo_novo,
          anterior: h.custo_anterior,
          origem: `${ORIGEM_CUSTO[h.origem] ?? h.origem}${h.documento ? ` ${h.documento}` : ''}`,
          usuario: h.usuario,
        }))
      : precos.map((p) => ({ data: p.criado_em, valor: p.para, anterior: p.de, origem: p.de == null ? 'Cadastro' : 'Alteração de preço', usuario: p.usuario }))
  const antigoPrimeiro = [...registros].reverse()
  const link = linkRelatorio(aba)
  return (
    <Cartao
      titulo="Histórico de custo e preço"
      lado={
        <Botao icone="doc" tamanho="compacto" disabled={!link} onClick={() => link && irPara(link)} title={link ? undefined : 'Relatório ainda não disponível'}>
          Relatório
        </Botao>
      }
    >
      <div role="tablist" aria-label="Histórico" className="mb-3 inline-flex rounded-controle bg-campo p-0.5">
        {(['custo', 'preco'] as const).map((a) => (
          <button
            key={a}
            type="button"
            role="tab"
            aria-selected={aba === a}
            onClick={() => setAba(a)}
            className={cx(
              'h-9 rounded-linha px-3 text-celula transition-colors duration-150 ease-padrao computador:h-7',
              aba === a ? 'bg-cartao text-tinta shadow-[0_0_0_1px_var(--color-linha)]' : 'text-secundario hover:text-tinta',
            )}
          >
            {a === 'custo' ? 'Custo' : 'Preço de venda'}
          </button>
        ))}
      </div>
      {registros.length === 0 ? (
        <p className="py-4 text-celula text-apagado">{aba === 'custo' ? 'Sem mudança de custo registrada' : 'O preço de venda ainda não mudou'}</p>
      ) : (
        <>
          <GraficoLinha
            titulo={aba === 'custo' ? 'Evolução do custo' : 'Evolução do preço de venda'}
            pontos={antigoPrimeiro.map((r) => ({ valor: r.valor, rotulo: `${dataCurta(r.data)} · ${reais(r.valor)}` }))}
            inicio={mesAno(antigoPrimeiro[0]?.data)}
            fim={mesAno(antigoPrimeiro[antigoPrimeiro.length - 1]?.data)}
          />
          <ul className="mt-3 flex flex-col" aria-label={aba === 'custo' ? 'Últimos custos' : 'Últimos preços'}>
            {registros.slice(0, 3).map((r, i) => {
              const v = variacao(r.anterior, r.valor)
              return (
                <li key={i} className="flex items-start justify-between gap-3 border-t border-linha py-2.5 first:border-t-0 first:pt-0">
                  <div className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-3 font-mono text-corpo text-tinta">
                      {reais(r.valor)}
                      {v && v.sentido !== 'igual' && (
                        <span className="text-celula text-secundario">
                          <span aria-hidden>{v.sentido === 'subiu' ? '▲' : '▼'}</span> {textoPct(v.pct)}%<span className="sr-only">{v.sentido === 'subiu' ? ' subiu' : ' caiu'}</span>
                        </span>
                      )}
                    </span>
                    <span className="truncate text-meta text-apagado">
                      {r.origem}
                      {r.usuario ? ` · ${r.usuario}` : ''}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-celula text-secundario">{dataCurta(r.data)}</span>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </Cartao>
  )
}

// ── Últimas movimentações ───────────────────────────────────────────────────

const TIPO_MOV: Record<string, string> = {
  estoque_inicial: 'Estoque inicial',
  entrada: 'Entrada manual',
  saida: 'Saída manual',
  transferencia: 'Transferência',
  transferencia_desfeita: 'Transferência desfeita',
  venda: 'Venda',
  venda_cancelada: 'Venda cancelada',
  troca: 'Troca',
  troca_desfeita: 'Troca desfeita',
  devolucao: 'Devolução',
  nota_compra: 'Entrada por nota',
}

export function BlocoMovimentos({
  produto,
  linkRelatorio,
  linkRastrear,
  irPara,
}: {
  produto: ProdutoDetalhe
  linkRelatorio: string | null
  linkRastrear: string | null
  irPara: (url: string) => void
}) {
  const movs = produto.ultimos_movimentos
  return (
    <Cartao
      titulo="Últimas movimentações"
      lado={
        <Botao icone="doc" tamanho="compacto" disabled={!linkRelatorio} onClick={() => linkRelatorio && irPara(linkRelatorio)} title={linkRelatorio ? undefined : 'Relatório ainda não disponível'}>
          Relatório
        </Botao>
      }
    >
      {movs.length === 0 ? (
        <p className="pb-3 text-celula text-apagado">Nenhuma movimentação nesta loja</p>
      ) : (
        <ul className="mb-3 flex flex-col">
          {movs.map((m, i) => (
            <li key={i} className="flex items-start justify-between gap-3 py-2 first:pt-0">
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-corpo text-tinta">
                  {TIPO_MOV[m.tipo] ?? m.tipo} · {m.local === 'frente' ? 'Frente' : 'Fundo'}
                </span>
                <span className="truncate font-mono text-meta text-apagado">
                  {diaHora(m.criado_em)}
                  {m.documento ? ` · ${m.documento}` : ''}
                </span>
              </div>
              <span className={cx('shrink-0 font-mono text-corpo', m.quantidade < 0 ? 'text-erro' : 'text-positivo')}>
                {m.quantidade > 0 ? `+${m.quantidade}` : String(m.quantidade).replace('-', '−')}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Botao icone="relogio" larguraTotal disabled={!linkRastrear} onClick={() => linkRastrear && irPara(linkRastrear)} title={linkRastrear ? undefined : 'Rastrear produto ainda não disponível'}>
        Ver tudo o que movimentou o estoque
      </Botao>
    </Cartao>
  )
}
