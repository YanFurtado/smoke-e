/*
  Pagar uma conta a pagar (O03): escolhe de qual conta da loja sai o dinheiro (Caixa, Pix, Banco) e quanto (o que falta,
  ou parte). A RPC pagar_conta grava o pagamento na data do servidor e recusa valor maior que o que falta.
*/
import { useEffect, useRef, useState } from 'react'
import { pagarConta, type DonosFinanceiro } from '@/lib/rpc'
import { Botao, Janela, reais } from '@/ui'
import { BotaoLoja, CampoLoja } from '@/ui/loja'
import { contasDaLoja, type ContaFinanceira } from '../_comum/dados'
import { dataCompleta } from '../_comum/formato'
import { SelecaoLoja } from '../_comum/pecas'
import { mensagemDoErro } from '../_comum/useDados'
import { dinheiroParaCampo, lerDinheiro } from './demonstrativo'

export type ContaAPagar = DonosFinanceiro['a_pagar'][number]

interface Props {
  conta: ContaAPagar
  /** id da loja da conta (a RPC de leitura devolve só o código). */
  lojaId: string | null
  aoFechar: () => void
  aoPagar: (conta: ContaAPagar, valor: number) => void
}

export function PagarConta({ conta, lojaId, aoFechar, aoPagar }: Props) {
  const falta = Number(conta.valor)
  const [contas, setContas] = useState<ContaFinanceira[] | null>(null)
  const [origem, setOrigem] = useState('')
  const [valor, setValor] = useState(dinheiroParaCampo(falta))
  const [erro, setErro] = useState<string | null>(null)
  const [gravando, setGravando] = useState(false)
  const campo = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let vivo = true
    if (!lojaId) {
      setContas([])
      return
    }
    contasDaLoja(lojaId).then(
      (l) => {
        if (!vivo) return
        setContas(l)
        setOrigem((atual) => atual || l[0]?.id || '')
      },
      (e) => {
        if (!vivo) return
        setContas([])
        setErro(mensagemDoErro(e))
      },
    )
    return () => {
      vivo = false
    }
  }, [lojaId])

  async function confirmar() {
    if (gravando) return
    const v = lerDinheiro(valor)
    if (!v) return setErro('Informe um valor maior que zero')
    if (v > falta) return setErro(`O valor passa do que falta pagar (${reais(falta)})`)
    if (!origem) return setErro('Escolha de qual conta sai o dinheiro')
    setGravando(true)
    setErro(null)
    try {
      await pagarConta({ p_conta_pagar_id: conta.id, p_conta_id: origem, p_valor: v })
      aoPagar(conta, v)
    } catch (e) {
      setErro(mensagemDoErro(e))
      setGravando(false)
    }
  }

  return (
    <Janela
      aberta
      titulo="Pagar conta"
      aoFechar={aoFechar}
      largura={460}
      focoInicial={campo}
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <BotaoLoja variante="verde" disabled={gravando || contas === null} onClick={confirmar}>
            {gravando ? 'Pagando' : 'Pagar'}
          </BotaoLoja>
        </>
      }
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void confirmar()
        }}
        className="grid gap-4 text-[14px]"
      >
        <p>
          <b className="block text-[15px] font-semibold">{conta.descricao}</b>
          <span className="text-loja-secundario">
            {conta.categoria} · Loja {conta.loja} · vence {dataCompleta(conta.vencimento)} · falta {reais(falta)}
          </span>
        </p>
        <SelecaoLoja
          visivel
          rotulo="Sai de qual conta"
          valor={origem}
          desativado={gravando}
          aoMudar={setOrigem}
          opcoes={contas === null ? [{ valor: '', rotulo: 'Carregando…' }] : contas.length ? contas.map((c) => ({ valor: c.id, rotulo: c.nome })) : [{ valor: '', rotulo: 'Nenhuma conta ativa' }]}
        />
        <CampoLoja
          ref={campo}
          rotulo="Valor a pagar (R$)"
          inputMode="decimal"
          value={valor}
          disabled={gravando}
          erro={erro ?? undefined}
          ajuda={erro ? undefined : 'Pode pagar só uma parte: o resto continua em aberto.'}
          onChange={(e) => {
            setValor(e.target.value)
            setErro(null)
          }}
        />
        <button type="submit" hidden />
      </form>
    </Janela>
  )
}
