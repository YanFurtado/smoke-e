// D07 · Formas de pagamento (F3). Cliente (F1), total, forma + valor + Ok, pagamentos lançados (removíveis),
// desconto e acréscimo (F8), pago, restante, troco e Finalizar. Forma sem troco não recebe mais que o restante.
// Esc com pagamentos pergunta "Sair do pagamento?" (Sim descarta pagamentos e desconto lançados aqui).
// Desconto acima do limite: o banco pede a senha do supervisor ao finalizar (D09) e a tela repete com o token.
// Crédito de troca da venda (D07b): primeira linha dos pagamentos, aplicada pelo banco antes de tudo.
// PRAZO (D08) chega depois: a forma aparece e avisa.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useConfirmar, useSessaoCaixa } from '@/apps/caixa/_moldura'
import { abrirGavetaSeDinheiro } from '@/lib/dispositivos'
import { ErroRpc } from '@/lib/rpc'
import { Aviso, Botao, Campo, CampoSelecao, Icone, Janela, SenhaSupervisor, Tecla, cx, reais, useTeclas, type Autorizador } from '@/ui'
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

export interface FormasPagamentoProps {
  aberta: boolean
  venda: VendaParaPagar
  aoFechar: () => void
  /** Venda finalizada no banco (número da loja, troco). Quem abriu imprime e volta para a venda seguinte. */
  aoFinalizar: (r: FinalizarVenda & { pagamentos: PagamentoLancado[] }) => void
  /** F1 dentro do pagamento: quem abriu mostra o D13 por cima. */
  aoIdentificarCliente: () => void
}

export function FormasPagamento({ aberta, ...props }: FormasPagamentoProps) {
  if (!aberta) return null
  return <PagamentoAberto {...props} />
}

const EM_BREVE: Record<string, string> = {
  prazo: 'Venda a prazo chega na próxima etapa (D08)',
}

interface PedidoSenha {
  acao: string
  motivo: string
  autorizadores: Autorizador[]
  erro?: string
  aguardando?: boolean
}

