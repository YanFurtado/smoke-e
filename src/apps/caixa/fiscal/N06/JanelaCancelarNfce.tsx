// N06 · Cancelar NFC-e (FS-08). Abre pelo menu ⋯ das Notas emitidas (N04). Motivo com 15+ caracteres,
// prazo restante pela hora do servidor (30 min, provisório), senha do supervisor quando o operador não tem
// fiscal.cancelar_nfce, evento 110111 pela função fiscal-cancelar. O banco confere tudo de novo
// (fiscal_preparar_evento): prazo, justificativa, situação e o token.

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useSessao } from '@/lib/sessao'
import { Aviso, Botao, Campo, CampoSelecao, Icone, Janela, reais, useTamanho, useTeclas } from '@/ui'
import { CampoTexto } from './CampoTexto'
import * as dados from './dados'
import { AVISO_ANTES_DE_CANCELAR, JUSTIFICATIVA_MIN, PRAZO_PROVISORIO_MIN, erroJustificativa, formatarPrazo, normalizarJustificativa } from './regras'

export interface NotaParaCancelar {
  id: string
  serie: number
  numero: number
  total: number
  cliente: string | null
  dhEmi: string | null
  protocolo: string | null
}

export interface JanelaCancelarNfceProps {
  aberta: boolean
  nota: NotaParaCancelar | null
  aoFechar: () => void
  /** Evento registrado na SEFAZ: a N04 recarrega a lista. */
  aoCancelada?: (r: dados.RespostaCancelamento) => void
}

const numero = (n: number) => n.toLocaleString('pt-BR')
const dataHora = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
        .format(new Date(iso))
        .replace(',', '')
    : '—'

export function JanelaCancelarNfce(props: JanelaCancelarNfceProps) {
  if (!props.aberta || !props.nota) return null
  return <JanelaAberta {...props} nota={props.nota} />
}

