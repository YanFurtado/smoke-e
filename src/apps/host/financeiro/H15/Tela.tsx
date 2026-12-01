// H15 · Dar baixa (/host/financeiro/receber/<cliente_id>/baixa?p=<parcelas>) · FI-02. Esc volta para a ficha (H14).
// A baixa é sempre na data de hoje (do servidor). Quadro Valores de hoje (parcelas, multa 2%, juros 1% a.m. por dia,
// desconto, Dispensar multa e juros) e quadro Pagamento (valor pago, quanto fica em aberto, uma ou mais formas).
// Tudo que é dinheiro vem de simular_baixa e dar_baixa: o valor pago quita multa e juros e depois o principal, da
// parcela mais antiga para a mais nova; desconto e dispensa pedem a senha do supervisor quando o operador não tem.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { SimulacaoBaixa } from '@/lib/rpc'
import { autorizacaoCancelada, pedeSenha, useAutorizacao, useSessao } from '@/lib/sessao'
import { Aviso, Botao, Campo, CampoSelecao, Chave, Icone, Tecla, cx, reais, useTamanho, useTeclas } from '@/ui'
import { deixarRecado } from '../H14/recado'
import { data } from '../H14/regras'
import { carregarBaixa, confirmarBaixa, numeroDoRecibo, simular, type DadosBaixa, type PedidoBaixa, type PedidoSimulacao } from './dados'
import { gravarMarca, lerMarca, limparMarca, type MarcaIncerta } from './marca'
import { Parcelas, type LinhaBaixa } from './Parcelas'
import {
  baixaApareceu,
  caminhoFicha,
  centavos,
  conferirFormas,
  contarRecibos,
  entraEm,
  esperas,
  fotografar,
  idsDaUrl,
  lerValor,
  novoUuid,
  pagamentosDaBaixa,
  reciboMaisNovo,
  resultadoIncerto,
  totalDispensado,
  type FormaBaixa,
  type LinhaForma,
} from './regras'

