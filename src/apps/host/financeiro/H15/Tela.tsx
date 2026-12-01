// H15 · Dar baixa (/host/financeiro/receber/<cliente_id>/baixa?p=<parcelas>) · FI-02. Esc volta para a ficha (H14).
// A baixa é sempre na data de hoje (do servidor). Quadro Valores de hoje (parcelas, multa 2%, juros 1% a.m. por dia,
// desconto, Dispensar multa e juros) e quadro Pagamento (valor pago, quanto fica em aberto, uma ou mais formas).
// Tudo que é dinheiro vem de simular_baixa e dar_baixa: o valor pago quita multa e juros e depois o principal, da
// parcela mais antiga para a mais nova; desconto e dispensa pedem a senha do supervisor quando o operador não tem.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { SimulacaoBaixa } from '@/lib/rpc'
import { autorizacaoCancelada, useAutorizacao, useSessao } from '@/lib/sessao'
import { Aviso, Botao, Campo, CampoSelecao, Chave, Icone, Tecla, cx, reais, useTamanho, useTeclas } from '@/ui'
import { deixarRecado } from '../H14/recado'
import { data } from '../H14/regras'
import { carregarBaixa, confirmarBaixa, simular, type DadosBaixa, type PedidoSimulacao } from './dados'
import { Parcelas, type LinhaBaixa } from './Parcelas'
import {
  caminhoFicha,
  centavos,
  conferirFormas,
  entraEm,
  idsDaUrl,
  lerValor,
  pagamentosDaBaixa,
  totalDispensado,
  type LinhaForma,
} from './regras'

const ESPERA_SIMULACAO = 150
const textoErro = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Erro no servidor. Tente de novo')
const sem = (n: number) => reais(n, { simbolo: false })
const numeroRecibo = (n: number | null) => (n == null ? '' : String(n).padStart(4, '0'))

let proximaLinha = 1
const novaChave = () => `forma-${proximaLinha++}`

