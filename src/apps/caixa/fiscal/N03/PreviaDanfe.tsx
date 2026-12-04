// N03 · DANFE NFC-e de 80 mm. A bobina à esquerda é o MESMO Documento que a impressora recebe (carregarDanfe → paraLinhasBobina e imprimir): o
// que se vê é o que sai. Ao lado, o resumo da nota, "Enviar XML" e "Reimprimir" (Enter). Esc volta.
// O DANFE sai do XML da nota (xml.ts), com o QR Code pronto: nenhum segredo fiscal passa pelo navegador. Homologação e contingência
// saem com a marca no papel e aqui na tela.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAgoraServidor, useTeclasDaTela } from '@/apps/caixa/_moldura'
import { paraLinhasBobina } from '@/lib/dispositivos'
import { Aviso, Bobina, Botao, Situacao, cx } from '@/ui'
import { dataHoraLocal, horaComSegundos, numeroNota } from '../_comum/formato'
import { carregarDanfe, imprimirDocumentoDanfe, nomeDaImpressora, type DanfePronto } from './carregar'
import { urlDanfe } from '../_comum/emissao'
import { enviarXml } from './compartilhar'
import { rotuloDaVia, pendenteDeAutorizacao } from './danfe'

export interface PreviaDanfeProps {
  nfceId: string
  /** Esc, ou o botão de voltar. */
  aoFechar: () => void
  /** Texto do botão de voltar (padrão "Voltar"). */
  rotuloFechar?: string
}

const mensagemDe = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Não foi possível falar com o servidor. Tente de novo')

const SITUACAO: Record<string, { tom: 'positivo' | 'aviso' | 'erro' | 'apagado'; texto: string }> = {
  autorizada: { tom: 'positivo', texto: 'Autorizada' },
  contingencia: { tom: 'aviso', texto: 'Em contingência' },
  cancelada: { tom: 'apagado', texto: 'Cancelada' },
}

