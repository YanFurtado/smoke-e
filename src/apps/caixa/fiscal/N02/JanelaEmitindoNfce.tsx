// N02 · Emitindo e autorizada. Abre por cima da venda do Cupom fiscal (N01) assim que o finalizar_venda deixa a NFC-e pendente e a
// venda "aguardando autorização". Chama a função fiscal-emitir UMA vez (trava síncrona, em ../_comum/emissao.ts) e mostra o que o
// BANCO diz depois: autorizada (protocolo, chave, DANFE) ou em contingência. Qualquer outro desfecho (rejeitada, denegada, sem resposta,
// recusa de cadastro, sem certificado, transmissão desligada, 403, 502, resposta perdida) abre a N07 por cima, com o motivo, e a venda
// continua aguardando com o mesmo número: o caixa nunca fica preso. Nunca afirma "autorizada" ou "rejeitada" sem o banco dizer.
//
// Nota que sai em contingência (tpEmis 9): a N05 assume a janela (fila de transmissão, prazo de 24 h, Transmitir agora); a impressão do DANFE continua aqui.
//
// Esta janela não decide nada de dinheiro, numeração ou senha: tudo isso é do banco (finalizar_venda, nfce_atualizar, abandonar_nfce_rejeitada).

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Aviso, Botao, Icone, Janela, Situacao, cx, reais, useTeclas } from '@/ui'
import { JanelaContingencia } from '../N05'
import { JanelaRejeicao } from '../N07'
import { DIVERGENCIA, emitirNfce, lerNota, urlDanfe, type NotaEmitida, type ResultadoEmissao } from '../_comum/emissao'
import { chaveEmBlocos, documentoFormatado, horaComSegundos, nomeDoAmbiente, numeroNota, rotuloDocumento } from '../_comum/formato'
import { impressaoDanfe } from './encaixes'

export interface NfceEmitida {
  nfceId: string
  vendaId: string
  serie: number
  numero: number
  situacao: 'autorizada' | 'contingencia'
  chave: string | null
  protocolo: string | null
  /** O banco diz que a nota é de homologação (sem valor fiscal). */
  homologacao: boolean
}

export type ComoFechou =
  /** Autorizada ou em contingência: a venda já está finalizada. */
  | 'emitida'
  /** Voltou à venda sem emitir: a venda continua "aguardando autorização", com o mesmo número. */
  | 'aguardando'
  /** Venda abandonada ou denegada tratada (N07): a venda foi cancelada. */
  | 'cancelada'

export interface JanelaEmitindoNfceProps {
  aberta: boolean
  /** public.nfce.id, vindo do finalizar_venda (ou da lista de vendas aguardando). */
  nfceId: string
  vendaId: string
  /** A nota ficou emitida (o banco diz autorizada ou contingência): chamada uma vez, quando o resultado aparece. */
  aoEmitida?: (r: NfceEmitida) => void
  /** A janela foi fechada. `como` diz em que pé ficou a venda. */
  aoFechar: (como: ComoFechou) => void
}

type Fase = 'emitindo' | 'pronta' | 'encerrada' | 'rejeicao'
type Impressao = 'andando' | 'impresso' | 'falhou' | 'so_pdf'

const mensagem = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Erro ao imprimir. Tente de novo')

export function JanelaEmitindoNfce(props: JanelaEmitindoNfceProps) {
  if (!props.aberta) return null
  return <JanelaAberta {...props} />
}