export default function TelaDarBaixa() {
  const { clienteId = '' } = useParams()
  const [params] = useSearchParams()
  const ids = useMemo(() => idsDaUrl(params.get('p')), [params])
  const chaveIds = ids.join(',')
  const { sessao } = useSessao()
  const lojaId = sessao?.loja.id ?? null
  const tamanho = useTamanho()
  const celular = tamanho === 'celular'
  const computador = tamanho === 'computador'
  const navegar = useNavigate()
  const local = useLocation()
  const aut = useAutorizacao({ lojaId })

  const [dados, setDados] = useState<DadosBaixa | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)

  const [descontoTexto, setDescontoTexto] = useState('0,00')
  const [dispensar, setDispensar] = useState(false)
  const [pagoTexto, setPagoTexto] = useState('')
  const [pagoEditado, setPagoEditado] = useState(false)
  const [linhas, setLinhas] = useState<LinhaForma[]>([])
  const [sim, setSim] = useState<{ chave: string; s: SimulacaoBaixa } | null>(null)
  const [erroSim, setErroSim] = useState<string | null>(null)
  const [confirmando, setConfirmando] = useState(false)
  const campoPago = useRef<HTMLInputElement>(null)
  const focou = useRef(false)

  // Parcelas, nome, data de hoje e formas.
  useEffect(() => {
    if (!lojaId || !clienteId) return
    if (ids.length === 0) {
      setErro('Nenhuma parcela marcada. Volte à ficha do cliente e marque as parcelas')
      return
    }
    let vivo = true
    setErro(null)
    carregarBaixa(clienteId, lojaId, ids)
      .then((d) => {
        if (!vivo) return
        setDados(d)
        setLinhas((atual) => {
          if (atual.length > 0 || d.formas.length === 0) return atual
          const inicial = d.formas.find((f) => f.tipo === 'dinheiro') ?? d.formas[0]
          return [{ chave: novaChave(), formaId: inicial.id, texto: '', editado: false }]
        })
      })
      .catch((e) => vivo && setErro(textoErro(e)))
    return () => {
      vivo = false
    }
  }, [lojaId, clienteId, chaveIds, tentativa]) // eslint-disable-line react-hooks/exhaustive-deps

  const desconto = descontoTexto.trim() === '' ? 0 : lerValor(descontoTexto)
  const pagoDigitado = pagoEditado ? (pagoTexto.trim() === '' ? null : lerValor(pagoTexto)) : undefined

  // O que o banco simula: sem valor pago, o total devido; com valor, a distribuição entre as parcelas.
  const pedido = useMemo<PedidoSimulacao | null>(() => {
    const abertas = dados?.parcelas.map((p) => p.titulo_id) ?? []
    if (abertas.length === 0 || desconto == null || pagoDigitado === null) return null
    return { tituloIds: abertas, ...(pagoDigitado !== undefined ? { valorPago: pagoDigitado } : {}), desconto, dispensar }
  }, [dados, desconto, pagoDigitado, dispensar])
  const chavePedido = pedido ? JSON.stringify(pedido) : ''

  useEffect(() => {
    if (!pedido) return
    let vivo = true
    const t = setTimeout(() => {
      simular(pedido)
        .then((s) => {
          if (!vivo) return
          setSim({ chave: chavePedido, s })
          setErroSim(null)
          if (pedido.valorPago === undefined) setPagoTexto(reais(s.total_devido))
        })
        .catch((e) => vivo && setErroSim(textoErro(e)))
    }, ESPERA_SIMULACAO)
    return () => {
      vivo = false
      clearTimeout(t)
    }
  }, [chavePedido]) // eslint-disable-line react-hooks/exhaustive-deps

  const simulacao = sim?.s ?? null
  const simAtual = !!pedido && sim?.chave === chavePedido
  const pago = pagoEditado ? (pagoDigitado ?? null) : (simulacao?.total_devido ?? null)

  // Uma forma só acompanha o valor pago até o operador mexer nela.
  useEffect(() => {
    if (pago == null) return
    setLinhas((atual) => (atual.length === 1 && !atual[0].editado ? [{ ...atual[0], texto: sem(pago) }] : atual))
  }, [pago, linhas.length])

  // Foco no valor pago quando a simulação chega pela primeira vez.
  useEffect(() => {
    if (!simulacao || focou.current) return
    focou.current = true
    campoPago.current?.focus()
    campoPago.current?.select()
  }, [simulacao])

  const conferencia = conferirFormas(linhas, pago)
  const passaDoDevido = !!simulacao && simAtual && simulacao.sobra > 0
  const descontoAlto = !!simulacao && simAtual && simulacao.desconto_sobra > 0
  const podeConfirmar =
    !confirmando &&
    simAtual &&
    !!simulacao &&
    pago != null &&
    desconto != null &&
    !passaDoDevido &&
    !descontoAlto &&
    centavos(pago + desconto) > 0 &&
    conferencia.ok &&
    (dados?.parcelas.length ?? 0) > 0

  const sair = useCallback(() => {
    if (local.key !== 'default') navegar(-1)
    else navegar(caminhoFicha(clienteId), { replace: true })
  }, [local.key, navegar, clienteId])

  async function confirmar() {
    if (!podeConfirmar || !dados || pago == null || desconto == null) return
    setConfirmando(true)
    setErro(null)
    const nome = dados.cliente.nome
    const motivo = dispensar ? `Dar baixa de ${nome} dispensando multa e juros` : `Dar baixa de ${nome} com desconto de ${reais(desconto)}`
    try {
      const r = await aut.executar(dispensar ? 'financeiro.dispensar_juros' : 'financeiro.desconto_baixa', motivo, (token) =>
        confirmarBaixa({
          tituloIds: dados.parcelas.map((p) => p.titulo_id),
          valorPago: pago,
          desconto,
          dispensar,
          pagamentos: pagamentosDaBaixa(linhas, pago),
          token,
        }),
      )
      deixarRecado({
        tom: 'positivo',
        titulo: r.numero != null ? `Baixa feita. Recibo ${numeroRecibo(r.numero)}` : 'Baixa feita',
        texto: `${reais(pago)} recebidos de ${nome}. Para imprimir o recibo, abra a aba Pagamentos e recibos`,
      })
      sair()
    } catch (e) {
      if (!autorizacaoCancelada(e)) setErro(textoErro(e))
    } finally {
      setConfirmando(false)
    }
  }

  useTeclas({ Esc: sair, Enter: () => (podeConfirmar ? void confirmar() : false) })

  const mudarLinha = (chave: string, mudanca: Partial<LinhaForma>) => setLinhas((l) => l.map((x) => (x.chave === chave ? { ...x, ...mudanca } : x)))
  const dividir = () => {
    if (!dados || dados.formas.length === 0) return
    const resto = pago != null && conferencia.diferenca != null ? Math.max(conferencia.diferenca, 0) : 0
    const livre = dados.formas.find((f) => !linhas.some((l) => l.formaId === f.id)) ?? dados.formas[0]
    setLinhas((l) => [...l, { chave: novaChave(), formaId: livre.id, texto: resto > 0 ? sem(resto) : '', editado: true }])
  }
  const tirar = (chave: string) => setLinhas((l) => (l.length > 1 ? l.filter((x) => x.chave !== chave) : l))

  const linhasBaixa: LinhaBaixa[] = (dados?.parcelas ?? []).map((p) => ({ parcela: p, sim: simulacao?.parcelas.find((x) => x.titulo_id === p.titulo_id) ?? null }))
  const nome = dados?.cliente.nome ?? ''
  const dispensado = simulacao ? totalDispensado(simulacao) : 0
  const erroPago =
    pagoEditado && pagoDigitado === null
      ? 'Digite o valor em reais, ex.: 300,00'
      : passaDoDevido && simulacao
        ? `O valor passa do total devido (${reais(simulacao.total_devido)})`
        : undefined
  const erroDesconto =
    desconto == null ? 'Digite o desconto em reais, ex.: 10,00' : descontoAlto ? 'O desconto passa do que falta pagar das parcelas' : undefined

  return (
    <div
      className="flex flex-col gap-5"
      onKeyDown={(e) => {
        // Enter dentro de um campo da tela confirma. A janela da senha fica fora deste elemento (portal): não passa por aqui.
        if (e.key !== 'Enter' || e.defaultPrevented || !(e.target instanceof HTMLInputElement)) return
        if (!e.currentTarget.contains(e.target)) return
        e.preventDefault()
        if (podeConfirmar) void confirmar()
      }}
    >
      <div className="flex flex-col gap-1">
        {!celular && (
          <button type="button" onClick={sair} className="inline-flex h-8 items-center gap-1.5 self-start rounded-controle text-celula text-secundario hover:text-tinta">
            <Icone nome="seta-esquerda" tamanho={14} />
            {nome || 'Ficha do cliente'}
            {computador && <Tecla>Esc</Tecla>}
          </button>
        )}
        <h1 className="text-pagina-celular font-normal text-tinta tablet:text-pagina">Dar baixa</h1>
        {dados && (
          <p className="text-celula text-secundario">
            {nome} · data da baixa {data(dados.agora)} (hoje)
          </p>
        )}
      </div>

      {erro && (
        <Aviso
          tom="erro"
          titulo={dados ? 'Não foi possível dar a baixa' : 'Não foi possível abrir a baixa'}
          acao={
            !dados && ids.length > 0 ? (
              <Botao tamanho="compacto" onClick={() => setTentativa((n) => n + 1)}>
                Tentar de novo
              </Botao>
            ) : undefined
          }
        >
          {erro}
        </Aviso>
      )}
      {erroSim && !erro && (
        <Aviso tom="erro" titulo="Não foi possível calcular os valores de hoje">
          {erroSim}
        </Aviso>
      )}
      {dados && dados.fora > 0 && (
        <Aviso tom="aviso" titulo={dados.fora === 1 ? 'Uma parcela marcada já não está em aberto' : `${dados.fora} parcelas marcadas já não estão em aberto`}>
          Alguém pode ter dado baixa nela em outro terminal. A baixa vale só para as que continuam em aberto
        </Aviso>
      )}
      {dados && dados.parcelas.length === 0 && !erro && (
        <Aviso
          tom="aviso"
          titulo="Estas parcelas já não estão em aberto"
          acao={
            <Botao tamanho="compacto" onClick={sair}>
              Voltar à ficha
            </Botao>
          }
        >
          Volte à ficha do cliente para ver a situação atual
        </Aviso>
      )}

      {dados && dados.parcelas.length > 0 && <Parcelas linhas={linhasBaixa} />}

      {dados && dados.parcelas.length > 0 && (
        <div className="grid gap-4 tablet:grid-cols-2">
          <section aria-label="Valores de hoje" className="flex flex-col gap-3 rounded-cartao border border-linha bg-cartao p-5">
            <h2 className="text-janela font-medium text-tinta">Valores de hoje</h2>
            <dl className="flex flex-col gap-2.5 text-corpo">
              <Linha rotulo="Valor das parcelas" valor={simulacao ? sem(simulacao.valor_parcelas) : '…'} />
              <Linha rotulo="Multa 2%" valor={simulacao ? sem(simulacao.multa) : '…'} />
              <Linha rotulo="Juros 1% ao mês, por dia" valor={simulacao ? sem(simulacao.juros) : '…'} />
            </dl>
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="desconto-baixa" className="text-corpo text-secundario">
                Desconto
              </label>
              <Campo
                id="desconto-baixa"
                aria-label="Desconto"
                mono
                inputMode="decimal"
                className="w-32"
                value={descontoTexto}
                onChange={(e) => setDescontoTexto(e.target.value)}
                onBlur={() => {
                  const n = lerValor(descontoTexto)
                  if (n != null) setDescontoTexto(sem(n))
                }}
                aria-invalid={erroDesconto ? true : undefined}
              />
            </div>
            {erroDesconto && <p className="-mt-1 text-right text-meta text-erro">{erroDesconto}</p>}
            <Chave
              ligada={dispensar}
              aoMudar={setDispensar}
              className="w-full flex-row-reverse justify-between"
              rotulo={
                <span className="inline-flex items-center gap-1.5">
                  Dispensar multa e juros
                  <Icone nome="cadeado" tamanho={14} className="text-apagado" />
                </span>
              }
              sub={dispensar && dispensado > 0 ? `Dispensados ${reais(dispensado)} de multa e juros. Pede a senha do supervisor` : 'Pede a senha do supervisor'}
            />
            <div className="mt-auto flex items-baseline justify-between gap-4 border-t border-linha pt-4">
              <span className="text-corpo text-tinta">Total devido</span>
              <span className="font-mono text-quadro-celular font-medium text-tinta tablet:text-quadro" data-testid="total-devido">
                {simulacao ? reais(simulacao.total_devido) : '…'}
              </span>
            </div>
          </section>

          <section aria-label="Pagamento" className="flex flex-col gap-3 rounded-cartao border border-linha bg-cartao p-5">
            <h2 className="text-janela font-medium text-tinta">Pagamento</h2>
            <Campo
              ref={campoPago}
              rotulo="Valor que o cliente está pagando"
              grande
              mono
              inputMode="decimal"
              value={pagoTexto}
              onChange={(e) => {
                setPagoEditado(true)
                setPagoTexto(e.target.value)
              }}
              onBlur={() => {
                const n = lerValor(pagoTexto)
                if (pagoEditado && n != null) setPagoTexto(reais(n))
              }}
              erro={erroPago}
            />
            <div className="flex items-baseline justify-between gap-4 border-b border-linha pb-3 text-corpo">
              <span className="text-secundario">Fica em aberto</span>
              <span
                data-testid="fica-em-aberto"
                className={cx('font-mono', simulacao && simAtual && simulacao.fica_em_aberto > 0 ? 'text-aviso' : 'text-secundario')}
              >
                {simulacao && simAtual ? reais(simulacao.fica_em_aberto) : '—'}
              </span>
            </div>

            {dados.formas.length === 0 && (
              <Aviso tom="erro" titulo="Nenhuma forma de pagamento ativa nesta loja">
                Ative uma forma em Formas de pagamento para dar a baixa
              </Aviso>
            )}
            <div className="flex flex-col gap-3">
              {linhas.map((l, n) => {
                const forma = dados.formas.find((f) => f.id === l.formaId)
                return (
                  <div key={l.chave} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 tablet:grid-cols-[minmax(0,0.9fr)_88px_minmax(0,1fr)_auto]">
                    <CampoSelecao aria-label={`Forma ${n + 1}`} value={l.formaId} onChange={(e) => mudarLinha(l.chave, { formaId: e.target.value })}>
                      {dados.formas.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.nome}
                        </option>
                      ))}
                    </CampoSelecao>
                    <Campo
                      aria-label={`Valor da forma ${n + 1}`}
                      mono
                      inputMode="decimal"
                      value={l.texto}
                      onChange={(e) => mudarLinha(l.chave, { texto: e.target.value, editado: true })}
                      onBlur={() => {
                        const x = lerValor(l.texto)
                        if (x != null) mudarLinha(l.chave, { texto: sem(x) })
                      }}
                    />
                    <button
                      type="button"
                      aria-label={`Tirar a forma ${n + 1}`}
                      disabled={linhas.length === 1}
                      onClick={() => tirar(l.chave)}
                      className="inline-flex size-10 items-center justify-center rounded-controle text-apagado hover:bg-campo hover:text-tinta disabled:invisible tablet:col-start-4 tablet:row-start-1"
                    >
                      <Icone nome="fechar" tamanho={16} />
                    </button>
                    <p className="col-span-2 text-meta text-apagado tablet:col-span-1 tablet:col-start-3 tablet:row-start-1">
                      Entra em {forma ? entraEm(forma.tipo) : '—'}
                    </p>
                  </div>
                )
              })}
              <Botao variante="fantasma" icone="mais" className="self-start" onClick={dividir} disabled={dados.formas.length === 0 || pago == null || pago === 0}>
                Dividir em outra forma
              </Botao>
            </div>

            <div className="mt-auto flex flex-col gap-1 border-t border-linha pt-3">
              <div className="flex items-center justify-between gap-4 text-corpo">
                <span className="text-secundario">Soma das formas</span>
                <span className="inline-flex items-center gap-2 font-mono text-tinta" data-testid="soma-formas">
                  {conferencia.ok && pago != null && pago > 0 && <Icone nome="ok" tamanho={16} className="text-positivo" />}
                  {conferencia.soma != null ? sem(conferencia.soma) : '—'}
                </span>
              </div>
              {!conferencia.ok && conferencia.diferenca != null && conferencia.diferenca !== 0 && (
                <p role="status" className="text-right text-meta text-erro">
                  {conferencia.diferenca > 0 ? `Faltam ${reais(conferencia.diferenca)} para dar o valor pago` : `Passam ${reais(-conferencia.diferenca)} do valor pago`}
                </p>
              )}
            </div>
          </section>
        </div>
      )}

      <div className="flex justify-end gap-3">
        <Botao tecla={computador ? 'Esc' : undefined} className={cx(celular && 'flex-1')} onClick={sair}>
          Cancelar
        </Botao>
        <Botao
          variante="principal"
          tecla={computador ? 'Enter' : undefined}
          className={cx(celular && 'flex-[1.4]')}
          disabled={!podeConfirmar}
          onClick={() => void confirmar()}
        >
          Confirmar baixa
        </Botao>
      </div>
      {aut.janela}
    </div>
  )
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-secundario">{rotulo}</dt>
      <dd className="font-mono text-tinta">{valor}</dd>
    </div>
  )
}
