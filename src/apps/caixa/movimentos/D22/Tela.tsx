// D22 · Fechamento de caixa (só pelo DAV). "Caixa de Arthur · aberto às 07:58 · 24/11/2026", valores
// puxados do sistema (resumo_caixa), divergência, comprovante ao lado e Fechar caixa.
// Regras no banco: venda aberta no terminal bloqueia ("Há venda em andamento"), hora do fechamento,
// lançamento no Caixa geral e o fechamento automático das 23:59 (job da meia-noite).
// Fechamento cego: antes de confirmar, nada do que o sistema espera aparece (nem o esperado, nem a diferença, nem os totais).
// Por isso, com o caixa aberto, a tela só mostra valores depois de saber se a loja fecha no cego: enquanto a regra não chega, ou
// se a leitura falhar, fica o aviso (e não os valores).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Aviso, BarraCelular, Bobina, Botao, Campo, cx, Quadro, reais } from '@/ui'
import { ErroRpc } from '@/lib/rpc'
import { useSessao } from '@/lib/sessao'
import { imprimir, paraLinhasBobina, configAtual } from '@/lib/dispositivos'
import { caminhoDaTela, useConfirmar, useHoraServidor, useSessaoCaixa, useTeclasDaTela } from '@/apps/caixa/_moldura'
import { recarregarSituacaoCaixa, useSituacaoCaixa } from '@/apps/caixa/movimentos/D01'
import { fechar, lancar, lerFechamentoCego, lerResumo, lerVendasAbertas, type ResumoCaixa, type VendaAberta } from './banco'
import { montarComprovanteFechamento, nomeDaForma } from './comprovante'
import { Divergencia, DIVERGENCIA_VAZIA, type FormDivergencia } from './Divergencia'
import { cabecalhoDoCaixa, dataLocal, filtrarValor, formatarValor, horaLocal, lerValor, minutosDoDia } from './formato'

export const RELEITURA_MS = 15_000
const AVISO_MEIA_NOITE = 23 * 60 + 30

const mensagem = (e: unknown) => (e instanceof ErroRpc || e instanceof Error ? e.message : 'Erro no servidor. Tente de novo')

