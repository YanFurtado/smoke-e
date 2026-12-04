// D10 · Pré-visualização do cupom DAV (VE-05). Aparece no lugar da venda assim que o banco finaliza o DAV: a bobina à esquerda
// e, ao lado, a venda finalizada (total, formas, qtde de itens e o troco grande). Enter imprime; Esc volta sem imprimir.
// A prévia e a impressora recebem o MESMO documento (documentoDoCupom → paraLinhasBobina e imprimir): o que se vê é o que sai.
// Se a impressora falhar, a tela continua aqui com o motivo e "Imprimir de novo"; impresso, volta sozinha. Quem abriu volta ao
// Caixa livre (ou à próxima venda aberta) no aoFechar.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTeclasDaTela } from '@/apps/caixa/_moldura'
import { documentoDoCupom } from '@/apps/caixa/venda/D07'
import { formatar, imprimir, paraLinhasBobina } from '@/lib/dispositivos'
import { preVisualizarCupom, type VendaDetalhe } from '@/lib/rpc'
import { Aviso, Bobina, Botao, Situacao, cx, reais } from '@/ui'

export interface ResultadoDaPrevia {
  /** O cupom saiu na impressora. */
  impresso: boolean
  /** A impressora falhou e o operador voltou sem imprimir (mensagem para o aviso da tela de venda). */
  falha?: string
  /** A impressão saiu por outro caminho que o configurado. */
  aviso?: string
}

export interface PreviaCupomProps {
  /** A venda DAV que acabou de ser finalizada. */
  vendaId: string
  /** Esc ("Caixa livre sem imprimir") ou depois de imprimir. */
  aoFechar: (r: ResultadoDaPrevia) => void
  /** O que deu errado depois de a venda fechar e merece estar à vista aqui (ex.: "A gaveta não abriu…"). */
  avisos?: string[]
}

const mensagemDe = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Não foi possível falar com o servidor. Tente de novo')