export function PreviaDanfe({ nfceId, aoFechar, rotuloFechar = 'Voltar' }: PreviaDanfeProps) {
  const [pronto, setPronto] = useState<DanfePronto | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)
  const [imprimindo, setImprimindo] = useState(false)
  const [falha, setFalha] = useState<string | null>(null)
  const [avisoImpressao, setAvisoImpressao] = useState<string | null>(null)
  const [impressoAs, setImpressoAs] = useState<string | null>(null)
  const [mensagemXml, setMensagemXml] = useState<{ tom: 'info' | 'erro'; texto: string } | null>(null)
  const [erroPdf, setErroPdf] = useState<string | null>(null)
  const emVoo = useRef(false)
  const botaoImprimir = useRef<HTMLButtonElement>(null)
  const horaDoServidor = useAgoraServidor()

  useEffect(() => {
    let vivo = true
    setErro(null)
    setPronto(null)
    carregarDanfe(nfceId)
      .then((p) => vivo && setPronto(p))
      .catch((e) => vivo && setErro(mensagemDe(e)))
    return () => {
      vivo = false
    }
  }, [nfceId, tentativa])

  const linhas = useMemo(() => (pronto ? paraLinhasBobina(pronto.documento) : null), [pronto])

  // Enter reimprime: o foco começa no botão e volta para ele quando a impressão acaba (o botão apagado enquanto imprime perde o foco)
  useEffect(() => {
    if (pronto && !imprimindo) botaoImprimir.current?.focus({ preventScroll: true })
  }, [pronto, imprimindo])

  const fechar = () => {
    if (emVoo.current) return // com a impressão no ar, sair deixaria o operador sem saber se o DANFE saiu
    aoFechar()
  }

  const reimprimir = async () => {
    if (!pronto || emVoo.current) return
    emVoo.current = true
    setImprimindo(true)
    setFalha(null)
    setAvisoImpressao(null)
    try {
      const r = await imprimirDocumentoDanfe(pronto.documento)
      if (r.aviso) setAvisoImpressao(r.aviso)
      // a hora mostrada é a do servidor (relógio da moldura), nunca a do computador
      const ms = horaDoServidor()
      setImpressoAs(ms === null ? 'agora' : horaComSegundos(new Date(ms).toISOString()))
    } catch (e) {
      setFalha(mensagemDe(e))
    } finally {
      emVoo.current = false
      setImprimindo(false)
    }
  }

  const enviar = async () => {
    if (!pronto) return
    setMensagemXml(null)
    try {
      const r = await enviarXml(pronto.xmlTexto, pronto.xml.chave, `NFC-e ${numeroNota(pronto.xml.numero)} · série ${pronto.xml.serie}`)
      if (r.como === 'baixado') setMensagemXml({ tom: 'info', texto: `Este aparelho não compartilha arquivos: o XML foi baixado (${r.arquivo}). Envie o arquivo ao cliente por onde preferir` })
      else if (r.como === 'compartilhado') setMensagemXml({ tom: 'info', texto: 'XML enviado pela folha de compartilhar do aparelho' })
    } catch (e) {
      setMensagemXml({ tom: 'erro', texto: mensagemDe(e) })
    }
  }

  const abrirPdf = async () => {
    setErroPdf(null)
    const janela = window.open('', '_blank')
    try {
      const url = await urlDanfe(nfceId)
      if (janela) janela.location.href = url
      else window.location.assign(url)
    } catch (e) {
      janela?.close()
      setErroPdf(mensagemDe(e))
    }
  }

  useTeclasDaTela([
    { tecla: 'Enter', rotulo: 'Reimprimir', acao: () => void reimprimir(), desativada: !pronto },
    { tecla: 'Esc', rotulo: rotuloFechar, acao: fechar },
  ])

  const n = pronto?.xml
  const situacao = pronto ? (SITUACAO[pronto.nota.situacao] ?? { tom: 'apagado' as const, texto: pronto.nota.situacao }) : null
  const homologacao = n?.ambiente === 2
  const contingencia = !!n && pendenteDeAutorizacao(n)
  const vias = pronto ? pronto.vias.map((v) => rotuloDaVia(v).replace('Via ', '')).join(' e ') : '—'

  return (
    // Celular: a página rola (bobina por último) e os botões ficam na barra fixa. Tablet e computador: o cartão e a bobina lado a lado, só a bobina rola.
    <div
      data-testid="n03"
      className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto px-4 pt-4 pb-24 tablet:grid tablet:grid-cols-[minmax(0,392px)_380px] tablet:grid-rows-[minmax(0,1fr)] tablet:justify-center tablet:gap-x-8 tablet:overflow-hidden tablet:px-5 tablet:py-5"
    >
      <aside aria-label="DANFE NFC-e" className="flex min-w-0 flex-col gap-4 tablet:order-2 tablet:min-h-0 tablet:self-start tablet:overflow-y-auto tablet:rounded-cartao tablet:border tablet:border-linha tablet:bg-cartao tablet:p-6">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-janela text-tinta">
              DANFE NFC-e<span className="max-tablet:hidden"> · 80 mm</span>
            </h1>
            <span className="flex items-center gap-3">
              {situacao && <Situacao tom={situacao.tom}>{situacao.texto}</Situacao>}
              <Botao tamanho="compacto" variante="fantasma" onClick={fechar} disabled={imprimindo} className="tablet:hidden">
                {rotuloFechar}
              </Botao>
            </span>
          </div>
          <p className="text-celula text-secundario max-tablet:hidden" data-testid="n03-impresso">
            {impressoAs ? `Impresso às ${impressoAs}` : pronto ? 'Ainda não impresso aqui' : 'Lendo a nota'}
          </p>
        </div>

        {n && pronto && (
          <dl aria-label="Resumo da nota" className="flex flex-col gap-1 border-t border-linha pt-4 text-celula max-tablet:hidden">
            <Linha rotulo="NFC-e" valor={`${numeroNota(n.numero)} · série ${n.serie}`} />
            <Linha rotulo="Emissão" valor={dataHoraLocal(n.emissao)} />
            <Linha rotulo="Autorização" valor={contingencia ? 'Pendente' : dataHoraLocal(n.dhRecbto)} />
            <Linha rotulo="Protocolo" valor={n.protocolo ?? '—'} />
            <Linha rotulo="Ambiente" valor={homologacao ? 'Homologação' : 'Produção'} />
            <Linha rotulo="Impressora" valor={nomeDaImpressora()} />
            <Linha rotulo="Via" valor={vias.charAt(0).toUpperCase() + vias.slice(1)} />
          </dl>
        )}

        {homologacao && <Aviso tom="aviso" titulo="Homologação: sem valor fiscal">O papel sai com a marca &quot;SEM VALOR FISCAL&quot;.</Aviso>}
        {contingencia && (
          <Aviso tom="aviso" titulo="Emitida em contingência">
            A SEFAZ ainda não autorizou esta nota. O papel sai com a marca e em duas vias; a nota fica em Notas emitidas, em contingência, até ser transmitida.
          </Aviso>
        )}
        {avisoImpressao && <Aviso tom="aviso" titulo={avisoImpressao} />}
        {falha && (
          <Aviso tom="erro" titulo="O DANFE não foi impresso">
            {falha}
          </Aviso>
        )}
        {mensagemXml && <Aviso tom={mensagemXml.tom === 'erro' ? 'erro' : 'info'} titulo={mensagemXml.texto} />}
        {erro && (
          <Aviso
            tom="erro"
            titulo="Não foi possível montar o DANFE"
            acao={
              <span className="flex gap-2">
                <Botao tamanho="compacto" onClick={() => setTentativa((t) => t + 1)}>
                  Tentar de novo
                </Botao>
                <Botao tamanho="compacto" onClick={() => void abrirPdf()}>
                  Abrir em PDF
                </Botao>
              </span>
            }
          >
            {erro}
          </Aviso>
        )}
        {erroPdf && <Aviso tom="erro" titulo={erroPdf} />}

        {/* Celular: barra fixa embaixo (Enviar XML à esquerda, Reimprimir à direita). Tablet e computador: no fim do cartão. */}
        <div
          className={cx(
            'fixed inset-x-0 bottom-0 z-30 flex gap-3 border-t border-linha bg-cartao px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]',
            'tablet:static tablet:mt-1 tablet:border-0 tablet:bg-transparent tablet:p-0',
          )}
        >
          <Botao tamanho="venda" disabled={!pronto} onClick={() => void enviar()} className="flex-1 max-tablet:min-h-12 max-tablet:py-0 tablet:min-h-12">
            Enviar XML
          </Botao>
          <Botao
            ref={botaoImprimir}
            variante="principal"
            tamanho="venda"
            tecla="Enter"
            onClick={() => void reimprimir()}
            disabled={!pronto || imprimindo}
            className="flex-1 max-tablet:min-h-12 max-tablet:py-0 tablet:min-h-12"
          >
            {imprimindo ? 'Imprimindo' : falha ? 'Imprimir de novo' : 'Reimprimir'}
          </Botao>
        </div>
        <Botao variante="fantasma" tecla="Esc" onClick={fechar} disabled={imprimindo} className="max-tablet:hidden">
          {rotuloFechar}
        </Botao>
      </aside>

      {/* a bobina rola sozinha no tablet e no computador (foco no teclado: ↑ ↓ PgUp PgDn) */}
      <div tabIndex={0} aria-label="DANFE na tela" className="flex min-w-0 justify-center tablet:order-1 tablet:min-h-0 tablet:overflow-y-auto tablet:pb-2 focus-visible:outline-none">
        {linhas ? (
          // celular: letra menor na prévia para as 48 colunas do papel caberem na largura do aparelho (o Documento é o mesmo; só a tela encolhe)
          <Bobina linhas={linhas} rotulo="DANFE NFC-e" largura={392} className="max-tablet:[&>div:first-child]:text-[10px] max-tablet:[&>div:first-child]:leading-4" />
        ) : (
          <p role="status" className="py-10 text-celula text-apagado">
            {erro ? 'DANFE indisponível' : 'Carregando o DANFE'}
          </p>
        )}
      </div>
    </div>
  )
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex min-h-7 items-center justify-between gap-4">
      <dt className="text-secundario">{rotulo}</dt>
      <dd className="font-mono text-celula text-tinta">{valor}</dd>
    </div>
  )
}