export default function FechamentoDeCaixa() {
  const navegar = useNavigate()
  const confirmar = useConfirmar()
  const hora = useHoraServidor()
  const sessaoCaixa = useSessaoCaixa()
  const { temPermissao } = useSessao()
  const { situacao, info, caixa, erro: erroSituacao } = useSituacaoCaixa()
  const terminalId = sessaoCaixa.terminal?.id ?? null

  // O caixa que está na tela continua nela depois de fechar (comprovante, impressão, divergência no mesmo dia).
  const [caixaId, setCaixaId] = useState<string | null>(null)
  useEffect(() => {
    if (caixa?.id) setCaixaId(caixa.id)
  }, [caixa?.id])

  const [resumo, setResumo] = useState<ResumoCaixa | null>(null)
  const [abertas, setAbertas] = useState<VendaAberta[]>([])
  const [erroLeitura, setErroLeitura] = useState<string | null>(null)
  // null: a regra "fechamento cego" da loja ainda não chegou (ou a leitura falhou); nesse caso o caixa aberto não mostra valores.
  const [cego, setCego] = useState<boolean | null>(null)
  const [erroCego, setErroCego] = useState<string | null>(null)
  const [informados, setInformados] = useState<Record<string, string>>({})
  const [erroInformados, setErroInformados] = useState<string | null>(null)
  const [div, setDiv] = useState<FormDivergencia>(DIVERGENCIA_VAZIA)
  const [errosDiv, setErrosDiv] = useState<{ contado?: string; motivo?: string; geral?: string }>({})
  const [lancando, setLancando] = useState(false)
  const [fechando, setFechando] = useState(false)
  const [erroFechar, setErroFechar] = useState<string | null>(null)
  const [vendaEmAndamento, setVendaEmAndamento] = useState(false)
  // O servidor recusou "Há venda em andamento" (venda aberta depois da última leitura): o aviso fica até
  // a próxima tentativa; quem decide é sempre o fechar_caixa.
  const [recusaVenda, setRecusaVenda] = useState(false)
  const [erroImpressao, setErroImpressao] = useState<string | null>(null)
  const botaoImprimir = useRef<HTMLButtonElement>(null)

  const ler = useCallback(async () => {
    if (!caixaId) return
    try {
      const r = await lerResumo(caixaId)
      setResumo(r)
      setErroLeitura(null)
      setVendaEmAndamento(r.vendas_abertas > 0)
      setAbertas(r.vendas_abertas > 0 && terminalId && !r.fechado_em ? await lerVendasAbertas(terminalId).catch(() => []) : [])
    } catch (e) {
      setErroLeitura(mensagem(e))
    }
  }, [caixaId, terminalId])

  // Lê ao abrir, quando a situação muda (fechou à meia-noite, abriu de novo) e a cada 15 s com o caixa aberto.
  useEffect(() => {
    void ler()
  }, [ler, situacao])
  const aberto = !!resumo && !resumo.fechado_em
  useEffect(() => {
    if (!aberto) return
    const id = setInterval(() => void ler(), RELEITURA_MS)
    const visivel = () => document.visibilityState === 'visible' && void ler()
    document.addEventListener('visibilitychange', visivel)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', visivel)
    }
  }, [aberto, ler])

  const lojaId = info?.loja.id ?? resumo?.loja_id ?? null
  const lerRegraCego = useCallback(() => {
    if (!lojaId) return
    setErroCego(null)
    lerFechamentoCego(lojaId)
      .then(setCego)
      .catch((e) => setErroCego(mensagem(e)))
  }, [lojaId])
  useEffect(() => {
    lerRegraCego()
  }, [lerRegraCego])

  const voltar = () => navegar(caminhoDaTela('D02'))
  useTeclasDaTela([{ tecla: 'Esc', rotulo: 'Voltar', acao: voltar }])

  const comprovante = useMemo(
    () =>
      resumo
        ? montarComprovanteFechamento(
            resumo,
            { fantasia: info?.loja.nome_fantasia || 'Smoke House', linha: info ? `${info.loja.nome} · ${info.loja.uf}` : undefined },
            { colunas: configAtual().colunas },
          )
        : null,
    [resumo, info],
  )

  async function lancarDivergencia(): Promise<boolean> {
    if (!resumo || !caixaId) return false
    const formaId = div.formaId || resumo.por_forma[0]?.forma_id
    const contado = lerValor(div.contado)
    const erros: typeof errosDiv = {}
    if (contado == null) erros.contado = 'Informe o valor contado'
    if (!div.motivo.trim()) erros.motivo = 'Informe o motivo'
    setErrosDiv(erros)
    if (erros.contado || erros.motivo || !formaId) return false
    setLancando(true)
    try {
      await lancar(caixaId, { formaId, valorContado: contado as number, motivo: div.motivo, observacao: div.observacao.trim() || undefined })
      setDiv((d) => ({ ...d, formaId, contado: formatarValor(contado as number), salva: true }))
      await ler()
      return true
    } catch (e) {
      setErrosDiv({ geral: mensagem(e) })
      return false
    } finally {
      setLancando(false)
    }
  }

  async function fecharCaixa() {
    if (!resumo || !caixaId || fechando) return
    setErroFechar(null)
    setRecusaVenda(false)
    let valores: Record<string, number> | undefined
    if (cego) {
      valores = {}
      for (const f of resumo.por_forma) {
        const v = lerValor(informados[f.forma_id] ?? '')
        if (v == null) {
          setErroInformados('Informe o que contou em cada forma')
          return
        }
        valores[f.forma_id] = v
      }
      setErroInformados(null)
    }
    // Divergência preenchida e ainda não gravada: grava antes de fechar.
    if (!cego && div.marcada && !div.salva && !(await lancarDivergencia())) return
    const sim = await confirmar({
      titulo: 'Fechar caixa',
      pergunta: `Fechar o caixa de ${resumo.caixa_de}?`,
      detalhe: cego ? 'Fechamento cego: o sistema confere o que você contou.' : `Total recebido ${reais(resumo.total_recebido)}, já sem as devoluções.`,
      rotuloSim: 'Fechar caixa',
    })
    if (!sim) return
    setFechando(true)
    try {
      const fechado = await fechar(caixaId, valores)
      setResumo(fechado)
      setAbertas([])
      setVendaEmAndamento(false)
      if (terminalId) void recarregarSituacaoCaixa(terminalId)
      requestAnimationFrame(() => botaoImprimir.current?.focus())
    } catch (e) {
      if (e instanceof ErroRpc && e.codigo === 'venda_em_andamento') {
        setRecusaVenda(true)
        void ler()
      } else if (e instanceof ErroRpc && e.codigo === 'caixa_fechado') {
        void ler()
      } else {
        setErroFechar(mensagem(e))
      }
    } finally {
      setFechando(false)
    }
  }

  async function imprimirComprovante() {
    if (!comprovante) return
    setErroImpressao(null)
    try {
      const r = await imprimir(comprovante)
      if (r.aviso) setErroImpressao(r.aviso)
    } catch (e) {
      setErroImpressao(mensagem(e))
    }
  }

  // ── Sem caixa para mostrar ────────────────────────────────────────────────
  if (!caixaId) {
    return (
      <Pagina>
        <h1 className="text-pagina-celular font-normal tablet:text-pagina">Fechamento de caixa</h1>
        <div className="mt-4 max-w-160">
          {situacao === 'carregando' && <p className="text-corpo text-apagado">Lendo o caixa do terminal</p>}
          {situacao === 'sem_terminal' && <Aviso tom="erro" titulo="Este aparelho não tem terminal">O caixa fecha só no terminal em que foi aberto.</Aviso>}
          {situacao === 'erro' && <Aviso tom="erro" titulo={erroSituacao ?? 'Erro no servidor. Tente de novo'} />}
          {(situacao === 'fechado' || situacao === 'sem_caixa') && (
            <Aviso
              tom="info"
              titulo="O caixa deste terminal está fechado"
              acao={
                <Botao tamanho="compacto" variante="principal" icone="cadeado" onClick={() => navegar(caminhoDaTela('D01'))}>
                  Abrir caixa
                </Botao>
              }
            />
          )}
        </div>
      </Pagina>
    )
  }

  if (!resumo) {
    return (
      <Pagina>
        <h1 className="text-pagina-celular font-normal tablet:text-pagina">Fechamento de caixa</h1>
        <div className="mt-4 max-w-160">
          {erroLeitura ? (
            <Aviso
              tom="erro"
              titulo={erroLeitura}
              acao={
                <Botao tamanho="compacto" onClick={() => void ler()}>
                  Tentar de novo
                </Botao>
              }
            />
          ) : (
            <p className="text-corpo text-apagado">Puxando os valores do sistema</p>
          )}
        </div>
      </Pagina>
    )
  }

  // Caixa aberto sem saber se a loja fecha no cego: não mostra valor nenhum (o cego não pode vê-los antes de confirmar).
  if (!resumo.fechado_em && cego === null) {
    return (
      <Pagina>
        <h1 className="text-pagina-celular font-normal tablet:text-pagina">Fechamento de caixa</h1>
        <div className="mt-4 max-w-160">
          {erroCego ? (
            <Aviso
              tom="erro"
              titulo="Não deu para ler a regra do fechamento"
              acao={
                <Botao tamanho="compacto" onClick={lerRegraCego}>
                  Tentar de novo
                </Botao>
              }
            >
              {erroCego}
            </Aviso>
          ) : (
            <p className="text-corpo text-apagado">Puxando os valores do sistema</p>
          )}
        </div>
      </Pagina>
    )
  }

  // ── Caixa na tela ─────────────────────────────────────────────────────────
  const fechado = !!resumo.fechado_em
  const meiaNoite = !fechado && hora != null && minutosDoDia(hora) >= AVISO_MEIA_NOITE
  const bloqueado = !fechado && vendaEmAndamento
  const avisoVenda = !fechado && (vendaEmAndamento || recusaVenda)
  const detalheAberta = abertas.length
    ? abertas.map((v) => `Venda ${v.posicao} do ${v.tipo === 'dav' ? 'DAV' : 'NFC-e'}`).join(', ') + (abertas.length > 1 ? ' estão abertas' : ' está aberta')
    : 'Finalize ou cancele a venda antes de fechar o caixa'
  const podeFechar = temPermissao('caixa.fechar')

  const botaoPrincipal = fechado ? (
    <Botao ref={botaoImprimir} variante="principal" icone="impressora" onClick={() => void imprimirComprovante()}>
      Imprimir comprovante
    </Botao>
  ) : (
    <Botao variante="principal" icone="cadeado" disabled={bloqueado || fechando || !podeFechar} onClick={() => void fecharCaixa()}>
      {fechando ? 'Fechando' : 'Fechar caixa'}
    </Botao>
  )

  return (
    <Pagina celularComBarra>
      <div className="flex flex-col gap-4 empty:hidden [&:not(:empty)]:mb-4">
        {avisoVenda && (
          <div className="flex flex-col gap-2 tablet:flex-row tablet:items-stretch">
            <Aviso tom="erro" titulo="Há venda em andamento" className="flex-1">
              {detalheAberta}
            </Aviso>
            <Botao onClick={voltar} className="tablet:h-auto">
              Ir para a venda
            </Botao>
          </div>
        )}
        {meiaNoite && (
          <Aviso tom="aviso" titulo="Este caixa fecha sozinho à meia-noite">
            São {horaLocal(hora as number)} · fecha com a hora 23:59 de {dataLocal(resumo.aberto_em)}
          </Aviso>
        )}
        {fechado && (
          <Aviso tom="positivo" titulo={resumo.fechado_automaticamente ? 'Caixa fechado sozinho à meia-noite' : 'Caixa fechado'}>
            Fechado às {horaLocal(resumo.fechado_em as string)} de {dataLocal(resumo.fechado_em as string)}. O comprovante está ao lado.
          </Aviso>
        )}
        {erroFechar && <Aviso tom="erro" titulo={erroFechar} />}
        {erroLeitura && <Aviso tom="aviso" titulo="Não deu para atualizar os valores">{erroLeitura}</Aviso>}
        {erroImpressao && (
          <Aviso
            tom="erro"
            titulo={erroImpressao}
            acao={
              <Botao tamanho="compacto" onClick={() => void imprimirComprovante()}>
                Imprimir de novo
              </Botao>
            }
          />
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 tablet:grid-cols-[minmax(0,1fr)_336px] computador:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-4">
          <header className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-pagina-celular font-normal tablet:text-pagina">Fechamento de caixa</h1>
              <p className="mt-1 text-celula text-secundario">{cabecalhoDoCaixa(resumo.caixa_de, resumo.aberto_em)}</p>
            </div>
            <div className="hidden shrink-0 tablet:block">{botaoPrincipal}</div>
          </header>

          {cego && !fechado ? (
            <Cartao titulo="Fechamento cego · digite o que contou">
              <div className="grid gap-3 tablet:grid-cols-2">
                {resumo.por_forma.map((f) => (
                  <Campo
                    key={f.forma_id}
                    rotulo={nomeDaForma(f)}
                    mono
                    inputMode="decimal"
                    value={informados[f.forma_id] ?? ''}
                    onChange={(e) => setInformados((x) => ({ ...x, [f.forma_id]: filtrarValor(e.target.value) }))}
                  />
                ))}
              </div>
              {erroInformados && <p className="mt-2 text-meta text-erro">{erroInformados}</p>}
            </Cartao>
          ) : (
            <>
              {/* No tablet os quatro quadros dividem 780 px: o número desce para 24 para caber "R$ 6.727,05". */}
              <div className="grid grid-cols-2 gap-3 tablet:grid-cols-4 tablet:max-computador:[&_.numeros]:text-[24px]">
                <Quadro rotulo="Total recebido" valor={reais(resumo.total_recebido)} nota="Já sem as devoluções" />
                <Quadro rotulo="Vendido no DAV" valor={reais(resumo.vendido_dav)} nota={notaDav(resumo)} />
                <Quadro rotulo="Vendido no NFC-e" valor={reais(resumo.vendido_nfce)} nota={notaNfce(resumo)} />
                <Quadro rotulo="Dinheiro na gaveta" valor={reais(resumo.dinheiro_gaveta)} nota="Com o fundo de troco" />
              </div>

              <div className="grid gap-4 tablet:grid-cols-2">
                <Cartao titulo="Recebido por forma de pagamento">
                  <Linhas
                    linhas={[
                      ...resumo.por_forma.flatMap((f): Linha[] => [
                        [nomeDaForma(f), f.total],
                        // PRAZO líquido = vendido − abatido por devolução/troca: a conta fica embaixo da própria linha do PRAZO.
                        ...(f.tipo === 'prazo' && (resumo.prazo_abatido ?? 0) > 0
                          ? [
                              ['Vendido a prazo', resumo.prazo_bruto ?? f.total + (resumo.prazo_abatido ?? 0), 'sub'] as Linha,
                              ['Abatido', -(resumo.prazo_abatido ?? 0), 'sub'] as Linha,
                            ]
                          : []),
                      ]),
                      ...(resumo.devolucoes > 0 ? [['Devoluções', -resumo.devolucoes] as [string, number]] : []),
                    ]}
                    total={['Total recebido', resumo.total_recebido]}
                  />
                </Cartao>
                <Cartao titulo="Movimentos do caixa">
                  <Linhas
                    linhas={[
                      ['Fundo de troco', resumo.fundo_troco],
                      ['Suprimentos', resumo.suprimentos],
                      ['Sangrias', -resumo.sangrias],
                      ['Recebido de clientes', resumo.recebido_clientes],
                      ['Devoluções em dinheiro', -resumo.devolucoes_dinheiro],
                      ...(resumo.cancelamentos_dinheiro > 0 ? [['Cancelamentos em dinheiro', -resumo.cancelamentos_dinheiro] as Linha] : []),
                    ]}
                    total={['Dinheiro na gaveta', resumo.dinheiro_gaveta]}
                  />
                </Cartao>
              </div>

              <Divergencia
                resumo={resumo}
                valor={div}
                aoMudar={(v) => {
                  setDiv(v)
                  setErrosDiv({})
                }}
                aoLancar={() => void lancarDivergencia()}
                erros={errosDiv}
                lancando={lancando}
              />
            </>
          )}
        </div>

        {(!cego || fechado) && comprovante && (
          <aside aria-label="Comprovante" className="flex min-w-0 flex-col gap-3 tablet:sticky tablet:top-4 tablet:self-start">
            <div className="flex min-h-10 items-center justify-between gap-2">
              <h2 className="text-destaque font-medium">Comprovante</h2>
              {!fechado && (
                <Botao icone="impressora" onClick={() => void imprimirComprovante()}>
                  Imprimir
                </Botao>
              )}
            </div>
            <div className="tablet:max-h-[calc(100dvh-236px)] tablet:overflow-y-auto">
              <Bobina linhas={paraLinhasBobina(comprovante)} rotulo="Comprovante de fechamento" largura={380} className="tablet:max-computador:[&>div:first-child]:text-[10.5px]" />
            </div>
          </aside>
        )}
      </div>

      <BarraCelular legenda={cego && !fechado ? 'Fechamento cego' : 'Total recebido'} valor={cego && !fechado ? '' : reais(resumo.total_recebido)}>
        {botaoPrincipal}
      </BarraCelular>
    </Pagina>
  )
}

function contagem(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`
}

/** "38 vendas · 2 sem NFC-e · 1 cancelado (R$ 45,00)": os cancelados saem do vendido e ficam à vista no quadro. */
function notaDav(r: ResumoCaixa): string {
  const partes = [contagem(r.qtd_vendas_dav, 'venda', 'vendas')]
  if (r.davs_sem_nota > 0) partes.push(`${r.davs_sem_nota} sem NFC-e`)
  const c = r.davs_cancelados ?? 0
  if (c > 0) partes.push(`${c} ${c === 1 ? 'cancelado' : 'cancelados'} (${reais(r.davs_cancelados_valor ?? 0)})`)
  return partes.join(' · ')
}

/** "14 notas · 2 canceladas". */
function notaNfce(r: ResumoCaixa): string {
  const partes = [contagem(r.qtd_vendas_nfce, 'nota', 'notas')]
  const c = r.nfce_canceladas ?? 0
  if (c > 0) partes.push(`${c} ${c === 1 ? 'cancelada' : 'canceladas'}`)
  return partes.join(' · ')
}

function Pagina({ children, celularComBarra = false }: { children: ReactNode; celularComBarra?: boolean }) {
  return (
    <div className={cx('px-4 pt-4 pb-6 tablet:px-5 tablet:pt-5 computador:px-6', celularComBarra && 'pb-[112px] tablet:pb-6')}>{children}</div>
  )
}

function Cartao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="rounded-cartao border border-linha bg-cartao px-5 py-4 tablet:px-6">
      <h2 className="text-destaque font-medium">{titulo}</h2>
      <div className="mt-3">{children}</div>
    </section>
  )
}

/** [rótulo, valor (número em reais ou texto pronto), 'sub' para a linha de detalhe, recuada e apagada]. */
type Linha = [string, number | string] | [string, number | string, 'sub']

function Linhas({ linhas, total }: { linhas: Linha[]; total?: [string, number] }) {
  return (
    <dl className="flex flex-col">
      {linhas.map(([rotulo, v, sub]) => (
        <div key={rotulo} className={cx('flex items-center justify-between gap-3', sub ? 'h-[22px] pl-4 text-celula' : 'h-[26px] text-corpo')}>
          <dt className={cx('min-w-0 truncate', sub ? 'text-apagado' : 'text-secundario')}>{rotulo}</dt>
          <dd className={cx('font-mono', sub ? 'text-secundario' : 'text-tinta')}>{typeof v === 'number' ? reais(v, { simbolo: false }) : v}</dd>
        </div>
      ))}
      {total && (
        <div className="mt-1 flex h-8 items-center justify-between gap-3 border-t border-linha pt-1 text-corpo">
          <dt className="font-medium">{total[0]}</dt>
          <dd className="font-mono font-medium">{reais(total[1], { simbolo: false })}</dd>
        </div>
      )}
    </dl>
  )
}