export function PreviaCupom({ vendaId, aoFechar, avisos = [] }: PreviaCupomProps) {
  const [venda, setVenda] = useState<VendaDetalhe | null>(null)
  const [erroDeLeitura, setErroDeLeitura] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)
  const [imprimindo, setImprimindo] = useState(false)
  const [falha, setFalha] = useState<string | null>(null)
  // trava síncrona: dois Enter seguidos (ou o Enter do leitor) não mandam o cupom duas vezes
  const emVoo = useRef(false)
  const botaoImprimir = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let vivo = true
    setErroDeLeitura(null)
    preVisualizarCupom({ p_venda_id: vendaId })
      .then((v) => vivo && setVenda(v))
      .catch((e) => vivo && setErroDeLeitura(mensagemDe(e)))
    return () => {
      vivo = false
    }
  }, [vendaId, tentativa])

  // O documento é montado uma vez: a bobina da tela e a impressora usam este mesmo.
  const documento = useMemo(() => (venda ? documentoDoCupom(venda) : null), [venda])
  const linhas = useMemo(() => (documento ? paraLinhasBobina(documento) : null), [documento])

  // Enter imprime e a tela já abre com o foco no botão (o Enter dele faz o mesmo)
  useEffect(() => {
    if (documento) botaoImprimir.current?.focus({ preventScroll: true })
  }, [documento])

  const fechar = (r: ResultadoDaPrevia) => {
    if (emVoo.current) return // com a impressão no ar, sair deixaria o operador sem saber se o cupom saiu
    aoFechar(r)
  }

  const imprimirCupom = async () => {
    if (!documento || emVoo.current) return
    emVoo.current = true
    setImprimindo(true)
    setFalha(null)
    try {
      const r = await imprimir(documento)
      emVoo.current = false
      aoFechar({ impresso: true, ...(r.aviso ? { aviso: r.aviso } : {}) })
    } catch (e) {
      emVoo.current = false
      setImprimindo(false)
      setFalha(mensagemDe(e))
    }
  }

  useTeclasDaTela([
    { tecla: 'Enter', rotulo: 'Imprimir', acao: () => void imprimirCupom(), desativada: !documento },
    { tecla: 'Esc', rotulo: 'Caixa livre', acao: () => fechar({ impresso: false, ...(falha ? { falha } : {}) }) },
  ])

  const pagamentos = (venda?.pagamentos ?? []).filter((p) => p.ativo !== false)
  const itens = (venda?.itens ?? []).filter((i) => !i.cancelado).reduce((s, i) => s + i.quantidade, 0)
  const troco = Number(venda?.troco ?? 0)
  const titulo = venda ? `DAV ${formatar.numero(venda.numero ?? 0)} · ${formatar.dataHora(venda.finalizada_em ?? venda.aberta_em)}` : null

  return (
    // Celular: a página rola (bobina por último) e os botões ficam na barra fixa. Tablet e computador: o cartão da venda ocupa a altura e só a bobina rola.
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto px-4 pt-4 pb-[96px] tablet:grid tablet:grid-cols-[minmax(0,1fr)_380px] tablet:grid-rows-[minmax(0,1fr)] tablet:gap-x-8 tablet:overflow-hidden tablet:px-5 tablet:py-5 computador:grid-cols-[minmax(0,1fr)_420px] computador:px-6">
      <h1 className="sr-only">Pré-visualização do cupom</h1>

      <aside aria-label="Venda finalizada" className="flex min-w-0 flex-col gap-4 tablet:order-2 tablet:min-h-0 tablet:overflow-y-auto tablet:rounded-cartao tablet:border tablet:border-linha tablet:bg-cartao tablet:p-6">
        <div className="flex flex-col gap-1.5 max-tablet:flex-row max-tablet:items-center max-tablet:justify-between">
          <Situacao tom="positivo" className="text-corpo">
            Venda finalizada
          </Situacao>
          {titulo && <p className="font-mono text-meta text-apagado">{titulo}</p>}
        </div>

        <dl aria-label="Resumo da venda" className="flex flex-col gap-1 border-t border-linha pt-4 text-celula max-tablet:hidden">
          <Linha rotulo="Total da venda" valor={venda ? reais(Number(venda.total)) : '—'} forte />
          {pagamentos.map((p) => (
            <Linha key={p.id} rotulo={p.forma} valor={reais(Number(p.valor), { simbolo: false })} />
          ))}
          <Linha rotulo="Qtde itens" valor={venda ? String(itens) : '—'} />
        </dl>

        <div className="flex items-baseline justify-between gap-3 tablet:mt-2 tablet:flex-col tablet:items-stretch tablet:gap-1 tablet:border-t tablet:border-linha tablet:pt-4">
          <span className="text-celula text-secundario">Troco</span>
          <output aria-label="Troco" className="numeros text-total-celular font-medium tablet:text-right tablet:text-[40px] tablet:leading-[48px]">
            {venda ? reais(troco) : '—'}
          </output>
        </div>

        {avisos.map((a) => (
          <Aviso key={a} tom="aviso" titulo={a} />
        ))}
        {erroDeLeitura && (
          <Aviso
            tom="erro"
            titulo="Não foi possível ler o cupom"
            acao={
              <Botao tamanho="compacto" onClick={() => setTentativa((n) => n + 1)}>
                Tentar de novo
              </Botao>
            }
          >
            {erroDeLeitura}. A venda está finalizada: Esc volta ao Caixa livre.
          </Aviso>
        )}
        {falha && (
          <Aviso tom="erro" titulo="O cupom não foi impresso">
            {falha}
          </Aviso>
        )}

        {/* Celular: barra fixa embaixo (Caixa livre à esquerda, Imprimir à direita). Tablet e computador: no fim do cartão. */}
        <div
          className={cx(
            'fixed inset-x-0 bottom-0 z-30 flex flex-row-reverse gap-3 border-t border-linha bg-cartao px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]',
            'tablet:static tablet:mt-auto tablet:flex-col tablet:border-0 tablet:bg-transparent tablet:p-0',
          )}
        >
          <Botao
            ref={botaoImprimir}
            variante="principal"
            tamanho="venda"
            tecla="Enter"
            sub="Cupom DAV na impressora"
            onClick={() => void imprimirCupom()}
            disabled={!documento || imprimindo}
            className="max-tablet:min-h-12 max-tablet:flex-1 max-tablet:py-0 max-tablet:[&>span:last-child]:hidden"
          >
            {imprimindo ? 'Imprimindo' : falha ? 'Imprimir de novo' : 'Imprimir'}
          </Botao>
          <Botao
            tamanho="venda"
            tecla="Esc"
            onClick={() => fechar({ impresso: false, ...(falha ? { falha } : {}) })}
            disabled={imprimindo}
            className="max-tablet:min-h-12 max-tablet:py-0 tablet:min-h-12"
          >
            <span className="max-tablet:hidden">Caixa livre sem imprimir</span>
            <span className="tablet:hidden">Caixa livre</span>
          </Botao>
        </div>
      </aside>

      {/* a bobina rola sozinha no tablet e no computador (foco no teclado: ↑ ↓ PgUp PgDn) */}
      <div
        tabIndex={0}
        aria-label="Cupom na tela"
        className="flex min-w-0 justify-center tablet:order-1 tablet:min-h-0 tablet:overflow-y-auto tablet:pb-2 focus-visible:outline-none"
      >
        {linhas ? (
          <Bobina linhas={linhas} rotulo="Cupom DAV" />
        ) : (
          <p role="status" className="py-10 text-celula text-apagado">
            {erroDeLeitura ? 'Cupom indisponível' : 'Carregando o cupom'}
          </p>
        )}
      </div>
    </div>
  )
}

function Linha({ rotulo, valor, forte }: { rotulo: string; valor: string; forte?: boolean }) {
  return (
    <div className="flex min-h-7 items-center justify-between gap-4">
      <dt className="text-secundario">{rotulo}</dt>
      <dd className={cx('font-mono', forte ? 'text-corpo text-tinta' : 'text-celula text-tinta')}>{valor}</dd>
    </div>
  )
}
