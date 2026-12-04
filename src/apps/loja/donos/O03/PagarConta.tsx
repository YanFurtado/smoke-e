/*
  Pagar uma conta a pagar (O03): escolhe de qual conta da loja sai o dinheiro (Caixa, Pix, Banco) e quanto (o que falta,
  ou parte). A RPC pagar_conta grava o pagamento na data do servidor e recusa valor maior que o que falta.
  Dinheiro que sai: com mais de uma conta na loja, quem paga escolhe (nada vem marcado). Um envio por vez (trava síncrona).
  Resposta perdida: a tela lê as contas a pagar de novo antes de dizer se pagou (conferencia.ts) e, sem conseguir ler,
  não deixa pagar outra vez às cegas.
*/
import { useEffect, useRef, useState } from 'react'
import { pagarConta, type DonosFinanceiro } from '@/lib/rpc'
import { Botao, Janela, reais } from '@/ui'
import { BotaoLoja, CampoLoja } from '@/ui/loja'
import { contasDaLoja, type ContaFinanceira } from '../_comum/dados'
import { dataCompleta } from '../_comum/formato'
import { respostaIncerta, TEXTO_NAO_CONFERIU, useTrava } from '../_comum/gravacao'
import { SelecaoLoja } from '../_comum/pecas'
import { mensagemDoErro } from '../_comum/useDados'
import { conferirPagamento } from './conferencia'
import { dinheiroParaCampo, lerDinheiro } from './demonstrativo'
import { lerContasAPagar } from './leitura'

export type ContaAPagar = DonosFinanceiro['a_pagar'][number]

interface Props {
  conta: ContaAPagar
  /** id da loja da conta (a RPC de leitura devolve só o código). */
  lojaId: string | null
  aoFechar: () => void
  /** Pagamento gravado (ou conferido no banco): o texto do aviso para a tela. */
  aoPagar: (aviso: string) => void
}

const cent = (n: number) => Math.round(n * 100)

export function PagarConta({ conta, lojaId, aoFechar, aoPagar }: Props) {
  const falta = Number(conta.valor)
  const [contas, setContas] = useState<ContaFinanceira[] | null>(null)
  const [origem, setOrigem] = useState('')
  const [valor, setValor] = useState(dinheiroParaCampo(falta))
  const [erro, setErro] = useState<string | null>(null)
  const [gravando, setGravando] = useState(false)
  /** A resposta se perdeu e a conferência não conseguiu ler o banco: nada de pagar de novo até conferir. */
  const [semConferir, setSemConferir] = useState(false)
  const trava = useTrava()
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
        setOrigem((atual) => atual || (l.length === 1 ? l[0].id : ''))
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

  /** Lê o banco e diz o que aconteceu com o pagamento cuja resposta se perdeu. */
  async function conferir(v: number) {
    const r = conferirPagamento(conta, await lerContasAPagar(conta.loja))
    if (r.situacao === 'paga') return aoPagar(`${conta.descricao} (Loja ${conta.loja}): conta paga (conferido no banco)`)
    if (r.situacao === 'parcial')
      return aoPagar(`${conta.descricao} (Loja ${conta.loja}): pagamento gravado (conferido no banco). Faltam ${reais(r.falta)}`)
    if (r.situacao === 'nao_gravou') {
      setErro(`A conexão falhou e o pagamento de ${reais(v)} não foi gravado. Pode tentar de novo.`)
      setSemConferir(false)
    } else {
      setErro(`Sem resposta do servidor. ${TEXTO_NAO_CONFERIU}`)
      setSemConferir(true)
    }
  }

  async function confirmar() {
    if (semConferir) return
    if (!trava.pegar()) return
    setGravando(true)
    setErro(null)
    let v = 0
    try {
      const lido = lerDinheiro(valor)
      if (!lido) return setErro('Informe um valor maior que zero')
      v = lido
      if (cent(v) > cent(falta)) return setErro(`O valor passa do que falta pagar (${reais(falta)})`)
      if (!origem) return setErro('Escolha de qual conta sai o dinheiro')
      try {
        await pagarConta({ p_conta_pagar_id: conta.id, p_conta_id: origem, p_valor: v })
      } catch (e) {
        if (respostaIncerta(e)) return await conferir(v)
        return setErro(mensagemDoErro(e))
      }
      aoPagar(`${conta.descricao} (Loja ${conta.loja}): ${reais(v)} pagos`)
    } finally {
      trava.soltar()
      setGravando(false)
    }
  }

  async function conferirDeNovo() {
    if (!trava.pegar()) return
    setGravando(true)
    setErro(null)
    try {
      await conferir(lerDinheiro(valor) ?? falta)
    } finally {
      trava.soltar()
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
          <Botao onClick={aoFechar}>{semConferir ? 'Fechar' : 'Cancelar'}</Botao>
          {semConferir ? (
            <BotaoLoja variante="verde" disabled={gravando} onClick={conferirDeNovo}>
              {gravando ? 'Conferindo' : 'Conferir de novo'}
            </BotaoLoja>
          ) : (
            <BotaoLoja variante="verde" disabled={gravando || contas === null} onClick={confirmar}>
              {gravando ? 'Pagando' : 'Pagar'}
            </BotaoLoja>
          )}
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
          desativado={gravando || semConferir}
          aoMudar={(v) => {
            setOrigem(v)
            setErro(null)
          }}
          opcoes={
            contas === null
              ? [{ valor: '', rotulo: 'Carregando…' }]
              : contas.length === 0
                ? [{ valor: '', rotulo: 'Nenhuma conta ativa' }]
                : [...(contas.length > 1 ? [{ valor: '', rotulo: 'Escolha a conta' }] : []), ...contas.map((c) => ({ valor: c.id, rotulo: c.nome }))]
          }
        />
        <CampoLoja
          ref={campo}
          rotulo="Valor a pagar (R$)"
          inputMode="decimal"
          value={valor}
          disabled={gravando || semConferir}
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
