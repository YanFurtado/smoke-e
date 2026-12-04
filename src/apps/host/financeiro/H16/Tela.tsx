// H16 · Recibo da baixa (/host/financeiro/receber/<cliente_id>/recibo/<recibo_id>) · FI-03. Esc volta para a aba
// Pagamentos e recibos da ficha (H14). A prévia é a bobina de 80 mm do mesmo documento que sai na impressora térmica;
// os valores são o retrato do dia da baixa. Desfazer baixa: só no mesmo dia (hora do servidor), com motivo e senha do
// administrador; o recibo antigo fica "Baixa desfeita" e o recibo novo diz "SUBSTITUI O RECIBO Nº X".
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { imprimir, paraLinhasBobina, type Documento } from '@/lib/dispositivos'
import { ErroRpc } from '@/lib/rpc'
import { autorizacaoCancelada, temPermissao, useAutorizacao, useSessao } from '@/lib/sessao'
import { Aviso, Bobina, Botao, Icone, Situacao, Tecla, cx, reais, useTamanho, useTeclas } from '@/ui'
import { caminhoBaixa } from '../H15/regras'
import { dataHora, numeroRecibo } from '../H14/regras'
import { carregarRecibo, desfazer, type DadosRecibo } from './dados'
import { JanelaDesfazer } from './JanelaDesfazer'
import { montarRecibo } from './recibo'
import { caminhoRecibo, caminhoRecibos, linkWhatsapp, mensagemRecibo } from './regras'

const textoErro = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Erro no servidor. Tente de novo')
const sem = (n: number) => reais(n, { simbolo: false })

/** As linhas da prévia, sem o papel que avança antes do corte (só faz sentido na impressão). */
function linhasDaPrevia(doc: Documento) {
  const linhas = paraLinhasBobina(doc)
  while (linhas.length > 0 && typeof linhas[linhas.length - 1] === 'object' && (linhas[linhas.length - 1] as { tipo: string }).tipo === 'espaco') linhas.pop()
  return linhas
}

/** "14:28" no mesmo dia do recibo; senão a data e a hora. */
function quando(iso: string | null, referencia: string): string {
  if (!iso) return '—'
  const completo = dataHora(iso)
  return completo.slice(0, 10) === dataHora(referencia).slice(0, 10) ? completo.slice(11) : completo
}

