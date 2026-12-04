// N07 · Rejeição da SEFAZ (FS-02, P15). Abre por cima da venda do Cupom fiscal quando a NFC-e volta
// rejeitada (ou recusada antes da SEFAZ, por cadastro). A venda fica "aguardando autorização" com o mesmo
// número: corrigido o produto no HOST, "Emitir de novo" reemite com ele. "Abandonar a venda" pede a senha
// do supervisor, cancela a venda (estoque e crédito voltam) e o número vai para a inutilização, e só vale com a
// NFC-e 'rejeitada' (a SEFAZ respondeu que não). 'pendente' (sem resposta) pode estar autorizada: pede "Consultar
// na SEFAZ" e só deixa "Emitir de novo" depois que a SEFAZ disser que não conhece a nota (cada reemissão com chave
// nova daria 539 e a nota pode estar autorizada). cStat 204 e 539 (duplicidade) também não abandonam: o número pode
// estar autorizado. 'denegada' não se corrige no cadastro: mensagem de suporte, sem emitir nem abandonar.
// "Emitir em contingência" (FS-06, só para a nota sem resposta) fica DESLIGADO por padrão, com o motivo escrito (flag da N05); ligado, só vale
// com a mesma condição de "Emitir de novo" (pendente com chave: depois de consultar).

import { useEffect, useMemo, useRef, useState } from 'react'
import { ErroRpc } from '@/lib/rpc'
import { useSessao } from '@/lib/sessao'
import { Aviso, Botao, Campo, Icone, Janela, SenhaSupervisor, cx, useTamanho, useTeclas } from '@/ui'
import { emissaoOffline } from '../N05/flags'
import * as dados from './dados'
import { AVISO_CAMPO, ROTULO_CAMPO, ehDuplicidade, explicar, explicarDenegada, explicarSemResposta, formatarCampo, itemDoMotivo, motivoLimpo } from './explicacao'

export interface JanelaRejeicaoProps {
  aberta: boolean
  /** NFC-e rejeitada (public.nfce.id). */
  nfceId: string | null
  /** Recusa antes da SEFAZ (422 da função fiscal-emitir, codigo "cadastro"): as correções que o serviço listou. */
  recusaLocal?: string[]
  /** Voltar à venda (Esc). A venda continua aguardando com o mesmo número. */
  aoFechar: () => void
  /** A SEFAZ autorizou na reemissão: o caixa imprime o DANFE (danfe_path) e segue. */
  aoAutorizada?: (r: dados.RespostaEmissao) => void
  /** Por que a emissão não saiu (ex.: sem certificado, transmissão desligada, sem permissão): aparece no alto da janela. */
  motivoInicial?: string
  /** Venda abandonada: o número fica para inutilizar. */
  aoAbandonada?: (nota: { serie: number; numero: number }) => void
  /** NFC-e denegada tratada pelo administrador (provisório): a venda foi cancelada e o número NÃO vai para a inutilização. */
  aoDenegadaTratada?: (nota: { serie: number; numero: number }) => void
}

const numero = (n: number) => n.toLocaleString('pt-BR')
const hora = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(iso)) : ''

type Etapa = 'rejeicao' | 'abandonar' | 'abandonada' | 'tratar_denegada' | 'denegada_tratada'

/** Códigos do banco que dizem que a nota não está mais como a tela achava: relê a nota e mostra a mensagem dele. */
const CODIGOS_DE_ESTADO = ['nfce_duplicidade', 'nfce_pendente', 'nfce_denegada', 'nfce_situacao', 'nfce_transmitindo', 'nao_se_aplica']

export function JanelaRejeicao(props: JanelaRejeicaoProps) {
  if (!props.aberta || !props.nfceId) return null
  return <JanelaAberta {...props} nfceId={props.nfceId} />
}