function PagamentoAberto({ venda, aoFechar, aoFinalizar, aoIdentificarCliente }: Omit<FormasPagamentoProps, 'aberta'>) {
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
  const [senha, setSenha] = useState<PedidoSenha | null>(null)
  const [ajuste, setAjuste] = useState(false)
  const campoValor = useRef<HTMLInputElement>(null)
  const seq = useRef(0)

  const r = useMemo(
    () => resumir({ total: venda.total, creditoTroca: venda.creditoTroca, desconto, acrescimo, pagamentos }),
    [venda.total, venda.creditoTroca, desconto, acrescimo, pagamentos],
  )
  const quitado = centavos(r.restante) === 0 && centavos(r.aPagar) >= 0
  const forma = formas?.find((f) => f.id === formaId) ?? null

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

  // Trocou (ou tirou) o cliente no F1: o crédito do cliente lançado era de outro saldo.
  const clienteAnterior = useRef(venda.cliente?.id ?? null)
  useEffect(() => {
    const atual = venda.cliente?.id ?? null
    if (atual === clienteAnterior.current) return
    clienteAnterior.current = atual
    setPagamentos((ps) => (ps.some((p) => p.tipo === 'credito_cliente') ? ps.filter((p) => p.tipo !== 'credito_cliente') : ps))
  }, [venda.cliente?.id])

  // O valor sugerido é sempre o restante.
  useEffect(() => {
    setValorTexto(centavos(r.restante) > 0 ? textoValor(r.restante) : '')
    // com o foco no campo, o que o operador digitar substitui o valor sugerido
    const quadro = requestAnimationFrame(() => {
      if (campoValor.current && document.activeElement === campoValor.current) campoValor.current.select()
    })
    return () => cancelAnimationFrame(quadro)
  }, [r.restante])

  const lancar = () => {
    if (!forma) return
    if (EM_BREVE[forma.tipo]) {
      setErroValor(EM_BREVE[forma.tipo])
      return
    }
    const valor = lerDinheiro(valorTexto)
    const recusa = recusaDoPagamento(forma, valor, r, pagamentos)
    if (recusa) {
      setErroValor(recusa)
      return
    }
    setErroValor(null)
    setErro(null)
    setPagamentos((ps) => [
      ...ps,
      { chave: `p${++seq.current}`, formaId: forma.id, nome: forma.nome, tipo: forma.tipo, aceitaTroco: forma.aceita_troco, valor: valor! },
    ])
    requestAnimationFrame(() => campoValor.current?.select())
  }

  const remover = (chave: string) => {
    setPagamentos((ps) => ps.filter((p) => p.chave !== chave))
    requestAnimationFrame(() => campoValor.current?.focus())
  }

  const finalizar = async (tokenDesconto?: string) => {
    if (!quitado || finalizando) return
    setFinalizando(true)
    setErro(null)
    try {
      const res = await banco.finalizar({
        vendaId: venda.id,
        pagamentos: pagamentos.map((p) => ({ forma_id: p.formaId, valor: p.valor })),
        desconto,
        acrescimo,
        tokenDesconto,
      })
      // gaveta só com dinheiro, logo que o banco confirma (imprimindo ou não)
      void abrirGavetaSeDinheiro(pagamentos.map((p) => ({ tipo: p.tipo, valor: p.valor }))).catch(() => {})
      setSenha(null)
      aoFinalizar({ ...res, pagamentos })
    } catch (e) {
      setFinalizando(false)
      if (e instanceof ErroRpc && (e.codigo === 'senha_supervisor' || e.codigo === 'senha_administrador')) {
        const acao = e.detalhe ?? 'venda.desconto_acima_limite'
        // quem já tem a permissão e passou do limite do perfil recebe o motivo pronto do banco (com %)
        const motivo = e.message.includes('%') ? e.message : motivoDoDesconto(desconto, venda)
        // a janela só abre com quem autoriza já na lista: o foco cai direto na senha
        const lista = await banco.quemAutoriza(acao, loja?.id ?? null).catch(() => [])
        setSenha({ acao, motivo, autorizadores: lista, aguardando: false })
        return
      }
      setSenha(null)
      setErro(e instanceof Error ? e.message : 'Não foi possível finalizar. Tente de novo')
    }
  }

  const autorizarDesconto = async (usuario: string, senhaDigitada: string) => {
    if (!senha) return
    setSenha({ ...senha, aguardando: true, erro: undefined })
    try {
      const token = await banco.pedirToken(senha.acao, usuario, senhaDigitada, senha.motivo)
      await finalizar(token)
    } catch (e) {
      setSenha((s) => s && { ...s, aguardando: false, erro: e instanceof Error ? e.message : 'Senha incorreta' })
    }
  }

  const sair = async () => {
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
          <Botao variante="principal" tecla="Enter" onClick={() => void finalizar()} disabled={!quitado || finalizando} className="max-tablet:w-full">
            {finalizando ? 'Finalizando' : 'Finalizar'}
          </Botao>
        }
      >
        <div className="flex flex-col gap-5">
          <TeclasDoPagamento f1={aoIdentificarCliente} f8={() => setAjuste(true)} enter={() => void finalizar()} />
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
                if (valorTexto.trim() && !quitado) lancar()
                else void finalizar()
              }}
              onFocus={(e) => e.target.select()}
            />
            <Botao variante="escuro" onClick={lancar} className="mt-6 h-10" disabled={!forma || quitado}>
              Ok
            </Botao>
          </div>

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
                  <li key={p.chave} className="flex h-10 items-center justify-between rounded-controle bg-campo pl-3 pr-1.5">
                    <span className="text-corpo">{p.nome}</span>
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
          setPagamentos([]) // o restante mudou: os pagamentos são lançados de novo
          setAjuste(false)
        }}
      />

      <SenhaSupervisor
        aberta={!!senha}
        motivo={senha?.motivo ?? ''}
        detalhe={desconto > 0 ? `Venda de ${reais(venda.total)} · desconto de ${reais(desconto)}` : `Venda de ${reais(venda.total)}`}
        autorizadores={senha?.autorizadores}
        erro={senha?.erro}
        aguardando={senha?.aguardando}
        aoCancelar={() => setSenha(null)}
        aoConfirmar={(u, s) => void autorizarDesconto(u, s)}
      />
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
