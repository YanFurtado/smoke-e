// D07 · Formas de pagamento (F3). Cliente (F1), total, forma + valor + Ok, pagamentos lançados (removíveis),
// desconto e acréscimo (F8), pago, restante, troco e Finalizar. Forma sem troco não recebe mais que o restante.
// Esc com pagamentos pergunta "Sair do pagamento?" (Sim descarta pagamentos e desconto lançados aqui).
// Desconto acima do limite: o banco pede a senha do supervisor ao finalizar (D09, useAutorizacao) e a tela repete com o token.
// Crédito de troca da venda (D07b): primeira linha dos pagamentos, aplicada pelo banco antes de tudo.
// PRAZO (D08): ao escolher a forma, o painel da D08 (limite, parcelas, 1º vencimento) entra no lugar dos pagamentos lançados e
// "Lançar PRAZO" vira o botão do rodapé; o PRAZO lançado leva parcelas e 1º vencimento para o finalizar_venda (p_prazo). Cliente com
// parcela vencida: a senha do supervisor é pedida no painel e o token vai em p_token_prazo (se expirar, pede de novo ao finalizar).
// A janela é de UMA venda: com a venda trocada por baixo (tempo real), ela fecha em vez de pagar a outra. Se a resposta
// do finalizar se perde, a venda é relida: finalizada de verdade segue o caminho de sucesso (gaveta, cupom e aviso).
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useConfirmar, useSessaoCaixa } from '@/apps/caixa/_moldura'
import { abrirGavetaSeDinheiro } from '@/lib/dispositivos'
import { ErroRpc } from '@/lib/rpc'
import { autorizacaoCancelada, pedeSenha, useAutorizacao, useSessao } from '@/lib/sessao'
import { Aviso, Botao, Campo, CampoSelecao, Icone, Janela, Tecla, cx, reais, useTeclas } from '@/ui'
import { mostrarData, PainelPrazo, rotuloDasParcelas, usePrazo } from '@/apps/caixa/venda/D08'
import * as banco from './banco'
import type { FinalizarVenda } from './banco'
import {
  centavos,
  lerDesconto,
  lerDinheiro,
  recusaDoPagamento,
  resumir,
  textoValor,
  type FormaCaixa,
  type PagamentoLancado,
} from './calculo'

export interface VendaParaPagar {
  id: string
  /** Total da venda (itens, já com o preço do F10). */
  total: number
  creditoTroca: number
  cliente: { id: string; nome: string } | null
  /** Soma dos itens a preço de tabela e o que os itens já têm de desconto (F10): o % de desconto da venda sai daí. */
  subtotal?: number
  descontoItens?: number
}

/** O que o banco gravou ao finalizar (da resposta, ou relido da venda quando a resposta se perdeu). */
export interface VendaFinalizada extends FinalizarVenda {
  pagamentos: PagamentoLancado[]
  /** "A gaveta não abriu…": quem abriu mostra junto do aviso da venda. */
  avisoGaveta?: string
  /** A resposta do finalizar se perdeu e a venda foi conferida no banco. */
  recuperada?: boolean
}

export interface FormasPagamentoProps {
  aberta: boolean
  venda: VendaParaPagar
  aoFechar: () => void
  /** Venda finalizada no banco (número da loja, troco). Quem abriu imprime e volta para a venda seguinte. */
  aoFinalizar: (r: VendaFinalizada) => void
  /** true enquanto o finalizar está no ar (a janela pode fechar por baixo: quem abriu não deve sair da tela). */
  aoFinalizando?: (emAndamento: boolean) => void
  /** F1 dentro do pagamento: quem abriu mostra o D13 por cima. */
  aoIdentificarCliente: () => void
}

export function FormasPagamento({ aberta, ...props }: FormasPagamentoProps) {
  if (!aberta) return null
  return <PagamentoAberto {...props} />
}

/** Senhas que o finalizar_venda pede e o parâmetro que leva cada token (detail da recusa). */
const SENHAS_DA_FINALIZACAO: Record<string, { campo: 'desconto' | 'prazo'; motivo: string }> = {
  'venda.desconto_acima_limite': { campo: 'desconto', motivo: '' },
  'venda.prazo_cliente_vencido': { campo: 'prazo', motivo: 'Cliente com parcela vencida' },
}

