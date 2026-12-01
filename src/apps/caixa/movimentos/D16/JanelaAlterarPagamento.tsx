// D16 · Alterar forma de pagamento (DAV finalizado, caixa aberto): as formas novas precisam somar o mesmo total;
// crédito do cliente e PRAZO ficam como estão. Pede a senha do supervisor (venda.alterar_pagamento) e o banco
// registra quem alterou e quem autorizou. Quem já tem a permissão altera direto.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Aviso, Botao, Campo, CampoSelecao, cx, Janela, reais } from '@/ui'
import { ErroRpc } from '@/lib/rpc'
import { filtrarValor, formatarValor, lerValor } from '../D01/formato'
import { alterarPagamento, lerDetalhe, lerFormas, type FormaDoCaixa, type VendaDetalhe } from './banco'
import { Passos } from './Passos'
import { pagamentosQueMudam } from './regras'
import { CamposSupervisor, useSupervisor } from './supervisor'
import type { PropsJanelaVenda } from './tipos'

export const PERMISSAO_ALTERAR_PAGAMENTO = 'venda.alterar_pagamento'
const arredondar = (n: number) => Math.round(n * 100) / 100
const numero6 = (n: number | null) => String(n ?? 0).padStart(6, '0')
const dinheiro = (n: number) => reais(n).replace(/\u00a0/g, ' ')
const mensagem = (e: unknown) => (e instanceof ErroRpc || e instanceof Error ? e.message : 'Erro no servidor. Tente de novo')

/** O que o banco confere (alterar_forma_pagamento): soma das formas novas = total já pago nas formas que mudam; só passa do total até o troco. */
export function conferirSoma(alvo: number, soma: number, troco: number): string | null {
  if (soma < alvo || soma - alvo > troco) return `As formas novas precisam somar o mesmo total (${dinheiro(alvo)})`
  return null
}

export function JanelaAlterarPagamento({ aberta, ...p }: PropsJanelaVenda) {
  if (!aberta) return null
  return <Aberta {...p} />
}

