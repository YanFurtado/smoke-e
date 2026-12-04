// N05 · NFC-e emitida em contingência. Abre por cima da venda do Cupom fiscal quando a nota saiu em contingência offline (tpEmis 9): a
// SEFAZ não respondeu, a venda NÃO parou, o DANFE sai na hora com "EMITIDA EM CONTINGÊNCIA" e a nota entra na fila de transmissão, que
// tem 24 h (a confirmar com o contador). "Transmitir agora" tenta transmitir a fila inteira, a mais antiga primeiro, e mostra o que a
// SEFAZ respondeu em cada linha. "Continuar vendendo" (Enter) fecha e a venda segue.
//
// O prazo é da hora do servidor (useHoraServidor). Esta janela não decide dinheiro, numeração nem prazo legal.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useHoraServidor } from '@/apps/caixa/_moldura'
import { paraLinhasBobina } from '@/lib/dispositivos'
import { Aviso, Bobina, Botao, Icone, Janela, Situacao, reais, useTamanho, useTeclas } from '@/ui'
import { lerNota, type NotaEmitida } from '../_comum/emissao'
import { numeroNota } from '../_comum/formato'
import { carregarDanfe } from '../N03'
import { FilaTransmissao } from './FilaTransmissao'
import { PRAZO_HORAS } from './regras'
import { useFila } from './useFila'

export interface ImpressaoDoDanfe {
  estado: 'andando' | 'impresso' | 'falhou' | 'so_pdf'
  /** Por que não imprimiu. */
  falha?: string | null
  /** Saiu por outro caminho que o configurado. */
  aviso?: string | null
  aoImprimir?: () => void
  aoAbrirPdf?: () => void
}

export interface JanelaContingenciaProps {
  aberta: boolean
  /** public.nfce.id da nota que acabou de sair em contingência. */
  nfceId: string
  /** "Continuar vendendo": a venda segue. */
  aoFechar: () => void
  /** Estado da impressão do DANFE, quando quem abriu (a N02) já imprimiu. */
  impressao?: ImpressaoDoDanfe
  /** Hora do servidor em ms (só para testes e vitrine). Padrão: o relógio da moldura. */
  agora?: number | null
}

export function JanelaContingencia(props: JanelaContingenciaProps) {
  if (!props.aberta) return null
  return <JanelaAberta {...props} />
}

function JanelaAberta({ nfceId, aoFechar, impressao, agora }: JanelaContingenciaProps) {
  const celular = useTamanho() === 'celular'
  const relogio = useHoraServidor()
  const hora = agora !== undefined ? agora : relogio
  const fila = useFila()
  const [nota, setNota] = useState<NotaEmitida | null>(null)

  useEffect(() => {
    let vivo = true
    lerNota(nfceId)
      .then((n) => vivo && setNota(n))
      .catch(() => undefined)
    return () => {
      vivo = false
    }
  }, [nfceId])

  const sefaz = nota?.uf ? `SEFAZ-${nota.uf}` : 'SEFAZ'
  const homologacao = !!nota && nota.ambiente !== 1
  const podeTransmitir = !fila.transmitindo && !!fila.notas?.length
  const fechar = () => {
    if (fila.transmitindo) return
    aoFechar()
  }

  return (
    <Janela
      aberta
      titulo="NFC-e emitida em contingência"
      aoFechar={fechar}
      fecharComEsc={!fila.transmitindo}
      largura={celular ? 480 : 960}
      rodape={
        <>
          <Botao onClick={() => void fila.transmitirAgora()} disabled={!podeTransmitir} data-testid="n05-transmitir">
            {fila.transmitindo ? 'Transmitindo' : 'Transmitir agora'}
          </Botao>
          <Botao variante="principal" tecla="Enter" onClick={fechar} disabled={fila.transmitindo} data-testid="n05-continuar">
            {celular ? 'Continuar' : 'Continuar vendendo'}
          </Botao>
        </>
      }
    >
      <Atalho aoEnter={fechar} ativo={!fila.transmitindo} />
      <div className="grid gap-6 text-corpo tablet:grid-cols-[minmax(0,1fr)_288px]" data-testid="n05" data-transmitindo={fila.transmitindo ? 'sim' : 'nao'}>
        <div className="flex min-w-0 flex-col gap-5">
          <Aviso tom="aviso" titulo={`A ${sefaz} não respondeu`}>
            A venda não parou: a nota saiu em contingência offline (tpEmis 9).
          </Aviso>

          <div className="flex flex-col gap-1.5">
            <p className="text-tinta" data-testid="n05-nota">
              {nota ? `NFC-e ${numeroNota(nota.numero)} · série ${nota.serie} · ${reais(nota.valorTotal)}` : 'NFC-e'}
            </p>
            {homologacao && <Situacao tom="aviso">Homologação · sem valor fiscal</Situacao>}
            <p className="text-celula text-secundario">
              DANFE impresso na hora com “EMITIDA EM CONTINGÊNCIA” e “Pendente de autorização”. A nota precisa chegar à SEFAZ em até {PRAZO_HORAS} h: use
              Transmitir agora quando ela voltar. A transmissão automática ainda não está ligada.
            </p>
            {impressao && <LinhaImpressao i={impressao} />}
          </div>

          <section aria-label="Fila de transmissão" className="flex flex-col gap-2">
            <div className="flex flex-col gap-0.5 tablet:flex-row tablet:items-baseline tablet:justify-between tablet:gap-3">
              <h2 className="text-celula text-secundario">Fila de transmissão</h2>
              <span className="text-meta text-secundario" data-testid="n05-prazo-regra">
                prazo de até {PRAZO_HORAS} h por nota · a confirmar
              </span>
            </div>
            {fila.erro ? (
              <Aviso tom="erro" titulo="Não foi possível ler a fila" acao={<Botao tamanho="compacto" onClick={() => void fila.recarregar()}>Tentar de novo</Botao>}>
                {fila.erro}
              </Aviso>
            ) : fila.notas === null ? (
              <p role="status" className="py-6 text-center text-celula text-apagado">
                Lendo a fila
              </p>
            ) : (
              <FilaTransmissao notas={fila.notas} situacoes={fila.situacoes} agora={hora} destaqueId={nfceId} />
            )}
            {fila.resumo && (
              <Aviso tom={fila.resumo.tom} titulo={fila.resumo.titulo}>
                {fila.resumo.texto}
              </Aviso>
            )}
          </section>

          <p className="flex items-start gap-2 text-meta text-secundario">
            <Icone nome="relogio" className="mt-0.5 shrink-0" />
            Nota perto do fim do prazo aparece em destaque aqui e em Notas emitidas.
          </p>
        </div>

        {!celular && <PreviaDoDanfe nfceId={nfceId} />}
      </div>
    </Janela>
  )
}