function JanelaAberta({ nota, aoFechar, aoCancelada }: JanelaCancelarNfceProps & { nota: NotaParaCancelar }) {
  const { sessao, temPermissao } = useSessao()
  const celular = useTamanho() === 'celular'
  const precisaSenha = !temPermissao(dados.ACAO)
  const [motivo, setMotivo] = useState('')
  const [erroMotivo, setErroMotivo] = useState<string>()
  const [autorizadores, setAutorizadores] = useState<{ id: string; nome: string; perfil: string }[]>([])
  const [quem, setQuem] = useState('')
  const [senha, setSenha] = useState('')
  const [erroSenha, setErroSenha] = useState<string>()
  const [restante, setRestante] = useState<number | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  // Sem resposta da SEFAZ (504): o evento pode ter sido registrado. Consultar antes de tentar de novo.
  const [semResposta, setSemResposta] = useState(false)
  const [consultando, setConsultando] = useState(false)
  const campoMotivo = useRef<HTMLTextAreaElement>(null)
  const campoSenha = useRef<HTMLInputElement>(null)

  // Prazo: o da própria nota, pela regra da loja (fiscal_preparar_evento, 'consulta'): cancelavel_ate e a hora do servidor. A contagem
  // anda com o relógio local a partir dela (só para mostrar; o banco confere de novo ao cancelar). Sem a resposta do banco, cai para a
  // emissão + o provisório de 30 min com a hora do servidor.
  useEffect(() => {
    let vivo = true
    let fim: number | null = null
    let deslocamento = 0
    const atualizar = () => {
      if (fim !== null) setRestante(fim - (Date.now() + deslocamento))
    }
    const t = setInterval(atualizar, 15_000)
    void (async () => {
      try {
        const p = await dados.prazoDaNota(nota.id)
        if (p) {
          fim = new Date(p.cancelavelAte).getTime()
          deslocamento = new Date(p.agora).getTime() - Date.now()
        }
      } catch {
        // cai para o provisório
      }
      if (fim === null && nota.dhEmi) {
        try {
          deslocamento = new Date(await dados.agoraServidor()).getTime() - Date.now()
          fim = new Date(nota.dhEmi).getTime() + PRAZO_PROVISORIO_MIN * 60_000
        } catch {
          // sem hora do servidor: o banco decide ao cancelar
        }
      }
      if (vivo) atualizar()
    })()
    return () => {
      vivo = false
      clearInterval(t)
    }
  }, [nota.id, nota.dhEmi])

  useEffect(() => {
    if (!precisaSenha) return
    dados
      .listarAutorizadores(sessao?.loja.id ?? '')
      .then((l) => {
        setAutorizadores(l)
        setQuem((q) => q || l[0]?.id || '')
      })
      .catch(() => setAutorizadores([]))
  }, [precisaSenha, sessao?.loja.id])

  const vencido = restante !== null && restante <= 0
  const tamanho = normalizarJustificativa(motivo).length

  const confirmar = async () => {
    if (enviando || vencido) return
    const e = erroJustificativa(motivo)
    setErroMotivo(e)
    if (e) return campoMotivo.current?.focus()
    if (precisaSenha && (!quem || !senha)) return setErroSenha('Escolha quem autoriza e digite a senha')
    setEnviando(true)
    setErro(null)
    setErroSenha(undefined)
    try {
      let token: string | null = null
      if (precisaSenha) {
        try {
          token = await dados.pedirToken(quem, senha, `Cancelar NFC-e ${nota.numero} · ${normalizarJustificativa(motivo)}`)
        } catch (x) {
          setSenha('')
          setErroSenha(x instanceof Error ? x.message : 'Senha incorreta')
          return
        }
      }
      const r = await dados.cancelar(nota.id, normalizarJustificativa(motivo), token)
      if (r.status === 200 && r.cancelada) {
        aoCancelada?.(r)
        aoFechar()
        return
      }
      if (r.status === 0 || r.status === 504 || r.codigo === 'sem_resposta') {
        setSemResposta(true)
        setErro('A SEFAZ não respondeu. O cancelamento pode ter sido registrado: consulte a SEFAZ antes de tentar de novo')
        return
      }
      setSemResposta(false)
      if (r.status === 200) setErro(`A SEFAZ não registrou o cancelamento: ${r.cstat ?? ''} ${r.motivo ?? ''}`.trim())
      else setErro([r.erro, ...(r.erros ?? [])].filter(Boolean).join(': ') || 'Não foi possível cancelar')
    } finally {
      setEnviando(false)
    }
  }

  // Depois de um cancelamento sem resposta: a SEFAZ diz se o evento foi registrado.
  const consultar = async () => {
    if (consultando) return
    setConsultando(true)
    setErro(null)
    try {
      const c = await dados.consultarNaSefaz(nota.id)
      if (c.status === 200 && c.situacao === 'cancelada') {
        aoCancelada?.({ status: 200, cancelada: true, tipo_evento: '110111', cstat: c.cstat ?? undefined, motivo: c.motivo ?? undefined })
        aoFechar()
        return
      }
      if (c.status === 200 && c.situacao === 'autorizada') {
        setSemResposta(false)
        setErro('A SEFAZ ainda mostra a NFC-e autorizada: o cancelamento não foi registrado. Pode tentar de novo')
      } else if (c.status === 200 && c.situacao !== 'sem_resposta') {
        setErro(`SEFAZ: ${[c.cstat, c.motivo].filter(Boolean).join(' ')}`.trim())
      } else {
        setErro('A SEFAZ não respondeu à consulta. Tente de novo em instantes')
      }
    } finally {
      setConsultando(false)
    }
  }

  // Enter confirma (o motivo é uma linha só, o Enter não quebra linha). No motivo, com a senha ainda vazia, só passa para a senha.
  const confirmarNoEnter = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    if (e.target === campoMotivo.current && precisaSenha && !senha && !erroJustificativa(motivo)) return campoSenha.current?.focus()
    void confirmar()
  }

  const botaoConsultar = (
    <Botao tamanho="compacto" onClick={() => void consultar()} disabled={consultando}>
      {consultando ? 'Consultando' : 'Consultar na SEFAZ'}
    </Botao>
  )
  const nomeAutorizador = autorizadores.find((a) => a.id === quem)?.nome
  const quemPediu = sessao?.usuario.nome ?? 'o operador'

  return (
    <Janela
      aberta
      titulo={`Cancelar NFC-e ${numero(nota.numero)}`}
      aoFechar={aoFechar}
      largura={600}
      focoInicial={campoMotivo}
      rodape={
        <>
          <Botao tecla="Esc" onClick={aoFechar}>
            Voltar
          </Botao>
          <Botao variante="perigo" tecla="Enter" onClick={() => void confirmar()} disabled={enviando || vencido}>
            {enviando ? 'Cancelando' : 'Cancelar NFC-e'}
          </Botao>
        </>
      }
    >
      <Atalho aoConfirmar={() => void confirmar()} />
      <div className="flex flex-col gap-5 text-corpo" data-testid="n06">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-destaque text-tinta">Série {nota.serie} · {nota.cliente ?? 'Consumidor não identificado'}</p>
            {celular ? (
              <>
                <p className="text-meta text-secundario">Autorizada em {dataHora(nota.dhEmi)}</p>
                <p className="text-meta text-secundario">
                  {nota.protocolo ? `Protocolo ${nota.protocolo} · ` : ''}
                  {reais(nota.total)}
                </p>
              </>
            ) : (
              <p className="text-meta text-secundario">
                Autorizada em {dataHora(nota.dhEmi)}
                {nota.protocolo ? ` · protocolo ${nota.protocolo}` : ''}
              </p>
            )}
          </div>
          {!celular && <p className="shrink-0 text-quadro text-tinta">{reais(nota.total)}</p>}
        </div>

        <div className="flex items-center justify-between gap-3 rounded-cartao bg-campo px-4 py-3" data-testid="n06-prazo">
          <span className="flex items-center gap-2 text-celula text-secundario tablet:text-corpo">
            <Icone nome="relogio" /> Prazo restante para cancelar
          </span>
          <span className={vencido ? 'whitespace-nowrap font-mono text-celula text-erro tablet:text-corpo' : 'whitespace-nowrap font-mono text-celula text-tinta tablet:text-corpo'}>
            {restante === null ? (nota.dhEmi ? '…' : '—') : formatarPrazo(restante)}
          </span>
        </div>
        {vencido && (
          <Aviso tom="erro" titulo="Prazo de cancelamento encerrado">
            Fora do prazo da SEFAZ a NFC-e não pode mais ser cancelada pelo caixa. Fale com o gerente.
          </Aviso>
        )}

        <div className="flex flex-col gap-1">
          <CampoTexto
            ref={campoMotivo}
            rotulo="Motivo do cancelamento"
            value={motivo}
            maxLength={255}
            erro={erroMotivo}
            onChange={(e) => setMotivo(e.target.value)}
            onKeyDown={confirmarNoEnter}
            disabled={vencido}
          />
          <p className={tamanho >= JUSTIFICATIVA_MIN ? 'self-end font-mono text-meta text-positivo' : 'self-end font-mono text-meta text-apagado'} data-testid="n06-contagem">
            {tamanho} caracteres · mínimo {JUSTIFICATIVA_MIN}
          </p>
        </div>

        {precisaSenha && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-celula text-secundario">Autorização do supervisor</legend>
            <div className="grid gap-3 tablet:grid-cols-[minmax(0,1fr)_12rem]">
              <CampoSelecao rotulo="Quem autoriza" value={quem} onChange={(e) => setQuem(e.target.value)} disabled={vencido}>
                {autorizadores.length === 0 && <option value="">Ninguém disponível</option>}
                {autorizadores.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nome} · {a.perfil}
                  </option>
                ))}
              </CampoSelecao>
              <Campo ref={campoSenha} rotulo="Senha" type="password" autoComplete="off" value={senha} erro={erroSenha} onChange={(e) => setSenha(e.target.value)} onKeyDown={confirmarNoEnter} disabled={vencido} />
            </div>
          </fieldset>
        )}

        {erro && (
          <div className="flex flex-col gap-2">
            <Aviso tom="erro" titulo={erro} acao={semResposta && !celular ? botaoConsultar : undefined} />
            {semResposta && celular && botaoConsultar}
          </div>
        )}

        <div className="flex gap-3 rounded-cartao border border-linha px-4 py-3">
          <Icone nome="doc" className="mt-0.5 shrink-0 text-secundario" />
          <div>
            <p className="text-tinta">Evento de cancelamento (110111) enviado à SEFAZ-{sessao?.loja.uf ?? ''}</p>
            <p className="text-meta text-secundario">
              Fica registrado na nota com protocolo, data, hora, {quemPediu}
              {precisaSenha && nomeAutorizador ? ` e ${nomeAutorizador}` : ''}.
            </p>
            <p className="mt-1 text-meta text-secundario" data-testid="n06-estorno">
              {AVISO_ANTES_DE_CANCELAR}
            </p>
          </div>
        </div>
      </div>
    </Janela>
  )
}

function Atalho({ aoConfirmar }: { aoConfirmar: () => void }) {
  useTeclas({ Enter: () => aoConfirmar() })
  return null
}
