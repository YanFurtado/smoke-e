// N08 · Importar DAV no NFC-e (P1, P12). Lista os DAVs de hoje deste terminal que ainda não viraram nota,
// mostra o escolhido (cliente, CPF na nota, itens, pagamentos, total) e a série e o número que a NFC-e vai
// receber. "Emitir NFC-e": importa o DAV (importar_dav_nfce: mesma venda, itens e pagamentos, o DAV passa a
// "Importado", sem mexer de novo no estoque, crédito ou títulos) e emite pela função fiscal-emitir.
// Autorizada (ou em contingência): segue e imprime o DANFE sozinho (N03; "Imprimir DANFE" de novo, ou o PDF do serviço). Qualquer outra resposta (rejeitada, denegada, sem resposta, recusa de
// cadastro, sem certificado, transmissão desligada, 403…): a N07 assume por cima (emitir de novo, consultar a SEFAZ ou abandonar
// com a senha do supervisor), para a NFC-e criada nunca ficar sem caminho. Erro de rede no meio: relê o DAV e segue pela NFC-e dele.

import { useEffect, useMemo, useRef, useState } from 'react'
import { ErroRpc } from '@/lib/rpc'
import { useSessao } from '@/lib/sessao'
import { Aviso, Botao, Campo, Icone, Janela, Tabela, reais, useTamanho, useTeclas, type ColunaTabela } from '@/ui'
import { JanelaRejeicao } from '../N07'
import { imprimirDanfeNfce } from '../N03'
import * as dados from './dados'
import { desfechoDaEmissao, formatarDocumento, juntarPagamentos, numeroDav } from './regras'

export interface ResultadoImportacao {
  /** Venda da NFC-e (a cópia do DAV). */
  vendaId: string
  nfceId: string
  serie: number
  numero: number
  situacao: 'autorizada' | 'contingencia'
  chave?: string | null
  danfePath?: string | null
}

export interface JanelaImportarDavProps {
  aberta: boolean
  /** DAV já escolhido (menu ⋯ dos DAVs emitidos, D16): a janela mostra só ele. Sem isto, lista os DAVs de hoje sem nota. */
  vendaId?: string | null
  aoFechar: () => void
  /** A NFC-e saiu (autorizada ou em contingência): o caixa segue. */
  aoImportada?: (r: ResultadoImportacao) => void
  /** Algo mudou no banco (DAV importado, mesmo que a SEFAZ não tenha autorizado ainda): a lista de quem abriu relê. */
  aoConcluir?: () => void
}

const hora = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso))
const valor = (n: number) => reais(n, { simbolo: false })
const numeroNota = (n: number) => n.toLocaleString('pt-BR')
const mensagem = (e: unknown) => (e instanceof ErroRpc || e instanceof Error ? e.message : 'Erro no servidor. Tente de novo')

type Fase = 'escolher' | 'enviando' | 'pronta' | 'falhou' | 'rejeicao'

export function JanelaImportarDav(props: JanelaImportarDavProps) {
  if (!props.aberta) return null
  return <JanelaAberta {...props} />
}