function Aberta({ vendaId, aoFechar, aoConcluir }: Omit<PropsJanelaVenda, 'aberta'>) {
  const idForm = useId()
  const sup = useSupervisor(PERMISSAO_ALTERAR_PAGAMENTO)
  const campoSenha = useRef<HTMLInputElement>(null)
  // Trava síncrona contra duplo envio (o estado `enviando` só vale no próximo render).
  const emVoo = useRef(false)
  const [venda, setVenda] = useState<VendaDetalhe | null>(null)
  const [formas, setFormas] = useState<FormaDoCaixa[]>([])
  const [valores, setValores] = useState<Record<string, string>>({})
  // Parcelas da forma nova (cartão de crédito): começam como estavam na venda, ou 1.
  const [parcelas, setParcelas] = useState<Record<string, number>>({})
  const [passo, setPasso] = useState<1 | 2>(1)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    let vivo = true
    lerDetalhe(vendaId)
      .then(async (v) => {
        const f = await lerFormas(v.loja_id)
        if (!vivo) return
        setVenda(v)
        setFormas(f)
        const atuais: Record<string, number> = {}
        const quantas: Record<string, number> = {}
        for (const pg of pagamentosQueMudam(v.pagamentos)) {
          atuais[pg.forma_id] = arredondar((atuais[pg.forma_id] ?? 0) + pg.valor)
          quantas[pg.forma_id] = pg.parcelas || 1
        }
        setValores(Object.fromEntries(Object.entries(atuais).map(([id, n]) => [id, formatarValor(n)])))
        setParcelas(quantas)
      })
      .catch((e) => vivo && setErro(mensagem(e)))
    return () => {
      vivo = false
    }
  }, [vendaId])

  const fixos = venda?.pagamentos.filter((x) => x.ativo && (x.tipo === 'prazo' || x.tipo === 'credito_cliente')) ?? []
  const atuais = venda ? pagamentosQueMudam(venda.pagamentos) : []
  // Venda toda a prazo ou em crédito do cliente: não há forma para trocar.
  const semForma = !!venda && atuais.length === 0
  const alvo = venda ? arredondar(atuais.reduce((s, x) => s + x.valor, 0) - venda.troco) : 0
  const lidos = formas.map((f) => ({ forma: f, valor: lerValor(valores[f.id] ?? '') ?? 0 }))
  const soma = arredondar(lidos.reduce((s, x) => s + x.valor, 0))
  const trocoMax = arredondar(lidos.filter((x) => x.forma.aceitaTroco).reduce((s, x) => s + x.valor, 0))
  const problema = venda ? conferirSoma(alvo, soma, trocoMax) : null
  const diferenca = arredondar(soma - alvo)
  const finalizado = venda?.situacao === 'finalizada'
  const numero = numero6(venda?.numero ?? null)

  async function executar() {
    if (emVoo.current || !venda || enviando || semForma) return
    emVoo.current = true
    setErro(null)
    setEnviando(true)
    try {
      const r = await sup.conferir(`Alterar forma de pagamento do DAV ${numero}`)
      if (!r.ok) return
      const pagamentos = lidos
        .filter((x) => x.valor > 0)
        .map((x) => ({ forma_id: x.forma.id, valor: x.valor, parcelas: x.forma.permiteParcelar ? Math.min(parcelas[x.forma.id] ?? 1, x.forma.maxParcelas) : 1 }))
      await alterarPagamento(vendaId, pagamentos, r.token)
      aoConcluir?.(`Forma de pagamento do DAV ${numero} alterada`)
      aoFechar()
    } catch (e) {
      if (e instanceof ErroRpc && (e.codigo === 'senha_supervisor' || e.codigo === 'senha_administrador')) {
        sup.exigir()
        setPasso(2)
        setErro('Esta função pede a senha do supervisor')
      } else {
        setErro(mensagem(e))
      }
    } finally {
      emVoo.current = false
      setEnviando(false)
    }
  }

  function enviar(e: FormEvent) {
    e.preventDefault()
    if (passo === 1) {
      if (problema) {
        setErro(problema)
        return
      }
      setErro(null)
      if (sup.pede) {
        setPasso(2)
        requestAnimationFrame(() => campoSenha.current?.focus())
        return
      }
    }
    void executar()
  }

  return (
    <Janela
      aberta
      titulo={passo === 1 ? 'Alterar forma de pagamento' : 'Senha do supervisor'}
      aoFechar={() => (passo === 2 ? setPasso(1) : aoFechar())}
      largura={560}
      rodape={
        <>
          {sup.pede && <Passos passos={['Formas', 'Senha do supervisor']} atual={passo} />}
          <Botao type="submit" form={idForm} variante="principal" tecla="Enter" disabled={!venda || !finalizado || semForma || enviando}>
            {passo === 2 ? (enviando ? 'Autorizando' : 'Autorizar') : sup.pede ? 'Continuar' : enviando ? 'Alterando' : 'Alterar forma'}
          </Botao>
        </>
      }
    >
      <form id={idForm} onSubmit={enviar} noValidate className="flex flex-col gap-4">
        {erro && <Aviso tom="erro" titulo={erro} />}
        {venda && !finalizado && <Aviso tom="erro" titulo="Só DAV finalizado">Este DAV está {venda.situacao === 'cancelada' ? 'cancelado' : 'fora de finalizado'}.</Aviso>}
        {semForma && finalizado && (
          <Aviso tom="aviso" titulo="Nada para trocar neste DAV">
            A venda foi toda paga a prazo ou em crédito do cliente, e essas formas ficam como estão.
          </Aviso>
        )}
        {passo === 1 ? (
          <>
            <div className="flex items-baseline justify-between gap-3 border-b border-linha pb-3">
              <span className="min-w-0 truncate text-celula text-secundario">
                <span className="font-mono text-tinta">DAV {numero}</span> · {venda?.cliente?.nome ?? 'Cliente não identificado'}
              </span>
              <span className="text-celula text-secundario">
                Total a distribuir <span className="ml-1 font-mono text-janela text-tinta">{reais(alvo)}</span>
              </span>
            </div>
            <div className="grid gap-3 tablet:grid-cols-2">
              {!semForma &&
                formas.map((f) => {
                  const valorForma = lidos.find((x) => x.forma.id === f.id)?.valor ?? 0
                  const pergunta = f.permiteParcelar && f.maxParcelas > 1 && valorForma > 0
                  return (
                    <div key={f.id} className="flex min-w-0 flex-col gap-2">
                      <Campo
                        rotulo={f.nome}
                        mono
                        inputMode="decimal"
                        autoComplete="off"
                        disabled={!finalizado}
                        value={valores[f.id] ?? ''}
                        onChange={(e) => {
                          setValores((x) => ({ ...x, [f.id]: filtrarValor(e.target.value) }))
                          setErro(null)
                        }}
                        onBlur={() => {
                          const n = lerValor(valores[f.id] ?? '')
                          if (n != null) setValores((x) => ({ ...x, [f.id]: formatarValor(n) }))
                        }}
                      />
                      {pergunta && (
                        <CampoSelecao
                          rotulo={`Parcelas no ${f.nome}`}
                          value={String(Math.min(parcelas[f.id] ?? 1, f.maxParcelas))}
                          onChange={(e) => setParcelas((x) => ({ ...x, [f.id]: Number(e.target.value) }))}
                        >
                          {Array.from({ length: f.maxParcelas }, (_, i) => i + 1).map((n) => (
                            <option key={n} value={n}>
                              {n === 1 ? 'À vista (1x)' : `${n}x de ${dinheiro(arredondar(valorForma / n))}`}
                            </option>
                          ))}
                        </CampoSelecao>
                      )}
                    </div>
                  )
                })}
            </div>
            {!semForma && (
              <div className={cx('flex items-center justify-between rounded-controle px-3 py-2 text-celula', problema ? 'bg-erro/5 text-erro' : 'bg-campo text-secundario')}>
                <span>{problema ? (soma < alvo ? 'Falta' : 'Passa do total') : diferenca > 0 ? 'Troco' : 'Confere com o total'}</span>
                <span className="font-mono">{problema ? reais(Math.abs(diferenca)) : diferenca > 0 ? reais(diferenca) : reais(soma)}</span>
              </div>
            )}
            {fixos.length > 0 && (
              <p className="text-meta text-apagado">
                {fixos.map((x) => `${x.forma} ${reais(x.valor)}`).join(' e ')} ficam como estão.
              </p>
            )}
          </>
        ) : (
          <>
            <Aviso tom="aviso" titulo={`Alterar forma de pagamento do DAV ${numero}`}>
              {lidos.filter((x) => x.valor > 0).map((x) => `${x.forma.nome} ${reais(x.valor)}`).join(' · ')}
            </Aviso>
            <CamposSupervisor s={sup} campoSenha={campoSenha} />
          </>
        )}
      </form>
    </Janela>
  )
}