function JanelaAberta({ nfceId, vendaId, aoEmitida, aoFechar }: JanelaEmitindoNfceProps) {
  const [fase, setFase] = useState<Fase>('emitindo')
  const [nota, setNota] = useState<NotaEmitida | null>(null)
  const [rejeicao, setRejeicao] = useState<{ erros?: string[]; mensagem?: string; chave: number } | null>(null)
  const [segundos, setSegundos] = useState(0)
  const [segundosTotal, setSegundosTotal] = useState<number | null>(null)
  const [impressao, setImpressao] = useState<Impressao | null>(null)
  const [falha, setFalha] = useState<string | null>(null)
  const [avisoImpressao, setAvisoImpressao] = useState<string | null>(null)
  const [erroPdf, setErroPdf] = useState<string | null>(null)
  const ativa = useRef(true)
  const iniciada = useRef(false)
  const t0 = useRef(Date.now())
  const anunciada = useRef(false)
  const emitidaNaN07 = useRef(false)
  const canceladaNaN07 = useRef(false)
  // trava síncrona da impressão: Enter duplo ou clique repetido não mandam o DANFE duas vezes
  const imprimindo = useRef(false)

  const sair = (como: ComoFechou) => aoFechar(como)

  const aplicar = (r: ResultadoEmissao) => {
    if (r.nota) setNota(r.nota)
    if (r.tipo === 'emitida') {
      setSegundosTotal(Math.max(0, Math.round((Date.now() - t0.current) / 1000)))
      setFase('pronta')
    } else if (r.tipo === 'encerrada') {
      setFase('encerrada')
    } else {
      setRejeicao({ erros: r.erros, mensagem: r.mensagem, chave: 0 })
      setFase('rejeicao')
    }
  }

  // Uma emissão por janela (a trava por nota está em emitirNfce). O efeito roda duas vezes no StrictMode: `iniciada` segura a segunda.
  useEffect(() => {
    ativa.current = true
    if (!iniciada.current) {
      iniciada.current = true
      void emitirNfce(nfceId).then((r) => {
        if (ativa.current) aplicar(r)
      })
    }
    return () => {
      ativa.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // O cabeçalho (número, cliente, total) vem do banco assim que a janela abre, antes da resposta da SEFAZ.
  useEffect(() => {
    let vivo = true
    lerNota(nfceId)
      .then((n) => vivo && setNota((atual) => atual ?? n))
      .catch(() => undefined)
    return () => {
      vivo = false
    }
  }, [nfceId])

  useEffect(() => {
    if (fase !== 'emitindo') return
    const id = setInterval(() => setSegundos(Math.floor((Date.now() - t0.current) / 1000)), 1000)
    return () => clearInterval(id)
  }, [fase])

  const imprimir = async () => {
    if (imprimindo.current) return
    if (!impressaoDanfe) return setImpressao('so_pdf')
    imprimindo.current = true
    setImpressao('andando')
    setFalha(null)
    setAvisoImpressao(null)
    try {
      const r = await impressaoDanfe.imprimirDanfeNfce(nfceId)
      if (ativa.current) {
        setImpressao('impresso')
        if (r && 'aviso' in r && r.aviso) setAvisoImpressao(r.aviso)
      }
    } catch (e) {
      if (ativa.current) {
        setImpressao('falhou')
        setFalha(mensagem(e))
      }
    } finally {
      imprimindo.current = false
    }
  }

  // Nota emitida (o banco confirmou): avisa quem abriu e imprime o DANFE sozinho, uma vez.
  useEffect(() => {
    if (fase !== 'pronta' || !nota || anunciada.current) return
    anunciada.current = true
    aoEmitida?.({
      nfceId,
      vendaId,
      serie: nota.serie,
      numero: nota.numero,
      situacao: nota.situacao === 'contingencia' ? 'contingencia' : 'autorizada',
      chave: nota.chave,
      protocolo: nota.protocolo,
      homologacao: nota.ambiente !== 1,
    })
    void imprimir()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fase, nota])

  const abrirPdf = async () => {
    setErroPdf(null)
    // A janela abre já no clique (o navegador bloqueia janela aberta depois de uma espera).
    const janela = window.open('', '_blank')
    try {
      const url = await urlDanfe(nfceId)
      if (janela) janela.location.href = url
      else window.location.assign(url)
    } catch (e) {
      janela?.close()
      setErroPdf(e instanceof Error ? e.message : 'DANFE indisponível agora')
    }
  }

  // A N07 por cima de tudo que não é "o banco diz emitida".
  if (fase === 'rejeicao' && rejeicao) {
    return (
      <JanelaRejeicao
        key={rejeicao.chave}
        aberta
        nfceId={nfceId}
        recusaLocal={rejeicao.erros}
        motivoInicial={rejeicao.mensagem}
        aoFechar={() => {
          // A N07 fecha logo depois de avisar que autorizou: aqui isso vira o resultado da N02, não o fim da janela.
          if (emitidaNaN07.current) return
          sair(canceladaNaN07.current ? 'cancelada' : 'aguardando')
        }}
        aoAutorizada={() => {
          emitidaNaN07.current = true
          // Autorizada na reemissão ou na consulta: o banco confirma antes de a N02 afirmar.
          lerNota(nfceId)
            .then((n) => {
              if (!ativa.current) return
              if (n.situacao === 'autorizada' || n.situacao === 'contingencia') {
                setNota(n)
                setSegundosTotal(null)
                setFase('pronta')
              } else {
                emitidaNaN07.current = false
                setRejeicao({ mensagem: DIVERGENCIA, chave: Date.now() })
              }
            })
            .catch(() => {
              if (!ativa.current) return
              emitidaNaN07.current = false
              setRejeicao({ mensagem: 'Não foi possível conferir a situação da NFC-e no sistema. Consulte a SEFAZ', chave: Date.now() })
            })
        }}
        aoAbandonada={() => {
          canceladaNaN07.current = true
        }}
        aoDenegadaTratada={() => {
          canceladaNaN07.current = true
        }}
      />
    )
  }

  const contingencia = nota?.situacao === 'contingencia'
  const homologacao = !!nota && nota.ambiente !== 1
  const documento = documentoFormatado(nota?.documento)
  const emitindo = fase === 'emitindo'
  const pronta = fase === 'pronta'
  const podeFechar = !emitindo && impressao !== 'andando'
  const sefaz = nota?.uf ? `SEFAZ-${nota.uf}` : 'SEFAZ'
  const titulo = emitindo ? 'Emitindo NFC-e' : fase === 'encerrada' ? `NFC-e ${nota?.situacao === 'inutilizada' ? 'inutilizada' : 'cancelada'}` : contingencia ? 'NFC-e emitida em contingência' : 'NFC-e autorizada'

  const fechar = () => {
    if (!podeFechar) return
    sair(pronta ? 'emitida' : fase === 'encerrada' ? 'cancelada' : 'aguardando')
  }

  // Nota que saiu em contingência (tpEmis 9): a N05 mostra a fila de transmissão e o prazo de 24 h. A impressão do DANFE continua daqui.
  if (pronta && contingencia) {
    return (
      <JanelaContingencia
        aberta
        nfceId={nfceId}
        aoFechar={fechar}
        impressao={
          impressao
            ? {
                estado: impressao,
                falha: falha,
                aviso: erroPdf ?? avisoImpressao,
                aoImprimir: impressaoDanfe ? () => void imprimir() : undefined,
                aoAbrirPdf: nota?.danfePath ? () => void abrirPdf() : undefined,
              }
            : undefined
        }
      />
    )
  }

  return (
    <Janela
      aberta
      titulo={titulo}
      aoFechar={fechar}
      fecharComEsc={podeFechar}
      largura={640}
      rodape={
        emitindo ? (
          <Botao variante="principal" disabled>
            Emitindo
          </Botao>
        ) : (
          <>
            {pronta && nota?.danfePath && (
              <Botao icone="impressora" onClick={() => void abrirPdf()}>
                Abrir DANFE em PDF
              </Botao>
            )}
            {pronta && impressaoDanfe && impressao !== 'andando' && (
              <Botao icone="impressora" onClick={() => void imprimir()}>
                Imprimir de novo
              </Botao>
            )}
            <Botao variante="principal" tecla="Enter" onClick={fechar} disabled={!podeFechar}>
              {fase === 'encerrada' ? 'Entendi' : 'Concluir'}
            </Botao>
          </>
        )
      }
    >
      <Atalho aoEnter={fechar} ativo={podeFechar} />
      <div className="flex flex-col gap-5 text-corpo" data-testid="n02" data-fase={fase}>
        <div className="flex items-start justify-between gap-4 border-b border-linha pb-4">
          <div className="min-w-0">
            <p className="text-tinta" data-testid="n02-nota">
              {nota ? `NFC-e ${numeroNota(nota.numero)} · série ${nota.serie}` : 'NFC-e'}
            </p>
            <p className="text-celula text-secundario">
              {nota ? [nota.cliente ?? 'Consumidor não identificado', documento && `${rotuloDocumento(documento)} ${documento}`].filter(Boolean).join(' · ') : 'Lendo a nota'}
            </p>
            {homologacao && (
              <Situacao tom="aviso" className="mt-1.5">
                Homologação · sem valor fiscal
              </Situacao>
            )}
          </div>
          <p className="shrink-0 font-mono text-janela text-tinta">{nota ? reais(nota.valorTotal) : '—'}</p>
        </div>

        {fase === 'encerrada' ? (
          <Aviso tom="info" titulo={`Esta NFC-e já está ${nota?.situacao === 'inutilizada' ? 'inutilizada' : 'cancelada'}`}>
            Não há o que emitir. Veja a nota em Notas emitidas.
          </Aviso>
        ) : (
          <>
            <ol aria-label="Etapas da emissão" className="flex flex-col gap-5">
              <Passo
                estado={emitindo ? 'andando' : 'feito'}
                titulo={emitindo ? `Assinando e enviando à ${sefaz}` : contingencia ? 'Assinada com o certificado A1 (sem transmitir)' : `Assinada e enviada à ${sefaz}`}
                sub={`${nota ? `Ambiente de ${nomeDoAmbiente(nota.ambiente)}` : 'Ambiente'} · modelo 65`}
                direita={emitindo ? `${segundos} s` : segundosTotal ? `${segundosTotal} s` : undefined}
                ultimo={false}
                testid="n02-passo-envio"
              />
              <Passo
                estado={emitindo ? 'espera' : 'feito'}
                titulo={emitindo ? `Resposta da ${sefaz}` : contingencia ? 'Emitida em contingência' : 'Autorizada'}
                sub={
                  emitindo
                    ? 'A SEFAZ pode levar até 1 minuto. Não feche esta janela'
                    : contingencia
                      ? `Desde ${horaComSegundos(nota?.dhCont ?? nota?.dhEmi ?? null)}${nota?.motivoContingencia ? ` · ${nota.motivoContingencia}` : ''}`
                      : `Protocolo ${nota?.protocolo ?? '—'} · ${horaComSegundos(nota?.dhRecbto ?? nota?.dhEmi ?? null)}`
                }
                ultimo={false}
                testid="n02-passo-resposta"
              >
                {pronta && nota?.chave && (
                  <div className="mt-3 rounded-controle bg-campo px-4 py-3">
                    <p className="text-meta text-secundario">Chave de acesso</p>
                    <p className="break-words font-mono text-celula text-tinta" data-testid="n02-chave">
                      {chaveEmBlocos(nota.chave)}
                    </p>
                  </div>
                )}
              </Passo>
              <Passo
                estado={!pronta ? 'espera' : impressao === 'andando' ? 'andando' : impressao === 'falhou' ? 'erro' : impressao === 'impresso' ? 'feito' : 'espera'}
                titulo={impressao === 'andando' ? 'Imprimindo o DANFE' : impressao === 'impresso' ? 'DANFE impresso' : impressao === 'falhou' ? 'DANFE não impresso' : 'DANFE'}
                sub={
                  impressao === 'falhou'
                    ? (falha ?? 'Erro ao imprimir')
                    : impressao === 'so_pdf'
                      ? 'A impressão automática ainda não está ligada neste caixa: abra o PDF'
                      : avisoImpressao ?? 'Impressora do caixa · 80 mm'
                }
                ultimo
                testid="n02-passo-danfe"
              />
            </ol>
          </>
        )}
        {erroPdf && <Aviso tom="erro" titulo={erroPdf} />}
      </div>
    </Janela>
  )
}

type EstadoPasso = 'feito' | 'andando' | 'espera' | 'erro'

function Passo({
  estado,
  titulo,
  sub,
  direita,
  ultimo,
  testid,
  children,
}: {
  estado: EstadoPasso
  titulo: string
  sub?: string
  direita?: string
  ultimo: boolean
  testid: string
  children?: ReactNode
}) {
  return (
    <li className="relative grid grid-cols-[28px_minmax(0,1fr)_auto] gap-x-3" data-testid={testid} data-estado={estado}>
      {!ultimo && <span aria-hidden className="absolute top-7 -bottom-5 left-[13.5px] w-px bg-linha" />}
      <span className="relative flex size-7 items-center justify-center" aria-hidden>
        {estado === 'feito' && (
          <span className="flex size-7 items-center justify-center rounded-full bg-positivo text-white">
            <Icone nome="ok" />
          </span>
        )}
        {estado === 'andando' && <span className="size-7 rounded-full border-2 border-app border-t-transparent motion-safe:animate-spin" />}
        {estado === 'espera' && <span className="size-7 rounded-full border-2 border-linha-forte" />}
        {estado === 'erro' && (
          <span className="flex size-7 items-center justify-center rounded-full bg-erro text-white">
            <Icone nome="fechar" />
          </span>
        )}
      </span>
      <div className="min-w-0">
        <p className={cx('text-tinta', estado === 'espera' && 'text-secundario')}>{titulo}</p>
        {sub && <p className="text-meta text-secundario">{sub}</p>}
        {children}
      </div>
      {direita && <span className="font-mono text-celula text-secundario">{direita}</span>}
    </li>
  )
}

/** Enter dentro da camada da janela (a Janela abre uma camada de teclado própria). Sobre um botão, o Enter é do botão. */
function Atalho({ aoEnter, ativo }: { aoEnter: () => void; ativo: boolean }) {
  useTeclas({ Enter: () => (ativo ? aoEnter() : false) }, { tambemEmCampo: true })
  return null
}