/** Token do supervisor que o banco não aceita mais (venceu os 2 minutos, já foi usado ou não é deste pedido). */
const TOKEN_RECUSADO = ['token_expirado', 'token_usado', 'token_invalido']

/** Erro que não diz se o banco gravou (resposta perdida) ou diz que a venda já não está aberta. */
const RELER_A_VENDA = ['sem_conexao', 'erro_servidor', 'venda_nao_aberta', 'sessao_expirada']

function PagamentoAberto({ venda, aoFechar, aoFinalizar, aoFinalizando, aoIdentificarCliente }: Omit<FormasPagamentoProps, 'aberta'>) {
  const { loja } = useSessaoCaixa()
  const confirmar = useConfirmar()
  const [formas, setFormas] = useState<FormaCaixa[] | null>(null)
  const [formaId, setFormaId] = useState<string>('')
  const [valorTexto, setValorTexto] = useState('')
  const [pagamentos, setPagamentos] = useState<PagamentoLancado[]>([])
  const [desconto, setDesconto] = useState(0)
  const [acrescimo, setAcrescimo] = useState(0)
  const [erroValor, setErroValor] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [finalizando, setFinalizando] = useState(false)
  const [ajuste, setAjuste] = useState(false)
  const [sobraViraCredito, setSobraViraCredito] = useState(true)
  // a janela é desta venda; se as props passarem para outra, ela fecha (a D04 também fecha, com key)
  const [vendaId] = useState(venda.id)
  const campoValor = useRef<HTMLInputElement>(null)
  const seq = useRef(0)
  // trava síncrona do finalizar: dois Enter seguidos nunca mandam a mesma venda duas vezes
  const emVoo = useRef(false)
  // Fechou por baixo (venda trocada) com a janela da senha aberta: a promessa da senha nunca volta; avisa que não está mais no ar
  const naSenha = useRef(false)
  const avisarNoAr = useRef(aoFinalizando)
  avisarNoAr.current = aoFinalizando
  useEffect(
    () => () => {
      if (naSenha.current) avisarNoAr.current?.(false)
    },
    [],
  )
  const aut = useAutorizacao({
    lojaId: loja?.id,
    detalhe: desconto > 0 ? `Venda de ${reais(venda.total)} · desconto de ${reais(desconto)}` : `Venda de ${reais(venda.total)}`,
  })

  const r = useMemo(
    () => resumir({ total: venda.total, creditoTroca: venda.creditoTroca, desconto, acrescimo, pagamentos, sobraViraCredito }),
    [venda.total, venda.creditoTroca, desconto, acrescimo, pagamentos, sobraViraCredito],
  )
  const quitado = centavos(r.restante) === 0 && centavos(r.aPagar) >= 0
  const forma = formas?.find((f) => f.id === formaId) ?? null

  // PRAZO (D08): o painel entra enquanto falta pagar e a forma escolhida é PRAZO
  const { temPermissao } = useSessao()
  const prazoLancado = pagamentos.find((p) => p.tipo === 'prazo') ?? null
  const emPrazo = forma?.tipo === 'prazo' && !quitado
  const valorDigitado = lerDinheiro(valorTexto)
  // com o PRAZO aberto e nada lançado ainda, o painel da D08 basta (como na prévia): sem lista vazia nem resumo
  const soPainelDoPrazo = emPrazo && pagamentos.length === 0 && r.troca === 0 && desconto === 0 && acrescimo === 0
  const prazo = usePrazo({
    ativo: emPrazo && !prazoLancado,
    lojaId: loja?.id,
    cliente: venda.cliente,
    valor: valorDigitado,
    liberaVencido: temPermissao('venda.prazo_cliente_vencido'),
    // gravar(null) devolve a recusa e o hook pede a senha; com a senha, gravar(token) só entrega o token
    pedirSenha: () =>
      aut.executar('venda.prazo_cliente_vencido', 'Cliente com parcela vencida', async (token) => {
        if (!token) throw new ErroRpc('senha_supervisor', 'Esta função pede a senha do supervisor', 'venda.prazo_cliente_vencido')
        return token
      }),
  })

  // Formas da loja (de novo quando o cliente muda: Crédito do cliente só aparece com saldo).
  useEffect(() => {
    if (!loja) return
    let vivo = true
    banco
      .lerFormas(loja.id, venda.cliente?.id ?? null)
      .then((lista) => {
        if (!vivo) return
        setFormas(lista)
        setFormaId((atual) => (lista.some((f) => f.id === atual) ? atual : (lista.find((f) => f.tipo === 'dinheiro') ?? lista[0])?.id ?? ''))
      })
      .catch((e) => vivo && setErro(e instanceof Error ? e.message : 'Não foi possível carregar as formas de pagamento'))
    return () => {
      vivo = false
    }
  }, [loja, venda.cliente?.id])

  // Configurações › "sobra da troca vira crédito": desligada, a sobra vai para o troco (e não pede o cliente).
  useEffect(() => {
    if (!loja || venda.creditoTroca <= 0) return
    let vivo = true
    void banco.lerSobraViraCredito(loja.id).then((v) => vivo && setSobraViraCredito(v))
    return () => {
      vivo = false
    }
  }, [loja, venda.creditoTroca])

  useLayoutEffect(() => {
    if (venda.id !== vendaId) aoFechar()
  }, [venda.id, vendaId, aoFechar])

  // Trocou (ou tirou) o cliente no F1: o crédito do cliente e o PRAZO lançados eram de outro cliente (outro saldo, outro limite).
  const clienteAnterior = useRef(venda.cliente?.id ?? null)
  useLayoutEffect(() => {
    const atual = venda.cliente?.id ?? null
    if (atual === clienteAnterior.current) return
    clienteAnterior.current = atual
    const doCliente = (p: PagamentoLancado) => p.tipo === 'credito_cliente' || p.tipo === 'prazo'
    setPagamentos((ps) => (ps.some(doCliente) ? ps.filter((p) => !doCliente(p)) : ps))
  }, [venda.cliente?.id])

  // O valor sugerido é sempre o restante. Em useLayoutEffect (antes de qualquer outra tecla): num efeito comum, um Enter rápido
  // depois do desconto lançava o valor antigo e gerava troco que não existe.
  const [sugestao, setSugestao] = useState(0)
  useLayoutEffect(() => {
    setValorTexto(centavos(r.restante) > 0 ? textoValor(r.restante) : '')
    setSugestao((n) => n + 1)
  }, [r.restante])
  // com o foco no campo, o que o operador digitar substitui o valor sugerido
  useLayoutEffect(() => {
    if (campoValor.current && document.activeElement === campoValor.current) campoValor.current.select()
  }, [sugestao])

  // Enter antes de as formas carregarem: fica guardado e lança quando elas chegam (perdido, o operador acha que lançou).
  const enterGuardado = useRef(false)
  const lancar = async () => {
    if (!forma) {
      enterGuardado.current = formas === null
      return
    }
    enterGuardado.current = false
    const valor = lerDinheiro(valorTexto)
    const recusa = recusaDoPagamento(forma, valor, r, pagamentos)
    if (recusa) {
      setErroValor(recusa)
      return
    }
    // PRAZO (D08): um por venda, e só com o que o banco diria sim (cliente, limite, data); a senha do supervisor se pede na hora
    let dadosDoPrazo: PagamentoLancado['prazo']
    if (forma.tipo === 'prazo') {
      if (prazoLancado) return // o painel já diz "Só um pagamento PRAZO por venda"
      if (prazo.faltaSenha && !prazo.recusa) {
        if (!(await prazo.pedirSenhaDoSupervisor())) return
        requestAnimationFrame(() => campoValor.current?.focus())
        return // liberado: o operador confere as parcelas e lança
      }
      const dados = prazo.paraLancar()
      if (!dados) return // o motivo já está no painel
      dadosDoPrazo = dados
    }
    setErroValor(null)
    setErro(null)
    setPagamentos((ps) => [
      ...ps,
      {
        chave: `p${++seq.current}`,
        formaId: forma.id,
        nome: forma.nome,
        tipo: forma.tipo,
        aceitaTroco: forma.aceita_troco,
        valor: valor!,
        ...(dadosDoPrazo ? { prazo: dadosDoPrazo } : {}),
      },
    ])
    // o PRAZO lançado deixa a forma de volta em Dinheiro (o resto se paga em outra forma)
    if (forma.tipo === 'prazo') setFormaId((formas ?? []).find((f) => f.tipo === 'dinheiro')?.id ?? formaId)
    // na hora, nunca num quadro depois: no Chromium select() também dá foco e roubaria o foco do Sim/Não aberto logo em seguida
    campoValor.current?.focus()
  }

  useLayoutEffect(() => {
    if (!forma || !enterGuardado.current) return
    enterGuardado.current = false
    if (!quitado && forma.tipo === 'dinheiro') void lancar()
    // só quando as formas chegam: o valor é o que está no campo neste momento
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forma])

  const remover = (chave: string) => {
    setPagamentos((ps) => ps.filter((p) => p.chave !== chave))
    campoValor.current?.focus()
  }

  /** Gaveta pelos pagamentos gravados (e pelo troco: a sobra da troca somada ao troco sai da gaveta). Devolve o aviso se não abriu. */
  const abrirGaveta = async (gravados: { tipo: string; valor: number }[], troco: number): Promise<string | undefined> => {
    const lista = troco > 0 && !gravados.some((p) => p.tipo === 'dinheiro') ? [...gravados, { tipo: 'dinheiro', valor: troco }] : gravados
    try {
      const resultado = await abrirGavetaSeDinheiro(lista)
      return resultado === 'sem_suporte' ? 'A gaveta não abriu: esta saída de impressão não abre a gaveta' : undefined
    } catch (e) {
      const m = e instanceof Error ? e.message : ''
      return /^A gaveta não abriu/.test(m) ? m : `A gaveta não abriu${m ? `: ${m}` : ''}`
    }
  }

  /** 1ª tentativa sem token; a cada senha que o banco pedir (detail da recusa) abre a D09 e repete com o token do parâmetro certo. */
  const finalizarComSenhas = async () => {
    const tokens: { desconto?: string; prazo?: string } = {}
    // O supervisor já deu a senha no painel do PRAZO (D08): o token vai na 1ª tentativa. Se o banco não o aceitar mais
    // (passaram os 2 minutos), esquece e deixa o caminho abaixo pedir a senha de novo, uma vez.
    let tokenDoPainel = false
    if (prazoLancado && prazo.token) {
      tokens.prazo = prazo.token
      tokenDoPainel = true
    }
    for (let tentativa = 0; tentativa < 4; tentativa++) {
      try {
        return await banco.finalizar({
          vendaId,
          pagamentos: pagamentos.map((p) => ({ forma_id: p.formaId, valor: p.valor })),
          desconto,
          acrescimo,
          tokenDesconto: tokens.desconto,
          tokenPrazo: tokens.prazo,
          prazo: prazoLancado?.prazo ?? null,
        })
      } catch (e) {
        if (tokenDoPainel && e instanceof ErroRpc && TOKEN_RECUSADO.includes(e.codigo)) {
          tokenDoPainel = false
          tokens.prazo = undefined
          prazo.esquecerToken()
          continue
        }
        if (!pedeSenha(e)) throw e
        const chave = e.detalhe ?? 'venda.desconto_acima_limite'
        const regra = SENHAS_DA_FINALIZACAO[chave]
        if (!regra || tokens[regra.campo]) throw e // permissão que a tela não sabe repor, ou o token não valeu
        const motivo = regra.campo === 'desconto' ? (e.message.includes('%') ? e.message : motivoDoDesconto(desconto, venda)) : regra.motivo
        // gravar(null) devolve a mesma recusa e o hook pede a senha; com a senha, gravar(token) só entrega o token
        naSenha.current = true
        try {
          tokens[regra.campo] = await aut.executar(chave, motivo, async (token) => {
            if (!token) throw e
            return token
          })
        } finally {
          naSenha.current = false
        }
      }
    }
    throw new ErroRpc('senha_repetida', 'A autorização não foi aceita. Tente de novo')
  }

  /** O banco gravou: gaveta, e quem abriu imprime, avisa e passa para a venda seguinte. */
  const concluir = async (res: FinalizarVenda, gravados: { tipo: string; valor: number }[], lancados: PagamentoLancado[], recuperada = false) => {
    const avisoGaveta = await abrirGaveta(gravados, Number(res.troco))
    aoFinalizar({ ...res, pagamentos: lancados, avisoGaveta, recuperada })
    aoFinalizando?.(false)
  }

  const finalizar = async () => {
    if (!quitado || emVoo.current || finalizando || venda.id !== vendaId) return
    emVoo.current = true
    setFinalizando(true)
    aoFinalizando?.(true)
    setErro(null)
    try {
      const res = await finalizarComSenhas()
      await concluir(res, pagamentos.map((p) => ({ tipo: p.tipo, valor: p.valor })), pagamentos)
    } catch (e) {
      if (autorizacaoCancelada(e)) {
        // Esc na senha: volta ao pagamento, nada foi gravado
        emVoo.current = false
        setFinalizando(false)
        aoFinalizando?.(false)
        return
      }
      // Resposta perdida (rede) ou venda que já não está aberta: o banco pode ter finalizado mesmo assim. Relê antes de
      // mostrar erro, para não cobrar de novo (nem deixar a venda paga sem cupom).
      const talvezGravada = !(e instanceof ErroRpc) || RELER_A_VENDA.includes(e.codigo)
      const gravada = talvezGravada ? await banco.lerVenda(vendaId).catch(() => null) : null
      // (VendaDetalhe.situacao ainda não lista 'aguardando_autorizacao', da migração 0320: pedido de contrato)
      const situacao: string | undefined = gravada?.situacao
      if (gravada && (situacao === 'finalizada' || situacao === 'aguardando_autorizacao')) {
        const dinheiro = (gravada.pagamentos ?? []).filter((p) => p.ativo !== false)
        await concluir(
          {
            venda_id: gravada.id,
            tipo: gravada.tipo,
            numero: gravada.numero ?? 0,
            serie: gravada.serie,
            total: gravada.total,
            troco: gravada.troco,
            sobra_credito: 0,
            nfce_id: gravada.nfce?.id ?? null,
          },
          dinheiro.map((p) => ({ tipo: p.tipo, valor: p.valor })),
          dinheiro.map((p, i) => ({ chave: `g${i}`, formaId: p.forma_id, nome: p.forma, tipo: p.tipo, aceitaTroco: p.tipo === 'dinheiro', valor: p.valor })),
          true,
        )
        return
      }
      emVoo.current = false
      setFinalizando(false)
      aoFinalizando?.(false)
      setErro(e instanceof Error ? e.message : 'Não foi possível finalizar. Tente de novo')
    }
  }

  const sair = async () => {
    if (finalizando) return // com o finalizar no ar, sair deixaria o operador sem saber se a venda fechou
    if (pagamentos.length === 0 && desconto === 0 && acrescimo === 0) return aoFechar()
    if (await confirmar({ titulo: 'Sair do pagamento', pergunta: 'Sair do pagamento?', detalhe: 'Os pagamentos e o desconto lançados aqui serão descartados.' })) {
      aoFechar()
    }
  }

  return (
    <>
      <Janela
        aberta
        titulo="Formas de pagamento"
        aoFechar={() => void sair()}
        largura={760}
        focoInicial={campoValor}
        rodape={
          emPrazo && !prazoLancado ? (
            <Botao
              variante="principal"
              tecla="Enter"
              onClick={() => void lancar()}
              disabled={!!prazo.recusa || prazo.faltaSenha || prazo.senhaOcupada}
              className="max-tablet:w-full"
            >
              Lançar PRAZO
            </Botao>
          ) : (
            <Botao variante="principal" tecla="Enter" onClick={() => void finalizar()} disabled={!quitado || finalizando} className="max-tablet:w-full">
              {finalizando ? 'Finalizando' : 'Finalizar'}
            </Botao>
          )
        }
      >
        <div className="flex flex-col gap-5">
          <TeclasDoPagamento f1={aoIdentificarCliente} f8={() => setAjuste(true)} enter={() => void (emPrazo && !prazoLancado ? lancar() : finalizar())} />
          <div className="flex items-start justify-between gap-4 border-b border-linha pb-4">
            <div className="flex min-w-0 flex-col">
              <span className="text-celula text-secundario">Cliente</span>
              <button type="button" onClick={aoIdentificarCliente} className="mt-0.5 inline-flex items-center gap-2 text-left text-corpo">
                <span className="truncate">{venda.cliente?.nome ?? 'Consumidor não identificado'}</span>
                <Tecla>F1</Tecla>
              </button>
            </div>
            <div className="flex shrink-0 flex-col items-end">
              <span className="text-celula text-secundario">Total da venda</span>
              <output aria-label="Total da venda" className="numeros text-[24px] leading-8">
                {reais(venda.total)}
              </output>
            </div>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_88px] items-start gap-x-3 gap-y-3 tablet:grid-cols-[minmax(0,1fr)_200px_72px] tablet:gap-x-4">
            <CampoSelecao
              rotulo="Forma"
              value={formaId}
              onChange={(e) => {
                setFormaId(e.target.value)
                setErroValor(null)
              }}
              className="col-span-2 tablet:col-span-1"
            >
              {(formas ?? []).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.tipo === 'credito_cliente' ? `${f.nome} · saldo ${reais(f.saldo_cliente)}` : f.nome}
                </option>
              ))}
            </CampoSelecao>
            <Campo
              ref={campoValor}
              rotulo="Valor"
              mono
              inputMode="decimal"
              value={valorTexto}
              erro={erroValor ?? undefined}
              onChange={(e) => {
                setValorTexto(e.target.value)
                setErroValor(null)
                enterGuardado.current = false // mudou o valor depois do Enter: o operador confirma de novo
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                // só teclado: ↑ ↓ no valor trocam a forma, sem sair do campo
                if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && formas && formas.length > 1) {
                  e.preventDefault()
                  const i = formas.findIndex((f) => f.id === formaId)
                  const proxima = formas[(i + (e.key === 'ArrowDown' ? 1 : formas.length - 1)) % formas.length]
                  setFormaId(proxima.id)
                  setErroValor(null)
                  return
                }
                if (e.key !== 'Enter') return
                e.preventDefault()
                if (valorTexto.trim() && !quitado) void lancar()
                else void finalizar()
              }}
              onFocus={(e) => e.target.select()}
            />
            <Botao variante="escuro" onClick={() => void lancar()} className="mt-6 h-10" disabled={!forma || quitado}>
              Ok
            </Botao>
          </div>

          {emPrazo && (
            <PainelPrazo
              uso={prazo}
              cliente={venda.cliente}
              valor={valorDigitado}
              aoIdentificarCliente={aoIdentificarCliente}
              aoLancar={() => void lancar()}
              jaLancado={!!prazoLancado}
            />
          )}

          {!soPainelDoPrazo && (
            <section aria-label="Pagamentos lançados" className="flex flex-col gap-2">
              <span className="text-celula text-secundario">Pagamentos lançados</span>
              {pagamentos.length === 0 && r.troca === 0 ? (
                <p className="text-celula text-apagado">Nenhum pagamento lançado</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {r.troca > 0 && (
                    <li className="flex min-h-10 items-center justify-between rounded-controle bg-positivo/10 px-3 py-1.5">
                      <span className="flex flex-col">
                        <span className="text-corpo">Crédito de troca</span>
                        <span className="font-mono text-meta text-secundario">Desta venda · abatido primeiro</span>
                      </span>
                      <span className="font-mono text-corpo">{reais(r.troca, { simbolo: false })}</span>
                    </li>
                  )}
                  {pagamentos.map((p) => (
                    <li key={p.chave} className="flex min-h-10 items-center justify-between rounded-controle bg-campo py-1 pl-3 pr-1.5">
                      <span className="flex flex-col">
                        <span className="text-corpo">{p.nome}</span>
                        {p.prazo && (
                          <span className="font-mono text-meta text-secundario">
                            {rotuloDasParcelas(p.prazo.parcelas)} · 1º vencimento {mostrarData(p.prazo.primeiroVencimento)}
                          </span>
                        )}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="font-mono text-corpo">{reais(p.valor, { simbolo: false })}</span>
                        <button
                          type="button"
                          aria-label={`Remover ${p.nome} ${reais(p.valor)}`}
                          onClick={() => remover(p.chave)}
                          className="inline-flex size-8 items-center justify-center rounded-controle text-secundario hover:bg-selecao"
                        >
                          <Icone nome="fechar" />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {!soPainelDoPrazo && (
            <dl aria-label="Resumo do pagamento" className="ml-auto grid w-full grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 text-celula tablet:w-[320px]">
              <Linha
                rotulo={
                  <button type="button" onClick={() => setAjuste(true)} className="inline-flex min-h-8 items-center gap-1.5 text-left underline-offset-2 hover:underline">
                    Desconto <Tecla>F8</Tecla>
                  </button>
                }
                valor={desconto ? `− ${textoValor(desconto)}` : '0,00'}
              />
              <Linha
                rotulo={
                  <button type="button" onClick={() => setAjuste(true)} className="inline-flex min-h-8 items-center text-left underline-offset-2 hover:underline">
                    Acréscimo
                  </button>
                }
                valor={textoValor(acrescimo)}
              />
              <Linha rotulo="Pago" valor={textoValor(r.pago)} />
              <Linha rotulo="Restante" valor={textoValor(r.restante)} />
              <Linha rotulo="Troco" valor={textoValor(r.troco)} tom={r.troco > 0 ? 'text-positivo' : undefined} />
              {r.sobra > 0 && <Linha rotulo="Sobra da troca → crédito" valor={textoValor(r.sobra)} tom="text-positivo" />}
            </dl>
          )}

          {r.sobra > 0 && !venda.cliente && (
            <Aviso tom="info" titulo="A sobra da troca vira crédito do cliente">
              Identifique o cliente (F1) antes de finalizar.
            </Aviso>
          )}

          {erro && <Aviso tom="erro" titulo={erro} />}
        </div>
      </Janela>

      <AjusteDescontoAcrescimo
        aberta={ajuste}
        total={venda.total}
        desconto={desconto}
        acrescimo={acrescimo}
        aoFechar={() => setAjuste(false)}
        aoAplicar={(d, a) => {
          setDesconto(d)
          setAcrescimo(a)
          enterGuardado.current = false
          setPagamentos([]) // o restante mudou: os pagamentos são lançados de novo
          setAjuste(false)
        }}
      />

      {aut.janela}
    </>
  )
}

const pct = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })

function motivoDoDesconto(desconto: number, v: VendaParaPagar): string {
  const bruto = centavos(v.subtotal ?? v.total)
  if (bruto <= 0) return 'Desconto acima do limite sem senha'
  return `Desconto de ${pct(((centavos(desconto) + centavos(v.descontoItens ?? 0)) / bruto) * 100)}% acima do limite sem senha`
}

/** Dentro da janela (camada dela): F1 cliente, F8 desconto/acréscimo, Enter fora de campo finaliza. */
function TeclasDoPagamento({ f1, f8, enter }: { f1: () => void; f8: () => void; enter: () => void }) {
  useTeclas({ F1: f1, F8: f8, Enter: enter })
  return null
}

function Linha({ rotulo, valor, tom }: { rotulo: ReactNode; valor: string; tom?: string }) {
  return (
    <>
      <dt className="text-secundario">{rotulo}</dt>
      <dd className={cx('text-right font-mono', tom)}>{valor}</dd>
    </>
  )
}

/** F8 dentro do pagamento: desconto (R$ ou %) e acréscimo. Mudar o desconto refaz os pagamentos. */
function AjusteDescontoAcrescimo({
  aberta,
  total,
  desconto,
  acrescimo,
  aoFechar,
  aoAplicar,
}: {
  aberta: boolean
  total: number
  desconto: number
  acrescimo: number
  aoFechar: () => void
  aoAplicar: (desconto: number, acrescimo: number) => void
}) {
  const [d, setD] = useState('')
  const [a, setA] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const campo = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!aberta) return
    setD(desconto ? textoValor(desconto) : '')
    setA(acrescimo ? textoValor(acrescimo) : '')
    setErro(null)
  }, [aberta, desconto, acrescimo])

  const aplicar = () => {
    const vd = lerDesconto(d, total)
    const va = a.trim() ? lerDinheiro(a) : 0
    if (vd == null || va == null) return setErro('Valor inválido')
    if (centavos(vd) > centavos(total)) return setErro('O desconto não pode passar do total')
    aoAplicar(vd, va)
  }

  return (
    <Janela
      aberta={aberta}
      titulo="Desconto e acréscimo"
      aoFechar={aoFechar}
      largura={400}
      focoInicial={campo}
      rodape={
        <>
          <Botao onClick={aoFechar}>Voltar</Botao>
          <Botao variante="escuro" tecla="Enter" onClick={aplicar}>
            Aplicar
          </Botao>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          aplicar()
        }}
      >
        <Campo ref={campo} rotulo="Desconto" mono value={d} onChange={(e) => setD(e.target.value)} ajuda="Em reais ou em % (ex.: 5%)" />
        <Campo rotulo="Acréscimo" mono value={a} onChange={(e) => setA(e.target.value)} />
        {erro && <Aviso tom="erro" titulo={erro} />}
        <button type="submit" hidden />
      </form>
    </Janela>
  )
}