export default function TelaRecibo() {
  const { clienteId = '', reciboId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const { sessao } = useSessao()
  const lojaId = sessao?.loja.id ?? null
  const tamanho = useTamanho()
  const celular = tamanho === 'celular'
  const computador = tamanho === 'computador'
  const navegar = useNavigate()
  const local = useLocation()

  const [dados, setDados] = useState<DadosRecibo | null>(null)
  // A loja é a do recibo (loja_id de recibos_cliente), que pode não ser a da sessão: o autorizador da baixa desfeita, a sigla do
  // cupom e o nome da loja no WhatsApp são os dela.
  const lojaDoRecibo = dados?.lojaId ?? lojaId
  const lojaDoReciboNaSessao = lojaDoRecibo ? (sessao?.lojas.find((l) => l.id === lojaDoRecibo) ?? (sessao?.loja.id === lojaDoRecibo ? sessao.loja : null)) : null
  const aut = useAutorizacao({ lojaId: lojaDoRecibo })
  const [erro, setErro] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)
  const [janela, setJanela] = useState(false)
  const [falhaImpressao, setFalhaImpressao] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ tom: 'positivo' | 'aviso'; titulo: string; texto?: string } | null>(null)
  const abriuDesfazer = useRef(false)

  const carregar = useCallback(async () => {
    if (!lojaId || !clienteId || !reciboId) return
    const d = await carregarRecibo(clienteId, reciboId, lojaId)
    setDados(d)
    return d
  }, [lojaId, clienteId, reciboId])

  useEffect(() => {
    let vivo = true
    setErro(null)
    setDados(null)
    setAviso(null)
    carregar().catch((e) => vivo && setErro(textoErro(e)))
    return () => {
      vivo = false
    }
  }, [carregar, tentativa])

  const r = dados?.recibo ?? null
  const linha = dados?.linha ?? null
  const podeDesfazer = !!r && !r.desfeito && !!linha?.pode_desfazer
  const siglaDoRecibo = lojaDoReciboNaSessao?.sigla
  const desfeitoEmDoRecibo = linha?.desfeito_em ?? null
  const documento = useMemo(() => (r ? montarRecibo(r, { sigla: siglaDoRecibo, desfeitoEm: desfeitoEmDoRecibo }) : null), [r, siglaDoRecibo, desfeitoEmDoRecibo])

  // "Desfazer" da aba Pagamentos e recibos chega com ?desfazer=1: abre a janela assim que o recibo carregou.
  useEffect(() => {
    if (!dados || abriuDesfazer.current || params.get('desfazer') !== '1') return
    abriuDesfazer.current = true
    if (podeDesfazer) setJanela(true)
    setParams(
      (p) => {
        const n = new URLSearchParams(p)
        n.delete('desfazer')
        return n
      },
      { replace: true },
    )
  }, [dados, params, podeDesfazer, setParams])

  const voltar = useCallback(() => {
    if (local.key !== 'default') navegar(-1)
    else navegar(caminhoRecibos(clienteId))
  }, [local.key, navegar, clienteId])
  useTeclas({ Esc: voltar })

  async function imprimirRecibo() {
    if (!documento) return
    setFalhaImpressao(null)
    try {
      const resultado = await imprimir(documento)
      if (resultado.aviso) setFalhaImpressao(resultado.aviso)
    } catch (e) {
      setFalhaImpressao(textoErro(e))
    }
  }

  function enviarWhatsapp() {
    if (!r) return
    const texto = mensagemRecibo(r, lojaDoReciboNaSessao?.nome ?? r.loja?.nome_fantasia ?? 'Smoke House', (n) => reais(n), dataHora)
    window.open(linkWhatsapp(r.cliente?.telefone, texto), '_blank', 'noopener,noreferrer')
  }

  async function confirmarDesfazer(motivo: string) {
    if (!linha) return
    try {
      await aut.executar('financeiro.desfazer_baixa', `Desfazer a baixa do recibo ${numeroRecibo(r?.numero)}: ${motivo.trim()}`, (token) => desfazer(linha.baixa_id, motivo, token))
    } catch (e) {
      if (autorizacaoCancelada(e)) return
      // já desfeita (outro terminal, ou resposta perdida): relê e mostra o que o banco diz agora
      if (e instanceof ErroRpc && e.codigo === 'baixa_inexistente') {
        setJanela(false)
        await carregar().catch(() => undefined)
        setAviso({ tom: 'aviso', titulo: 'Esta baixa já estava desfeita', texto: 'A tela foi atualizada com o que está no servidor' })
        return
      }
      throw e
    }
    setJanela(false)
    const n = r?.parcelas.length ?? 0
    await carregar().catch(() => undefined)
    setAviso({
      tom: 'positivo',
      titulo: 'Baixa desfeita',
      texto: n > 1 ? `As ${n} parcelas voltaram a ficar em aberto, com o saldo, a multa e os juros de antes` : 'A parcela voltou a ficar em aberto, com o saldo, a multa e os juros de antes',
    })
  }

  const darBaixaCerta = () => r && navegar(caminhoBaixa(clienteId, r.parcelas.map((p) => p.titulo_id), reciboId))
  const podeBaixar = temPermissao('financeiro.baixa')
  const verRecibo = (id: string) => navegar(caminhoRecibo(clienteId, id), { replace: false })

  const forma = (f: { forma: string; valor: number }) => {
    const conta = dados?.contas[f.forma]
    return conta ? `${f.forma} · ${conta}` : f.forma
  }
  const antigo = dados?.substituido ?? null
  const hojeDesfazer = r?.desfeito ? { tom: 'erro' as const, texto: 'Baixa desfeita' } : podeDesfazer ? { tom: 'positivo' as const, texto: 'Liberado até 23:59 de hoje' } : { tom: 'apagado' as const, texto: 'Só no mesmo dia da baixa' }

  return (
    <div className="flex flex-col gap-5">
      <div className={cx('flex gap-4', celular ? 'flex-col' : 'items-start justify-between')}>
        <div className="flex min-w-0 flex-col gap-1">
          {!celular && (
            <button type="button" onClick={voltar} className="inline-flex h-8 items-center gap-1.5 self-start rounded-controle text-celula text-secundario hover:text-tinta">
              <Icone nome="seta-esquerda" tamanho={14} />
              Pagamentos e recibos
              {computador && <Tecla>Esc</Tecla>}
            </button>
          )}
          <h1 className="text-pagina-celular font-normal text-tinta tablet:text-pagina">{r ? `Recibo Nº ${numeroRecibo(r.numero)}` : erro ? 'Recibo' : 'Carregando…'}</h1>
          {r && (
            <p className="text-celula text-secundario">
              {r.cliente?.nome ?? 'Cliente'} · {dataHora(r.data)}
            </p>
          )}
        </div>
        <div className={cx('gap-2', celular ? 'grid grid-cols-3' : 'flex shrink-0')}>
          <Botao icone={celular ? undefined : 'voltar'} larguraTotal={celular} disabled={!podeDesfazer} onClick={() => setJanela(true)} title={podeDesfazer ? undefined : 'Desfazer só no mesmo dia da baixa'}>
            {celular ? 'Desfazer' : 'Desfazer baixa'}
          </Botao>
          <Botao icone={celular ? undefined : 'whats'} larguraTotal={celular} disabled={!r} onClick={enviarWhatsapp}>
            WhatsApp
          </Botao>
          <Botao variante="principal" icone={celular ? undefined : 'impressora'} larguraTotal={celular} disabled={!documento} onClick={() => void imprimirRecibo()}>
            Imprimir
          </Botao>
        </div>
      </div>

      {erro && (
        <Aviso
          tom="erro"
          titulo="Não foi possível abrir o recibo"
          acao={
            <Botao tamanho="compacto" onClick={() => setTentativa((n) => n + 1)}>
              Tentar de novo
            </Botao>
          }
        >
          {erro}
        </Aviso>
      )}
      {falhaImpressao && (
        <Aviso
          tom="erro"
          titulo={falhaImpressao}
          acao={
            <Botao tamanho="compacto" onClick={() => void imprimirRecibo()}>
              Imprimir de novo
            </Botao>
          }
        />
      )}
      {aviso && (
        <Aviso
          tom={aviso.tom}
          titulo={aviso.titulo}
          acao={
            r?.desfeito && !dados?.substituidoPor && podeBaixar ? (
              <Botao tamanho="compacto" variante="principal" onClick={darBaixaCerta}>
                Dar a baixa certa
              </Botao>
            ) : undefined
          }
        >
          {aviso.texto}
        </Aviso>
      )}

      {r && documento && (
        <div className="grid grid-cols-1 items-start gap-6 tablet:grid-cols-[384px_minmax(0,1fr)]">
          <Bobina linhas={linhasDaPrevia(documento)} rotulo={`Recibo ${numeroRecibo(r.numero)}`} largura={384} />
          <div className="flex min-w-0 flex-col gap-4">
            <section aria-label="Para onde foi o dinheiro" className="flex flex-col gap-3 rounded-cartao border border-linha bg-cartao p-5">
              <h2 className="text-janela font-medium text-tinta">Para onde foi o dinheiro</h2>
              <dl className="flex flex-col gap-2.5 text-corpo">
                {(r.formas ?? []).map((f, i) => (
                  <Linha key={i} rotulo={forma(f)} valor={sem(f.valor)} />
                ))}
                <Linha rotulo="Total pago" valor={sem(r.valor_pago)} />
              </dl>
              <div className="mt-2 flex items-center justify-between gap-4 border-t border-linha pt-4 text-corpo">
                <span className="text-secundario">Desfazer baixa</span>
                <Situacao tom={hojeDesfazer.tom}>{hojeDesfazer.texto}</Situacao>
              </div>
            </section>

            {antigo && (
              <section aria-label={`Recibo ${numeroRecibo(antigo.recibo.numero)}`} className="flex flex-col gap-3 rounded-cartao border border-linha bg-cartao p-5">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="text-janela font-medium text-tinta">Recibo Nº {numeroRecibo(antigo.recibo.numero)}</h2>
                  <Situacao tom="erro">Baixa desfeita</Situacao>
                </div>
                <dl className="flex flex-col gap-2.5 text-corpo">
                  <Linha rotulo="Desfeito por" valor={`${antigo.recibo.desfeito_por ?? '—'} · ${quando(antigo.desfeitoEm, antigo.recibo.data)}`} texto />
                  <Linha rotulo="Motivo" valor={antigo.recibo.motivo_desfazer ?? '—'} texto />
                  <Linha rotulo="No recibo" valor={`SUBSTITUÍDO PELO ${numeroRecibo(r.numero)}`} texto />
                </dl>
                <p className="text-meta text-apagado">Lançado em {(antigo.recibo.formas ?? []).map((f) => f.forma).join(' + ') || '—'}</p>
                <Botao className="self-start" onClick={() => verRecibo(antigo.id)}>
                  Ver recibo {numeroRecibo(antigo.recibo.numero)}
                </Botao>
              </section>
            )}

            {r.desfeito && (
              <section aria-label="Baixa desfeita" className="flex flex-col gap-3 rounded-cartao border border-linha bg-cartao p-5">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="text-janela font-medium text-tinta">Esta baixa foi desfeita</h2>
                  <Situacao tom="erro">Baixa desfeita</Situacao>
                </div>
                <dl className="flex flex-col gap-2.5 text-corpo">
                  <Linha rotulo="Desfeito por" valor={`${r.desfeito_por ?? '—'} · ${quando(linha?.desfeito_em ?? null, r.data)}`} texto />
                  <Linha rotulo="Motivo" valor={r.motivo_desfazer ?? '—'} texto />
                  <Linha rotulo="No recibo" valor={r.substituido_por_numero != null ? `SUBSTITUÍDO PELO ${numeroRecibo(r.substituido_por_numero)}` : 'Ainda sem recibo novo'} texto />
                </dl>
                {dados?.substituidoPor ? (
                  <Botao className="self-start" onClick={() => verRecibo(dados.substituidoPor!.id)}>
                    Ver recibo {numeroRecibo(dados.substituidoPor.numero)}
                  </Botao>
                ) : (
                  podeBaixar && (
                    <Botao className="self-start" variante="principal" onClick={darBaixaCerta}>
                      Dar a baixa certa
                    </Botao>
                  )
                )}
              </section>
            )}
          </div>
        </div>
      )}

      {r && (
        <JanelaDesfazer aberta={janela} numero={r.numero} parcelas={r.parcelas.length} aoFechar={() => setJanela(false)} aoConfirmar={confirmarDesfazer} />
      )}
      {aut.janela}
    </div>
  )
}

function Linha({ rotulo, valor, texto = false }: { rotulo: string; valor: string; texto?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-secundario">{rotulo}</dt>
      <dd className={cx('text-right text-tinta', !texto && 'font-mono')}>{valor}</dd>
    </div>
  )
}