function JanelaAberta({ vendaId: fixo, aoFechar, aoImportada, aoConcluir }: JanelaImportarDavProps) {
  const { sessao } = useSessao()
  const celular = useTamanho() === 'celular'
  const lojaId = sessao?.loja.id ?? ''
  const terminal = sessao?.terminal ?? null

  const [texto, setTexto] = useState('')
  const [busca, setBusca] = useState('')
  const [lista, setLista] = useState<dados.DavSemNota[] | null>(null)
  const [erroLista, setErroLista] = useState<string | null>(null)
  const [escolhido, setEscolhido] = useState<string | null>(fixo ?? null)
  const [detalhe, setDetalhe] = useState<dados.VendaDetalhe | null>(null)
  const [erroDetalhe, setErroDetalhe] = useState<string | null>(null)
  const [proxima, setProxima] = useState<{ serie: number; numero: number } | null>(null)
  const [fase, setFase] = useState<Fase>('escolher')
  const [aviso, setAviso] = useState<string | null>(null)
  const [pronta, setPronta] = useState<ResultadoImportacao | null>(null)
  const [rejeicao, setRejeicao] = useState<{ nfceId: string; erros?: string[]; mensagem?: string } | null>(null)
  // DANFE de 80 mm (N03): sai sozinho quando a nota está emitida; "Imprimir DANFE" repete
  const [impressao, setImpressao] = useState<'andando' | 'impresso' | 'falhou' | null>(null)
  const [avisoImpressao, setAvisoImpressao] = useState<string | null>(null)
  const imprimindo = useRef(false)
  const anunciada = useRef<string | null>(null)
  // Depois de importar, o DAV já é NFC-e: "Tentar de novo" só emite, não importa de novo.
  const importada = useRef<{ vendaId: string; nfceId?: string; serie?: number; numero?: number } | null>(null)
  const concluida = useRef(false)
  const emitidaNaN07 = useRef(false)
  const campoBusca = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const id = setTimeout(() => setBusca(texto), 250)
    return () => clearTimeout(id)
  }, [texto])

  // Lista dos DAVs de hoje sem nota (a data de hoje é a do servidor, dentro de vendas_emitidas).
  useEffect(() => {
    if (fixo || !lojaId || !terminal) return
    let vivo = true
    dados
      .listarDavsSemNota(lojaId, terminal.id, busca)
      .then((l) => {
        if (!vivo) return
        setLista(l)
        setErroLista(null)
        setEscolhido((atual) => (atual && l.some((d) => d.id === atual) ? atual : (l[0]?.id ?? null)))
      })
      .catch((e) => vivo && setErroLista(mensagem(e)))
    return () => {
      vivo = false
    }
  }, [fixo, lojaId, terminal, busca])

  useEffect(() => {
    setDetalhe(null)
    setErroDetalhe(null)
    if (!escolhido) return
    let vivo = true
    dados
      .lerDav(escolhido)
      .then((v) => vivo && setDetalhe(v))
      .catch((e) => vivo && setErroDetalhe(mensagem(e)))
    return () => {
      vivo = false
    }
  }, [escolhido])

  useEffect(() => {
    if (!terminal) return
    dados
      .proximaDoTerminal(terminal.id)
      .then(setProxima)
      .catch(() => setProxima(null))
  }, [terminal])

  const ativos = detalhe?.itens.filter((i) => !i.cancelado) ?? []
  const jaImportado = !!detalhe && detalhe.situacao === 'importada'
  // A permissão venda.importar_nfce quem confere é o banco (importar_dav_nfce): sem ela a mensagem dele aparece aqui.
  const podeEmitir = !!detalhe && !!terminal && !!sessao && fase !== 'enviando' && (importada.current != null || (detalhe.tipo === 'dav' && detalhe.situacao === 'finalizada'))

  const concluir = () => aoConcluir?.()

  const concluirComEmitida = (res: ResultadoImportacao) => {
    concluida.current = true
    setPronta(res)
    setFase('pronta')
    aoImportada?.(res)
    concluir()
  }

  const emitir = async (vendaDaNfce: string, nfce?: { id: string; serie: number; numero: number }) => {
    const n = nfce ?? (await dados.nfceDaVenda(vendaDaNfce))
    importada.current = { vendaId: vendaDaNfce, nfceId: n.id, serie: n.serie, numero: n.numero }
    const r = await dados.emitir(n.id)
    const d = desfechoDaEmissao(r)
    if (d.tipo === 'emitida') {
      concluirComEmitida({ vendaId: vendaDaNfce, nfceId: n.id, serie: n.serie, numero: n.numero, situacao: d.situacao, chave: r.chave ?? null, danfePath: r.danfe_path ?? null })
    } else {
      // Rejeitada, denegada, sem resposta, recusa de cadastro, sem certificado, transmissão desligada, 403…: a N07 assume.
      setRejeicao({ nfceId: n.id, erros: d.erros, mensagem: d.mensagem })
      setFase('rejeicao')
      concluir() // o DAV já está "Importado": a lista de trás precisa reler
    }
  }

  /**
   * Qualquer erro depois de pedir a importação: o banco pode ter importado mesmo assim (a resposta se perdeu). Relê o DAV: se ele
   * virou "Importado", segue pela NFC-e dele (nfce_importada_id): autorizada vira "NFC-e emitida"; qualquer outra situação abre a N07,
   * que decide entre consultar, emitir de novo e abandonar. Assim a NFC-e criada nunca fica sem caminho.
   */
  const seguirPeloDetalhe = async (davId: string): Promise<boolean> => {
    try {
      const v = await dados.lerDav(davId)
      if (v.situacao !== 'importada' || !v.nfce_importada_id) return false
      const n = await dados.nfceDaVenda(v.nfce_importada_id)
      importada.current = { vendaId: v.nfce_importada_id, nfceId: n.id, serie: n.serie, numero: n.numero }
      if (n.situacao === 'autorizada' || n.situacao === 'contingencia') {
        concluirComEmitida({ vendaId: v.nfce_importada_id, nfceId: n.id, serie: n.serie, numero: n.numero, situacao: n.situacao })
      } else {
        setRejeicao({ nfceId: n.id })
        setFase('rejeicao')
        concluir()
      }
      return true
    } catch {
      return false
    }
  }

  const confirmar = async () => {
    if (!podeEmitir || !detalhe || !terminal) return
    setFase('enviando')
    setAviso(null)
    try {
      if (importada.current) {
        await emitir(importada.current.vendaId, importada.current.nfceId ? { id: importada.current.nfceId, serie: importada.current.serie ?? 0, numero: importada.current.numero ?? 0 } : undefined)
      } else {
        const nova = await dados.importar(detalhe.id, terminal.id)
        importada.current = { vendaId: nova }
        concluir()
        await emitir(nova)
      }
    } catch (e) {
      if (await seguirPeloDetalhe(detalhe.id)) return
      setAviso(mensagem(e))
      setFase(importada.current ? 'falhou' : 'escolher')
    }
  }

  const imprimirDanfe = async (nfceId: string) => {
    if (imprimindo.current) return
    imprimindo.current = true
    setImpressao('andando')
    setAvisoImpressao(null)
    try {
      const r = await imprimirDanfeNfce(nfceId)
      setImpressao('impresso')
      if (r && 'aviso' in r && r.aviso) setAvisoImpressao(r.aviso)
    } catch (e) {
      setImpressao('falhou')
      setAvisoImpressao(mensagem(e))
    } finally {
      imprimindo.current = false
    }
  }

  // Nota emitida (autorizada ou em contingência): imprime o DANFE uma vez por nota, sem o operador pedir
  useEffect(() => {
    if (fase !== 'pronta' || !pronta || anunciada.current === pronta.nfceId) return
    anunciada.current = pronta.nfceId
    void imprimirDanfe(pronta.nfceId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fase, pronta])

  const abrirDanfe = async () => {
    if (!pronta) return
    // A janela abre já no clique (o navegador bloqueia janela aberta depois de uma espera).
    const janela = window.open('', '_blank')
    try {
      const url = await dados.urlDanfe(pronta.nfceId)
      if (janela) janela.location.href = url
      else window.location.assign(url)
    } catch (e) {
      janela?.close()
      setAviso(mensagem(e))
    }
  }

  const colunas: ColunaTabela<dados.DavSemNota>[] = useMemo(
    () => [
      { id: 'numero', titulo: 'DAV', largura: '64px', mono: true, principal: true, celula: (d) => numeroDav(d.numero) },
      { id: 'hora', titulo: 'Hora', largura: '48px', mono: true, celula: (d) => hora(d.finalizadaEm) },
      { id: 'cliente', titulo: 'Cliente', largura: 'minmax(0,1fr)', celula: (d) => d.cliente ?? 'Consumidor' },
      { id: 'total', titulo: 'Total', largura: '72px', alinhar: 'direita', mono: true, celula: (d) => valor(d.total) },
    ],
    [],
  )

  if (fase === 'rejeicao' && rejeicao) {
    return (
      <JanelaRejeicao
        aberta
        nfceId={rejeicao.nfceId}
        recusaLocal={rejeicao.erros}
        motivoInicial={rejeicao.mensagem}
        aoFechar={() => {
          // A N07 fecha logo depois de avisar que autorizou: aqui isso vira o "NFC-e emitida", não o fim da janela.
          if (emitidaNaN07.current) return
          if (!concluida.current) concluir()
          aoFechar()
        }}
        aoAutorizada={(r) => {
          const n = importada.current
          concluida.current = true
          emitidaNaN07.current = true
          const res: ResultadoImportacao = {
            vendaId: n?.vendaId ?? '',
            nfceId: rejeicao.nfceId,
            serie: n?.serie ?? 0,
            numero: n?.numero ?? 0,
            situacao: r.situacao === 'contingencia' ? 'contingencia' : 'autorizada',
            chave: r.chave ?? null,
            danfePath: r.danfe_path ?? null,
          }
          setPronta(res)
          setFase('pronta')
          aoImportada?.(res)
          concluir()
        }}
        aoDenegadaTratada={() => {
          // Denegada tratada pelo administrador (provisório): a cópia NFC-e foi cancelada e o DAV volta a finalizado; o número fica usado pela SEFAZ.
          concluida.current = true
          concluir()
        }}
        aoAbandonada={() => {
          // O DAV volta a "Finalizado" sem nota; a cópia é cancelada e o número vai para a inutilização.
          concluida.current = true
          concluir()
        }}
      />
    )
  }

  const quem = sessao?.usuario.nome ?? ''
  const proximaTexto = proxima ? `série ${proxima.serie} · nº ${numeroNota(proxima.numero)}` : '…'
  const cliente = detalhe?.cliente?.nome ?? null
  const documento = formatarDocumento(detalhe?.cpf_na_nota ?? detalhe?.cliente?.documento)
  const linha = (rotulo: string, v: string) => (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-secundario">{rotulo}</dt>
      <dd className="text-right font-mono text-tinta">{v}</dd>
    </div>
  )

  if (fase === 'pronta' && pronta) {
    return (
      <Janela
        aberta
        titulo="NFC-e emitida"
        aoFechar={aoFechar}
        largura={560}
        rodape={
          <>
            {pronta.danfePath || pronta.situacao === 'autorizada' ? (
              <Botao onClick={() => void abrirDanfe()}>Abrir DANFE em PDF</Botao>
            ) : null}
            <Botao icone="impressora" disabled={impressao === 'andando'} onClick={() => void imprimirDanfe(pronta.nfceId)}>
              {impressao === 'falhou' ? 'Imprimir de novo' : 'Imprimir DANFE'}
            </Botao>
            <Botao variante="principal" tecla="Enter" onClick={aoFechar}>
              Fechar
            </Botao>
          </>
        }
      >
        <Atalho aoEnter={aoFechar} />
      <div className="flex flex-col gap-3 text-corpo" data-testid="n08-pronta">
          <Aviso tom="positivo" titulo={`NFC-e série ${pronta.serie} · nº ${numeroNota(pronta.numero)} ${pronta.situacao === 'contingencia' ? 'emitida em contingência' : 'autorizada'}`} />
          <p className="text-tinta">O DAV passou a "Importado". O cancelamento agora é feito na NFC-e, em Notas emitidas.</p>
          {pronta.situacao === 'contingencia' && <p className="text-secundario">A SEFAZ não respondeu: a nota segue com a numeração e fica em Notas emitidas, em contingência, até ser transmitida.</p>}
          {impressao === 'andando' && (
            <p role="status" className="text-secundario">
              Imprimindo o DANFE…
            </p>
          )}
          {impressao === 'impresso' && !avisoImpressao && <p className="text-secundario">DANFE enviado à impressora.</p>}
          {impressao === 'falhou' && avisoImpressao && <Aviso tom="erro" titulo="O DANFE não foi impresso">{avisoImpressao}</Aviso>}
          {impressao === 'impresso' && avisoImpressao && <Aviso tom="aviso" titulo={avisoImpressao} />}
          {aviso && <Aviso tom="erro" titulo={aviso} />}
        </div>
      </Janela>
    )
  }

  const emitindo = fase === 'enviando'
  const semTerminal = !terminal

  return (
    <Janela
      aberta
      titulo="Importar DAV no NFC-e"
      aoFechar={aoFechar}
      largura={880}
      focoInicial={fixo ? undefined : campoBusca}
      rodape={
        <>
          <Botao tecla="Esc" onClick={aoFechar} disabled={emitindo}>
            Cancelar
          </Botao>
          <Botao variante="principal" tecla="Enter" onClick={() => void confirmar()} disabled={!podeEmitir || emitindo}>
            {emitindo ? 'Emitindo' : fase === 'falhou' ? 'Emitir de novo' : 'Emitir NFC-e'}
          </Botao>
        </>
      }
    >
      <Atalho aoEnter={() => void confirmar()} />
      <div className="flex flex-col gap-4 text-corpo" data-testid="n08">
        {semTerminal && <Aviso tom="erro" titulo="Este navegador não tem terminal definido: não dá para importar o DAV" />}
        {aviso && <Aviso tom="erro" titulo={aviso} />}
        {jaImportado && <Aviso tom="info" titulo="Este DAV já virou NFC-e">{detalhe?.nfce ? `Série ${detalhe.nfce.serie} · nº ${numeroNota(detalhe.nfce.numero)}` : undefined}</Aviso>}

        {!fixo && (
          <>
            <Campo
              ref={campoBusca}
              type="search"
              icone="busca"
              aria-label="Número do DAV ou cliente"
              placeholder="Número do DAV ou cliente"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              disabled={emitindo}
            />
            <p className="text-celula text-secundario">DAVs de hoje sem nota{quem ? ` · Caixa de ${quem}` : ''}</p>
            {erroLista && <Aviso tom="erro" titulo={erroLista} />}
          </>
        )}

        <div className={celular || fixo ? 'flex flex-col gap-4' : 'grid grid-cols-[minmax(0,1fr)_minmax(0,300px)] items-start gap-4'}>
          {!fixo &&
            (lista === null && !erroLista ? (
              <p className="rounded-cartao border border-linha bg-cartao px-4 py-10 text-center text-corpo text-apagado">Lendo os DAVs</p>
            ) : (
              // Enter com o foco na lista (a tabela já consumiu a tecla): confirma. Duplo clique não emite.
              <div className="min-w-0" onKeyDown={(e) => e.key === 'Enter' && e.target instanceof HTMLElement && /^(grid|listbox)$/.test(e.target.getAttribute('role') ?? '') && void confirmar()}>
              <Tabela
                rotulo="DAVs de hoje sem nota"
                colunas={colunas}
                linhas={lista ?? []}
                chave={(d) => d.id}
                selecionada={escolhido}
                aoSelecionar={(k) => !emitindo && setEscolhido(k)}
                capturarSetas
                cartao={(d) => ({
                  titulo: d.cliente ?? 'Consumidor',
                  sub: [`DAV ${numeroDav(d.numero)}`, hora(d.finalizadaEm), d.pagamento].filter(Boolean).join(' · '),
                  direita: valor(d.total),
                })}
                vazio={busca ? `Nenhum DAV sem nota com "${busca}"` : 'Nenhum DAV de hoje sem nota neste caixa'}
              />
              </div>
            ))}

          {erroDetalhe && <Aviso tom="erro" titulo={erroDetalhe} />}
          {detalhe && (
            <section
              aria-label="DAV escolhido"
              data-testid="n08-detalhe"
              className={celular && !fixo ? undefined : 'rounded-cartao border border-linha bg-cartao px-5 py-4'}
            >
              {(!celular || fixo) && <h2 className="mb-3 font-mono text-janela font-medium text-tinta">DAV {numeroDav(detalhe.numero ?? 0)}</h2>}
              <dl className="flex flex-col gap-2 text-celula">
                {(!celular || fixo) && linha('Cliente', cliente ?? 'Consumidor')}
                {linha('CPF na nota', documento ?? 'Não informado')}
                {linha('Itens', String(ativos.length))}
                {(!celular || fixo) && linha('Pagamentos', juntarPagamentos(detalhe.pagamentos) || '—')}
                {(!celular || fixo) && linha('Total', valor(detalhe.total))}
                {linha('Vira', celular && !fixo ? `NFC-e ${proximaTexto}` : proximaTexto)}
              </dl>
            </section>
          )}
          {!detalhe && !erroDetalhe && escolhido && <p className="text-celula text-apagado">Lendo o DAV</p>}
        </div>

        <p className="flex gap-2 text-meta text-secundario">
          <Icone nome="doc" className="mt-0.5 shrink-0" />
          <span>A NFC-e leva o mesmo cliente, os itens e os pagamentos do DAV, sem mexer de novo no estoque nem no crédito.</span>
        </p>
      </div>
    </Janela>
  )
}

/** Enter dentro da camada da janela (a Janela abre uma camada de teclado própria): confirma de onde estiver, busca e lista
 * incluídas. Sobre um botão, o Enter é do botão. */
function Atalho({ aoEnter }: { aoEnter: () => void }) {
  useTeclas({ Enter: () => aoEnter() }, { tambemEmCampo: true })
  return null
}