const ESPERA_SIMULACAO = 150
const CHAVE_DISPENSA = 'financeiro.dispensar_juros'
const CHAVE_DESCONTO = 'financeiro.desconto_baixa'
/** A função que o banco pediu (detalhe da recusa senha_supervisor / senha_administrador). */
const chaveDaRecusa = (e: unknown): string | null => (e instanceof Error ? ((e as { detalhe?: string }).detalhe ?? null) : null)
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
  // Depois de desfazer uma baixa errada (H16): a baixa certa leva o recibo desfeito, que o recibo novo substitui.
  const substitui = params.get('substitui')
  const [numeroSubstituido, setNumeroSubstituido] = useState<number | null>(null)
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
  const [versao, setVersao] = useState(0)
  const [sim, setSim] = useState<{ chave: string; versao: number; pedido: PedidoSimulacao; s: SimulacaoBaixa } | null>(null)
  const [erroSim, setErroSim] = useState<string | null>(null)
  const [confirmando, setConfirmando] = useState(false)
  // Falha ao gravar: incerto = a resposta não chegou e a baixa pode ter sido gravada.
  const [falha, setFalha] = useState<{ incerto: boolean; texto: string } | null>(null)
  // Depois de um erro incerto: a tela recarrega as parcelas antes de deixar confirmar de novo.
  const [releitura, setReleitura] = useState<'conferindo' | 'falhou' | null>(null)
  const [aviso, setAviso] = useState<{ tom: 'info' | 'aviso'; titulo: string; texto: string } | null>(null)
  const campoPago = useRef<HTMLInputElement>(null)
  const focou = useRef(false)
  // Uma chave por baixa aberta: a mesma em toda nova tentativa (p_uuid_local: o banco devolve o recibo já emitido). Só troca depois de recusa de regra.
  const chaveBaixa = useRef(novoUuid())
  // A marca da baixa que saiu sem resposta (também fica no navegador: ver marca.ts) e a trava de conferência em curso.
  const marcaAtiva = useRef<MarcaIncerta | null>(null)
  const conferindoAgora = useRef(false)
  const gravando = useRef(false)
  // A tela ainda está aberta? Se o operador saiu (Esc) enquanto a resposta ou a conferência voltava, não navega de novo.
  const montado = useRef(true)
  useEffect(() => {
    montado.current = true
    return () => {
      montado.current = false
    }
  }, [])

  const formasIniciais = useCallback((formas: FormaBaixa[]): LinhaForma[] => {
    if (formas.length === 0) return []
    const inicial = formas.find((f) => f.tipo === 'dinheiro') ?? formas[0]
    return [{ chave: novaChave(), formaId: inicial.id, texto: '', editado: false }]
  }, [])

  const aplicar = useCallback(
    (d: DadosBaixa) => {
      setDados(d)
      setLinhas((atual) => (atual.length > 0 ? atual : formasIniciais(d.formas)))
    },
    [formasIniciais],
  )

  // Parcelas, nome, data de hoje e formas. Baixa nova (outras parcelas na URL) = chave nova. Se o navegador guarda a
  // marca de uma baixa que saiu sem resposta (F5, outra aba, voltar à ficha), a tela confere o servidor antes de tudo.
  useEffect(() => {
    if (!substitui) return setNumeroSubstituido(null)
    let vivo = true
    void numeroDoRecibo(substitui).then((n) => vivo && setNumeroSubstituido(n))
    return () => {
      vivo = false
    }
  }, [substitui])

  useEffect(() => {
    if (!lojaId || !clienteId) return
    if (ids.length === 0) {
      setErro('Nenhuma parcela marcada. Volte à ficha do cliente e marque as parcelas')
      return
    }
    let vivo = true
    setErro(null)
    chaveBaixa.current = novoUuid()
    const marca = lerMarca(clienteId, ids)
    if (marca) {
      marcaAtiva.current = marca
      chaveBaixa.current = marca.chave
      setReleitura('conferindo')
      void conferir(marca)
      return
    }
    carregarBaixa(clienteId, lojaId, ids)
      .then((d) => vivo && aplicar(d))
      .catch((e) => vivo && setErro(textoErro(e)))
    return () => {
      vivo = false
    }
  }, [lojaId, clienteId, chaveIds, tentativa, aplicar]) // eslint-disable-line react-hooks/exhaustive-deps

  const desconto = descontoTexto.trim() === '' ? 0 : lerValor(descontoTexto)
  const pagoDigitado = pagoEditado ? (pagoTexto.trim() === '' ? null : lerValor(pagoTexto)) : undefined

  // O que o banco simula: sem valor pago, o total devido; com valor, a distribuição entre as parcelas.
  const pedido = useMemo<PedidoSimulacao | null>(() => {
    const abertas = dados?.parcelas.map((p) => p.titulo_id) ?? []
    if (abertas.length === 0 || desconto == null || pagoDigitado === null) return null
    return { tituloIds: abertas, ...(pagoDigitado !== undefined ? { valorPago: pagoDigitado } : {}), desconto, dispensar }
  }, [dados, desconto, pagoDigitado, dispensar])
  const chavePedido = pedido ? `${versao}:${JSON.stringify(pedido)}` : ''

  useEffect(() => {
    if (!pedido) return
    let vivo = true
    const t = setTimeout(() => {
      simular(pedido)
        .then((s) => {
          if (!vivo) return
          setSim({ chave: chavePedido, versao, pedido, s })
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
  // simAtual: a simulação é exatamente do que está na tela agora (valor pago, desconto, dispensa e parcelas).
  const simAtual = !!pedido && sim?.chave === chavePedido
  // valoresAtuais: os "Valores de hoje" não dependem do valor pago, então só mudam com desconto, dispensa e parcelas.
  const valoresAtuais =
    !!sim &&
    !!pedido &&
    sim.versao === versao &&
    sim.pedido.desconto === pedido.desconto &&
    sim.pedido.dispensar === pedido.dispensar &&
    sim.pedido.tituloIds.join(',') === pedido.tituloIds.join(',')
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
    releitura === null &&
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

  /**
   * Depois de um erro em que a resposta não chegou (ou ao reabrir a baixa com a marca guardada): lê o servidor, e só
   * libera o Confirmar se não achar a baixa. Lê duas vezes, com uma espera no meio: o servidor pode terminar a baixa
   * depois do 504 (trava de outro terminal).
   * Achou: vai para a ficha com o recado "A baixa foi gravada". Nunca deixa outra baixa pronta para o Enter.
   */
  async function conferir(marca: MarcaIncerta) {
    if (!lojaId || conferindoAgora.current) return
    conferindoAgora.current = true
    setReleitura('conferindo')
    setAviso(null)
    const achou = (d: DadosBaixa) => baixaApareceu(marca.parcelas, d.parcelas) || contarRecibos(d.recibos, marca.usuario) > marca.recibosAntes
    try {
      let d = await carregarBaixa(clienteId, lojaId, ids)
      if (!achou(d)) {
        await new Promise((r) => setTimeout(r, esperas.releitura))
        d = await carregarBaixa(clienteId, lojaId, ids)
      }
      if (achou(d)) {
        limparMarca(clienteId, ids)
        marcaAtiva.current = null
        const numero = contarRecibos(d.recibos, marca.usuario) > marca.recibosAntes ? reciboMaisNovo(d.recibos, marca.usuario) : null
        deixarRecado(clienteId, {
          tom: 'aviso',
          titulo: 'A baixa foi gravada',
          texto: `A resposta do servidor não chegou, mas a baixa está lá${numero != null ? ` (recibo ${numeroRecibo(numero)})` : ''}. Veja o recibo na aba Pagamentos e recibos`,
        })
        if (montado.current) sair()
        return
      }
      // Não achou, nem na segunda leitura: libera, com a mesma chave e sem prometer que não existe.
      limparMarca(clienteId, ids)
      marcaAtiva.current = null
      chaveBaixa.current = marca.chave
      aplicar(d)
      setSim(null)
      setErroSim(null)
      setVersao((v) => v + 1)
      setAviso({
        tom: 'aviso',
        titulo: 'Não encontrei a baixa',
        texto: 'Conferi as parcelas e os recibos duas vezes e não achei a baixa. Na dúvida, veja a aba Pagamentos e recibos da ficha antes de confirmar de novo',
      })
      setReleitura(null)
    } catch {
      setReleitura('falhou')
    } finally {
      conferindoAgora.current = false
    }
  }

  /**
   * Dispensar multa e juros e desconto acima do limite são duas ações, cada uma com a sua senha (e o seu token no banco):
   * quem não tem as duas funções digita a senha de um supervisor para cada uma. O banco recusa uma de cada vez, com a
   * chave da função no detalhe do erro; a tela guarda o token pela chave e repete até as senhas necessárias estarem
   * todas lá. Recusa repetida de uma chave que já tem token é erro de verdade e sobe. Os tokens ficam só na memória
   * desta chamada. Recusa de regra não grava nada, então a chave de idempotência é a mesma nas voltas.
   */
  async function gravarComSenhas(base: Omit<PedidoBaixa, 'tokenDispensa' | 'tokenDesconto'>, acao: string, motivo: string) {
    const tokens: Record<string, string> = {}
    for (let volta = 0; volta < 3; volta++) {
      let recusa: unknown = null
      try {
        return await aut.executar(acao, motivo, async (token) => {
          // O hook chama primeiro sem token e, depois da senha, com o token da função que o banco pediu.
          if (token) {
            const chave = chaveDaRecusa(recusa)
            if (chave) tokens[chave] = token
          }
          try {
            return await confirmarBaixa({ ...base, tokenDispensa: tokens[CHAVE_DISPENSA], tokenDesconto: tokens[CHAVE_DESCONTO] })
          } catch (e) {
            recusa = e
            throw e
          }
        })
      } catch (e) {
        const chave = pedeSenha(e) ? chaveDaRecusa(e) : null
        if (!chave || tokens[chave]) throw e
        // falta a senha de outra função: mais uma volta, já com o token que valeu
      }
    }
    throw new Error('Não foi possível reunir as senhas da baixa. Tente de novo')
  }

  async function confirmar() {
    if (!podeConfirmar || !dados || pago == null || desconto == null) return
    // Dois toques no mesmo instante não passam: o segundo só entra depois que o primeiro terminar.
    if (gravando.current) return
    gravando.current = true
    setConfirmando(true)
    setFalha(null)
    setAviso(null)
    const nome = dados.cliente.nome
    const antes = dados.parcelas
    const chave = chaveBaixa.current
    const tituloIds = antes.map((p) => p.titulo_id)
    // A marca vai antes do pedido: se a página sumir no meio (F5, aba fechada), a próxima abertura confere o servidor.
    const marca: MarcaIncerta = {
      chave,
      em: Date.now(),
      usuario: sessao?.usuario.nome ?? '',
      recibosAntes: contarRecibos(dados.recibos, sessao?.usuario.nome ?? ''),
      parcelas: fotografar(antes),
    }
    gravarMarca(clienteId, tituloIds, marca)
    marcaAtiva.current = marca
    const motivo = dispensar ? `Dar baixa de ${nome} dispensando multa e juros` : `Dar baixa de ${nome} com desconto de ${reais(desconto)}`
    try {
      const r = await gravarComSenhas(
        { tituloIds, valorPago: pago, desconto, dispensar, pagamentos: pagamentosDaBaixa(linhas, pago), chave, substituiReciboId: substitui },
        dispensar ? 'financeiro.dispensar_juros' : 'financeiro.desconto_baixa',
        motivo,
      )
      limparMarca(clienteId, tituloIds)
      marcaAtiva.current = null
      deixarRecado(clienteId, {
        tom: 'positivo',
        titulo: r.numero != null ? `Baixa feita. Recibo ${numeroRecibo(r.numero)}` : 'Baixa feita',
        texto: `${reais(pago)} recebidos de ${nome}. Para imprimir o recibo, abra a aba Pagamentos e recibos`,
      })
      if (montado.current) sair()
    } catch (e) {
      if (resultadoIncerto(e) && !autorizacaoCancelada(e)) {
        // A resposta pode ter se perdido com a baixa já gravada: a marca fica e a tela confere antes de deixar confirmar de novo.
        setFalha({ incerto: true, texto: textoErro(e) })
        void conferir(marca)
      } else {
        // Recusa de regra ou senha cancelada: nada foi gravado. A próxima tentativa é outra baixa.
        limparMarca(clienteId, tituloIds)
        marcaAtiva.current = null
        if (!autorizacaoCancelada(e)) {
          setFalha({ incerto: false, texto: textoErro(e) })
          chaveBaixa.current = novoUuid()
        }
      }
    } finally {
      gravando.current = false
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

  // A grade só mostra a simulação do que está na tela agora; no resto do tempo, "…".
  const linhasBaixa: LinhaBaixa[] = (dados?.parcelas ?? []).map((p) => ({ parcela: p, sim: simAtual ? (simulacao?.parcelas.find((x) => x.titulo_id === p.titulo_id) ?? null) : null }))
  const nome = dados?.cliente.nome ?? ''
  const siglaDa = (id: string) => sessao?.lojas.find((l) => l.id === id)?.sigla ?? 'outra loja'
  const dispensado = simulacao && valoresAtuais ? totalDispensado(simulacao) : 0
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
        {substitui && (
          <p className="text-celula font-medium text-tinta">
            Esta baixa substitui o recibo Nº {numeroSubstituido != null ? numeroRecibo(numeroSubstituido) : '…'} (desfeito)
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
      {falha && (
        <Aviso tom="erro" titulo={falha.incerto ? 'A resposta do servidor não chegou' : 'Não foi possível dar a baixa'}>
          {falha.texto}
          {falha.incerto && '. A baixa pode ter sido gravada: a tela confere as parcelas antes de deixar confirmar de novo'}
        </Aviso>
      )}
      {releitura === 'conferindo' && (
        <Aviso tom="info" titulo="Conferindo se a baixa foi gravada…">
          O Confirmar baixa volta quando a conferência terminar. Se a baixa estiver lá, você volta para a ficha
        </Aviso>
      )}
      {releitura === 'falhou' && (
        <Aviso
          tom="erro"
          titulo="Não consegui conferir se a baixa foi gravada"
          acao={
            <Botao tamanho="compacto" onClick={() => marcaAtiva.current && void conferir(marcaAtiva.current)}>
              Conferir de novo
            </Botao>
          }
        >
          Não confirme de novo antes de conferir. Se não der, volte à ficha e veja a aba Pagamentos e recibos
        </Aviso>
      )}
      {aviso && releitura === null && (
        <Aviso tom={aviso.tom} titulo={aviso.titulo}>
          {aviso.texto}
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
      {dados && dados.deOutraLoja > 0 && (
        <Aviso
          tom="aviso"
          titulo={`${dados.deOutraLoja === 1 ? 'Uma parcela marcada é' : `${dados.deOutraLoja} parcelas marcadas são`} da loja ${dados.outrasLojas.map(siglaDa).join(', ')}`}
        >
          A baixa vale só para a loja atual ({sessao?.loja.sigla}) e esta parcela ficou de fora. Troque de loja para dar baixa nela
        </Aviso>
      )}
      {dados && dados.parcelas.length === 0 && !erro && (
        <Aviso
          tom="aviso"
          titulo={dados.deOutraLoja > 0 ? 'As parcelas marcadas são de outra loja' : 'Estas parcelas já não estão em aberto'}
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
              <Linha rotulo="Valor das parcelas" valor={simulacao && valoresAtuais ? sem(simulacao.valor_parcelas) : '…'} />
              <Linha rotulo="Multa 2%" valor={simulacao && valoresAtuais ? sem(simulacao.multa) : '…'} />
              <Linha rotulo="Juros 1% ao mês, por dia" valor={simulacao && valoresAtuais ? sem(simulacao.juros) : '…'} />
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
                {simulacao && valoresAtuais ? reais(simulacao.total_devido) : '…'}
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
                      Entra em {forma ? forma.conta_nome || entraEm(forma.tipo) : '—'}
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