function JanelaAberta({ nfceId, recusaLocal, motivoInicial, aoFechar, aoAutorizada, aoAbandonada, aoDenegadaTratada }: JanelaRejeicaoProps & { nfceId: string }) {
  const { sessao } = useSessao()
  const celular = useTamanho() === 'celular'
  const [nota, setNota] = useState<dados.NotaRejeitada | null>(null)
  const [erroCarga, setErroCarga] = useState<string | null>(null)
  const [locais, setLocais] = useState<string[]>(recusaLocal ?? [])
  const [etapa, setEtapa] = useState<Etapa>('rejeicao')
  const [enviando, setEnviando] = useState(false)
  const [aviso, setAviso] = useState<{ tom: 'erro' | 'aviso' | 'info'; texto: string } | null>(null)
  const [motivo, setMotivo] = useState('')
  const [erroMotivo, setErroMotivo] = useState<string>()
  const [senha, setSenha] = useState<{ id: string; nome: string; perfil: string }[] | null>(null)
  // A senha que a janela de senha está pedindo: do supervisor (abandonar) ou do administrador (denegada).
  const [senhaPara, setSenhaPara] = useState<'abandonar' | 'denegada'>('abandonar')
  const [erroSenha, setErroSenha] = useState<string>()
  const [conferindo, setConferindo] = useState(false)
  const [consultando, setConsultando] = useState(false)
  // Nota pendente com chave: só depois de a SEFAZ responder "não encontrada" o "Emitir de novo" aparece.
  const [naoExisteNaSefaz, setNaoExisteNaSefaz] = useState(false)
  const botaoEmitir = useRef<HTMLButtonElement>(null)

  const carregar = async () => {
    try {
      setNota(await dados.carregarNota(nfceId))
      setErroCarga(null)
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : 'Não foi possível ler a nota')
    }
  }
  useEffect(() => {
    void carregar()
  }, [nfceId]) // eslint-disable-line react-hooks/exhaustive-deps

  // FS-06: emitir em contingência só com a flag da N05 ligada (padrão: desligada, com o motivo escrito na tela).
  const offline = useMemo(() => emissaoOffline(), [])

  const emitir = async (contingencia = false) => {
    if (!nota || enviando || !podeEmitir) return
    if (contingencia && !offline.ligada) return
    setEnviando(true)
    setAviso(null)
    try {
      const r = contingencia ? await dados.emitirEmContingencia(nota.id, `SEFAZ-${nota.uf} sem resposta no balcão: nota emitida em contingência`) : await dados.emitirDeNovo(nota.id)
      if (r.status === 200 && (r.situacao === 'autorizada' || r.situacao === 'contingencia')) {
        aoAutorizada?.(r)
        aoFechar()
        return
      }
      if (r.codigo && CODIGOS_DE_ESTADO.includes(r.codigo)) {
        // nfce_transmitindo: outra emissão desta nota está em andamento. Os outros: a nota mudou de estado desde que a tela leu.
        setAviso({ tom: 'aviso', texto: r.erro ?? 'A nota está em outro estado: leia de novo' })
      } else if (r.status === 422 && r.erros?.length) {
        setLocais(r.erros)
        setAviso({ tom: 'erro', texto: 'Ainda não dá para emitir: o cadastro continua com problema' })
      } else if (r.status === 504 || r.situacao === 'sem_resposta') {
        setAviso({ tom: 'aviso', texto: 'A SEFAZ não respondeu. Tente de novo em instantes; a venda continua com o mesmo número' })
      } else if (r.status === 200 && r.situacao === 'denegada') {
        setLocais([])
        setAviso({ tom: 'erro', texto: 'A SEFAZ negou o uso da NFC-e (denegada): emitir de novo não resolve' })
      } else if (r.status === 200) {
        setLocais([])
        setAviso({ tom: 'erro', texto: 'A SEFAZ rejeitou de novo' })
      } else {
        setAviso({ tom: 'erro', texto: r.erro ?? 'Serviço fiscal indisponível. Tente de novo' })
      }
      await carregar()
    } finally {
      setEnviando(false)
    }
  }

  const consultar = async () => {
    if (!nota || enviando) return
    setEnviando(true)
    setConsultando(true)
    setAviso(null)
    try {
      const r = await dados.consultarNaSefaz(nota.id)
      if (r.status === 200 && r.situacao === 'autorizada') {
        // A venda foi finalizada pelo banco (nfce_atualizar). Sem DANFE aqui: reimprima em Notas emitidas (N04).
        aoAutorizada?.({ status: 200, situacao: 'autorizada', chave: nota.chave, cstat: r.cstat, motivo: r.motivo, danfe_path: null })
        aoFechar()
        return
      }
      if (r.status === 200 && r.situacao === 'denegada') setAviso({ tom: 'erro', texto: 'A SEFAZ negou o uso da NFC-e (denegada)' })
      else if (r.status === 200 && r.situacao === 'cancelada') setAviso({ tom: 'erro', texto: 'A SEFAZ informa que esta NFC-e está cancelada. Avise o suporte' })
      else if (r.status === 200 && r.situacao === 'nao_encontrada') {
        setNaoExisteNaSefaz(true)
        setAviso({ tom: 'info', texto: 'A SEFAZ não conhece esta NFC-e: pode emitir de novo, com o mesmo número' })
      }
      else if (r.status === 200 && r.situacao !== 'sem_resposta') setAviso({ tom: 'info', texto: `SEFAZ: ${[r.cstat, r.motivo].filter(Boolean).join(' ')}`.trim() })
      else if (r.status === 200 || r.status === 504 || r.status === 0) setAviso({ tom: 'aviso', texto: 'A SEFAZ não respondeu. Tente de novo em instantes' })
      else setAviso({ tom: 'erro', texto: [r.erro, ...(r.erros ?? [])].filter(Boolean).join(': ') || 'Consulta indisponível. Tente de novo' })
      await carregar()
    } finally {
      setEnviando(false)
      setConsultando(false)
    }
  }

  const abandonarCom = async (token: string | null) => {
    if (!nota) return
    await dados.abandonar(nota.vendaId, motivo.trim(), token)
    setSenha(null)
    setEtapa('abandonada')
    aoAbandonada?.({ serie: nota.serie, numero: nota.numero })
  }

  const confirmarAbandono = async () => {
    if (nota?.situacao !== 'rejeitada' || ehDuplicidade(nota.cstat)) return // só a SEFAZ ter respondido "não" libera abandonar
    if (!motivo.trim()) return setErroMotivo('Informe o motivo')
    setErroMotivo(undefined)
    setEnviando(true)
    setAviso(null)
    try {
      await abandonarCom(null)
    } catch (e) {
      if (e instanceof ErroRpc && (e.codigo === 'senha_supervisor' || e.codigo === 'senha_administrador')) {
        setErroSenha(undefined)
        setSenhaPara('abandonar')
        setSenha(await dados.listarAutorizadores(sessao?.loja.id ?? '').catch(() => []))
      } else if (e instanceof ErroRpc && CODIGOS_DE_ESTADO.includes(e.codigo)) {
        // O banco recusou abandonar (duplicidade, pendente, denegada…): a nota não é o que a tela achava. Mostra o texto dele e relê.
        setEtapa('rejeicao')
        setAviso({ tom: 'erro', texto: e.message })
        await carregar()
      } else {
        setAviso({ tom: 'erro', texto: e instanceof Error ? e.message : 'Não foi possível abandonar' })
      }
    } finally {
      setEnviando(false)
    }
  }

  const autorizarEAbandonar = async (autorizadorId: string, senhaDigitada: string) => {
    if (!nota) return
    setConferindo(true)
    try {
      const token = await dados.pedirToken(autorizadorId, senhaDigitada, `NFC-e ${nota.numero} rejeitada abandonada · ${motivo.trim()}`)
      await abandonarCom(token)
    } catch (e) {
      setErroSenha(e instanceof Error ? e.message : 'Senha incorreta')
    } finally {
      setConferindo(false)
    }
  }

  const tratarCom = async (token: string | null) => {
    if (!nota) return
    await dados.tratarDenegada(nota.vendaId, motivo.trim(), token)
    setSenha(null)
    setEtapa('denegada_tratada')
    aoDenegadaTratada?.({ serie: nota.serie, numero: nota.numero })
  }

  const confirmarTratarDenegada = async () => {
    if (nota?.situacao !== 'denegada') return
    if (motivo.trim().length < 5) return setErroMotivo('Informe o motivo (pelo menos 5 caracteres)')
    setErroMotivo(undefined)
    setEnviando(true)
    setAviso(null)
    try {
      await tratarCom(null)
    } catch (e) {
      if (e instanceof ErroRpc && (e.codigo === 'senha_administrador' || e.codigo === 'senha_supervisor')) {
        setErroSenha(undefined)
        setSenhaPara('denegada')
        setSenha(await dados.listarAdministradores(sessao?.loja.id ?? '').catch(() => []))
      } else if (e instanceof ErroRpc && CODIGOS_DE_ESTADO.includes(e.codigo)) {
        setEtapa('rejeicao')
        setAviso({ tom: 'erro', texto: e.message })
        await carregar()
      } else {
        setAviso({ tom: 'erro', texto: e instanceof Error ? e.message : 'Não foi possível cancelar a venda' })
      }
    } finally {
      setEnviando(false)
    }
  }

  const autorizarETratar = async (autorizadorId: string, senhaDigitada: string) => {
    if (!nota) return
    setConferindo(true)
    try {
      const token = await dados.pedirTokenAdministrador(autorizadorId, senhaDigitada, `NFC-e ${nota.numero} denegada · ${motivo.trim()}`)
      await tratarCom(token)
    } catch (e) {
      setErroSenha(e instanceof Error ? e.message : 'Senha incorreta')
    } finally {
      setConferindo(false)
    }
  }

  const situacao = nota?.situacao
  const denegada = situacao === 'denegada'
  const semResposta = situacao === 'pendente'
  // 204/539: a SEFAZ já tem uma nota com este número. Chega como rejeitada (versões antigas) ou como pendente (o serviço nunca devolve rejeitada).
  const duplicidade = (situacao === 'rejeitada' || situacao === 'pendente') && ehDuplicidade(nota?.cstat)
  const podeAbandonar = situacao === 'rejeitada' && !duplicidade
  const podeConsultar = (semResposta || duplicidade) && !!nota?.chave
  // Pendente com chave: a SEFAZ pode ter autorizado. Emitir de novo só depois de ela dizer que não conhece a nota.
  const podeEmitir = !denegada && !(semResposta && !!nota?.chave && !naoExisteNaSefaz)
  const nItem = podeAbandonar ? itemDoMotivo(nota?.xmotivo ?? null) : null
  const item = nota?.itens.find((i) => i.nItem === nItem) ?? null
  const exp = denegada ? explicarDenegada(nota?.cstat ?? null) : duplicidade ? explicar(nota?.cstat ?? null, null) : semResposta ? explicarSemResposta(!!nota?.chave) : explicar(locais.length ? null : (nota?.cstat ?? null), item?.codigo ?? null)
  const valorCampo = item && exp.campo && exp.campo !== 'ibscbs' && exp.campo !== 'preco' ? item[exp.campo] : null
  const reservado = nota ? `O número ${numero(nota.numero)} da série ${nota.serie} ficou reservado.` : ''
  const titulo = etapa === 'abandonada' ? 'Venda abandonada' : etapa === 'denegada_tratada' ? 'Venda cancelada' : etapa === 'tratar_denegada' ? 'Cancelar a venda da NFC-e denegada' : duplicidade ? 'A SEFAZ já tem uma nota com este número' : denegada ? 'A SEFAZ negou o uso da NFC-e' : semResposta ? 'NFC-e sem resposta da SEFAZ' : 'A SEFAZ rejeitou a NFC-e'

  const rodape =
    etapa === 'rejeicao' ? (
      <>
        {podeAbandonar && (
          <Botao variante="perigo" onClick={() => setEtapa('abandonar')} disabled={!nota || enviando} className={cx(!celular && 'mr-auto')}>
            Abandonar a venda
          </Botao>
        )}
        {podeConsultar && (
          <Botao onClick={() => void consultar()} disabled={enviando} className={cx(!celular && 'mr-auto')}>
            {consultando ? 'Consultando' : 'Consultar na SEFAZ'}
          </Botao>
        )}
        {denegada && (
          <Botao variante="perigo" onClick={() => setEtapa('tratar_denegada')} disabled={!nota || enviando} className={cx(!celular && 'mr-auto')}>
            Cancelar a venda (administrador)
          </Botao>
        )}
        <Botao tecla="Esc" onClick={aoFechar}>
          Voltar à venda
        </Botao>
        {podeEmitir && (
          <Botao ref={botaoEmitir} variante="principal" tecla="Enter" onClick={() => void emitir()} disabled={enviando || !nota}>
            {enviando && !consultando ? 'Enviando' : 'Emitir de novo'}
          </Botao>
        )}
      </>
    ) : etapa === 'abandonar' ? (
      <>
        <Botao onClick={() => setEtapa('rejeicao')} disabled={enviando}>
          Voltar
        </Botao>
        <Botao variante="perigo" tecla="Enter" onClick={() => void confirmarAbandono()} disabled={enviando}>
          {enviando ? 'Cancelando' : 'Abandonar e cancelar a venda'}
        </Botao>
      </>
    ) : etapa === 'tratar_denegada' ? (
      <>
        <Botao onClick={() => setEtapa('rejeicao')} disabled={enviando}>
          Voltar
        </Botao>
        <Botao variante="perigo" tecla="Enter" onClick={() => void confirmarTratarDenegada()} disabled={enviando}>
          {enviando ? 'Cancelando' : 'Cancelar a venda'}
        </Botao>
      </>
    ) : (
      <Botao variante="principal" tecla="Enter" onClick={aoFechar}>
        Entendi
      </Botao>
    )

  return (
    <>
      <Janela aberta titulo={titulo} aoFechar={aoFechar} largura={640} rodape={rodape} focoInicial={botaoEmitir}>
        <Atalhos etapa={etapa} aoEmitir={() => void emitir()} aoAbandonar={() => void confirmarAbandono()} aoTratar={() => void confirmarTratarDenegada()} aoEntendi={aoFechar} ativo={!senha && (podeEmitir || etapa !== 'rejeicao')} />
        {erroCarga && <Aviso tom="erro" titulo={erroCarga} />}
        {!nota && !erroCarga && <p className="text-celula text-apagado">Carregando…</p>}
        {nota && etapa === 'abandonada' && (
          <div className="flex flex-col gap-3 text-corpo" data-testid="n07-abandonada">
            <Aviso tom="positivo" titulo="Venda cancelada: o estoque e o crédito voltaram" />
            <p className="text-tinta">
              O número {numero(nota.numero)} da série {nota.serie} não foi usado. Ele entra na lista para inutilizar no HOST › Fiscal.
            </p>
          </div>
        )}
        {nota && etapa === 'denegada_tratada' && (
          <div className="flex flex-col gap-3 text-corpo" data-testid="n07-denegada-tratada">
            <Aviso tom="positivo" titulo="Venda cancelada: o estoque e o crédito voltaram" />
            <p className="text-tinta">
              O número {numero(nota.numero)} da série {nota.serie} foi usado pela SEFAZ nesta nota: não vai para a inutilização. Esta saída é provisória e aguarda o contador.
            </p>
          </div>
        )}
        {nota && etapa !== 'abandonada' && etapa !== 'denegada_tratada' && (
          <div className="flex flex-col gap-5 text-corpo" data-testid="n07">
            {motivoInicial && !aviso && <Aviso tom="erro" titulo={motivoInicial} />}
            {aviso && <Aviso tom={aviso.tom} titulo={aviso.texto} />}
            <div className="flex gap-3 rounded-cartao border border-erro/35 border-l-4 border-l-erro px-4 py-3">
              <Icone nome="aviso" className="mt-0.5 shrink-0 text-erro" />
              <div className="min-w-0">
                <p className="text-tinta" data-testid="n07-codigo">
                  {semResposta && !locais.length && !duplicidade ? 'Sem resposta da SEFAZ' : locais.length ? 'Recusada antes de ir para a SEFAZ' : `${nota.cstat ?? '—'} – ${motivoLimpo(nota.xmotivo)}`}
                </p>
                <p className="text-meta text-secundario">
                  {locais.length
                    ? 'O serviço fiscal conferiu o cadastro e achou o que corrigir'
                    : duplicidade
                      ? 'Ela pode já estar autorizada: consulte a SEFAZ'
                      : semResposta
                      ? nota.chave
                        ? 'A nota pode ter sido autorizada: consulte a SEFAZ antes de emitir de novo'
                        : 'A nota ainda não foi confirmada pela SEFAZ'
                      : `Resposta da SEFAZ-${nota.uf} às ${hora(nota.respondidaEm)}`}
                </p>
              </div>
            </div>

            {etapa === 'rejeicao' && semResposta && !duplicidade && (
              <Aviso
                tom={offline.ligada ? 'info' : 'aviso'}
                titulo="Emitir em contingência"
                acao={
                  <Botao tamanho="compacto" onClick={() => void emitir(true)} disabled={!offline.ligada || !podeEmitir || enviando || !nota} data-testid="n07-contingencia">
                    Emitir em contingência
                  </Botao>
                }
              >
                <span data-testid="n07-contingencia-motivo">
                  {offline.motivo}
                  {offline.ligada && !podeEmitir ? ' Consulte a SEFAZ antes: a nota pode já estar autorizada.' : ''}
                </span>
              </Aviso>
            )}

            {etapa === 'rejeicao' && (
              <>
                <section aria-label="O que aconteceu" className="flex flex-col gap-2">
                  <h3 className="text-celula text-secundario">O que aconteceu</h3>
                  <p className="text-tinta">{exp.oQueAconteceu}</p>
                  {item && (
                    <div className="rounded-cartao bg-campo px-4 py-3" data-testid="n07-item">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="min-w-0 truncate text-tinta">
                          <span className="mr-3 font-mono text-secundario">{String(item.nItem).padStart(3, '0')}</span>
                          <span className="mr-3 font-mono text-secundario">{item.codigo}</span>
                          {item.descricao}
                        </p>
                        {exp.campo && valorCampo !== undefined && exp.campo !== 'preco' && exp.campo !== 'ibscbs' && (
                          <span className="shrink-0 font-mono text-celula text-erro">
                            {ROTULO_CAMPO[exp.campo]} {formatarCampo(exp.campo, valorCampo)}
                          </span>
                        )}
                      </div>
                      {exp.campo && <p className="text-meta text-secundario">{AVISO_CAMPO[exp.campo]}</p>}
                    </div>
                  )}
                  {locais.length > 0 && (
                    <ul className="flex flex-col gap-1 rounded-cartao bg-campo px-4 py-3 text-celula text-tinta" data-testid="n07-locais">
                      {locais.map((l) => (
                        <li key={l}>{l}</li>
                      ))}
                    </ul>
                  )}
                </section>
                <section aria-label="O que corrigir" className="flex flex-col gap-2">
                  <h3 className="text-celula text-secundario">O que corrigir</h3>
                  <ol className="flex flex-col gap-2">
                    {(locais.length
                      ? ['Peça ao gerente para corrigir no HOST › Estoque o que a lista acima mostra', 'Volte aqui e emita de novo: os itens e os pagamentos continuam na venda']
                      : exp.oQueCorrigir
                    ).map((p, i) => (
                      <li key={p} className="flex gap-3 text-tinta">
                        <span className="font-mono text-secundario">{i + 1}</span>
                        <span>{p}</span>
                      </li>
                    ))}
                  </ol>
                </section>
                <p className="flex gap-2 border-t border-linha pt-4 text-meta text-secundario">
                  <Icone nome="doc" className="mt-0.5 shrink-0" />
                  <span>
                    {denegada
                      ? `O número ${numero(nota.numero)} da série ${nota.serie} foi usado pela SEFAZ nesta nota: não vai para a inutilização.`
                      : semResposta
                        ? `${reservado} Enquanto a SEFAZ não confirmar, ele segue com esta venda.`
                        : `${reservado} Se a venda não for emitida com ele, entra na lista para inutilizar no HOST › Fiscal.`}
                  </span>
                </p>
              </>
            )}

            {etapa === 'tratar_denegada' && (
              <section aria-label="Cancelar a venda da NFC-e denegada" className="flex flex-col gap-3">
                <p className="text-tinta">
                  A venda será cancelada: o estoque volta para a frente e o crédito do cliente é devolvido. O número {numero(nota.numero)} da série {nota.serie} continua
                  usado pela SEFAZ e NÃO vai para a inutilização. Esta saída é provisória e aguarda o contador.
                </p>
                <Campo rotulo="Motivo" value={motivo} erro={erroMotivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: denegada por irregularidade do emitente; suporte avisado" autoFocus />
                <p className="text-meta text-apagado">Pede a senha do administrador.</p>
              </section>
            )}

            {etapa === 'abandonar' && (
              <section aria-label="Abandonar a venda" className="flex flex-col gap-3">
                <p className="text-tinta">
                  A venda será cancelada: o estoque volta para a frente e o crédito do cliente é devolvido. {reservado} Ele vai para a inutilização.
                </p>
                <Campo rotulo="Motivo" value={motivo} erro={erroMotivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: cliente desistiu, produto sem NCM" autoFocus />
                <p className="text-meta text-apagado">Pede a senha do supervisor.</p>
              </section>
            )}
          </div>
        )}
      </Janela>
      <SenhaSupervisor
        aberta={!!senha}
        titulo={senhaPara === 'denegada' ? 'Senha do administrador' : 'Senha do supervisor'}
        motivo={senhaPara === 'denegada' ? 'Cancelar a venda da NFC-e denegada' : 'Abandonar NFC-e rejeitada'}
        detalhe={nota ? `NFC-e ${numero(nota.numero)} · série ${nota.serie} · ${motivo.trim()}` : undefined}
        autorizadores={senha?.map((a) => ({ usuario: a.id, nome: a.nome, perfil: a.perfil }))}
        aoConfirmar={(id, s) => void (senhaPara === 'denegada' ? autorizarETratar(id, s) : autorizarEAbandonar(id, s))}
        aoCancelar={() => setSenha(null)}
        erro={erroSenha}
        aguardando={conferindo}
      />
    </>
  )
}

/** Enter dentro da camada da janela (a Janela abre uma camada de teclado própria). */
function Atalhos({ etapa, aoEmitir, aoAbandonar, aoTratar, aoEntendi, ativo }: { etapa: Etapa; aoEmitir: () => void; aoAbandonar: () => void; aoTratar: () => void; aoEntendi: () => void; ativo: boolean }) {
  useTeclas(
    {
      Enter: () => {
        if (!ativo) return false
        if (etapa === 'rejeicao') aoEmitir()
        else if (etapa === 'abandonar') aoAbandonar()
        else if (etapa === 'tratar_denegada') aoTratar()
        else aoEntendi()
      },
    },
    { tambemEmCampo: true },
  )
  return null
}