function LinhaImpressao({ i }: { i: ImpressaoDoDanfe }) {
  const texto =
    i.estado === 'andando'
      ? 'Imprimindo o DANFE'
      : i.estado === 'impresso'
        ? 'DANFE impresso'
        : i.estado === 'falhou'
          ? `DANFE não impresso: ${i.falha ?? 'erro ao imprimir'}`
          : 'A impressão automática ainda não está ligada neste caixa: abra o PDF'
  const tom = i.estado === 'falhou' ? 'erro' : i.estado === 'impresso' ? 'positivo' : 'apagado'
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="n05-impressao" data-estado={i.estado}>
      <Situacao tom={tom}>{texto}</Situacao>
      {i.aviso && <span className="text-meta text-secundario">{i.aviso}</span>}
      {i.estado !== 'andando' && i.aoImprimir && (
        <Botao tamanho="compacto" variante="fantasma" icone="impressora" onClick={i.aoImprimir}>
          Imprimir de novo
        </Botao>
      )}
      {i.estado !== 'andando' && i.aoAbrirPdf && (
        <Botao tamanho="compacto" variante="fantasma" onClick={i.aoAbrirPdf}>
          Abrir PDF
        </Botao>
      )}
    </div>
  )
}

/** O mesmo Documento que a impressora recebe (N03), lado a lado com a fila. Falha da prévia não atrapalha a fila. */
function PreviaDoDanfe({ nfceId }: { nfceId: string }) {
  const [linhas, setLinhas] = useState<ReturnType<typeof paraLinhasBobina> | null>(null)
  const [indisponivel, setIndisponivel] = useState(false)
  useEffect(() => {
    let vivo = true
    carregarDanfe(nfceId)
      .then((p) => vivo && setLinhas(paraLinhasBobina(p.documento)))
      .catch(() => vivo && setIndisponivel(true))
    return () => {
      vivo = false
    }
  }, [nfceId])
  const corpo: ReactNode = useMemo(
    () =>
      linhas ? (
        <Bobina linhas={linhas} rotulo="DANFE NFC-e em contingência" largura={288} className="[&>div:first-child]:px-3 [&>div:first-child]:text-[10px] [&>div:first-child]:leading-4" />
      ) : (
        <p role="status" className="py-10 text-center text-celula text-apagado">
          {indisponivel ? 'Prévia do DANFE indisponível' : 'Carregando o DANFE'}
        </p>
      ),
    [linhas, indisponivel],
  )
  return (
    <aside aria-label="DANFE na tela" tabIndex={0} className="min-w-0 self-start rounded-cartao bg-campo p-3 tablet:max-h-[460px] tablet:overflow-y-auto focus-visible:outline-none" data-testid="n05-danfe">
      {corpo}
    </aside>
  )
}

/** Enter dentro da camada da janela (a Janela abre uma camada de teclado própria). Sobre um botão, o Enter é do botão. */
function Atalho({ aoEnter, ativo }: { aoEnter: () => void; ativo: boolean }) {
  useTeclas({ Enter: () => (ativo ? aoEnter() : false) }, { tambemEmCampo: true })
  return null
}
