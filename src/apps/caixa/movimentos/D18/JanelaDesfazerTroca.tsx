// D18 · Desfazer a troca (F6 sem produto novo): a venda tem Crédito de troca e nenhum item. O F6 da venda (D04) abre este
// Sim/Não: os produtos saem do estoque de novo, o crédito some da venda e o rastreio registra a troca desfeita.
import { useEffect, useRef, useState } from 'react'
import { reais, SimNao } from '@/ui'
import { ErroRpc } from '@/lib/rpc'
import { desfazer, trocasAbertasDaVenda, type TrocaAberta } from './banco'

export interface PropsJanelaDesfazerTroca {
  aberta: boolean
  /** A venda aberta que tem o crédito de troca. */
  vendaId: string
  /** Não, Esc: a venda continua como está. */
  aoFechar: () => void
  /** Desfeita (a venda relê o cupom). */
  aoConcluir?: () => void
}

export function JanelaDesfazerTroca({ aberta, ...p }: PropsJanelaDesfazerTroca) {
  if (!aberta) return null
  return <Aberta {...p} />
}

function Aberta({ vendaId, aoFechar, aoConcluir }: Omit<PropsJanelaDesfazerTroca, 'aberta'>) {
  const [trocas, setTrocas] = useState<TrocaAberta[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [desfazendo, setDesfazendo] = useState(false)
  // Trava síncrona: S e Enter seguidos não mandam duas vezes (a segunda dava "troca já usada" por cima do sucesso).
  const emVoo = useRef(false)

  useEffect(() => {
    trocasAbertasDaVenda(vendaId)
      .then(setTrocas)
      .catch((e) => {
        setTrocas([])
        setErro(e instanceof Error ? e.message : 'Erro no servidor. Tente de novo')
      })
  }, [vendaId])

  if (trocas == null) return null
  const total = trocas.reduce((s, t) => s + t.valorCredito, 0)

  async function sim() {
    if (emVoo.current || desfazendo) return
    if (trocas!.length === 0) return aoFechar()
    emVoo.current = true
    setDesfazendo(true)
    setErro(null)
    try {
      for (const t of trocas!) await desfazer(t.id)
      aoConcluir?.()
      aoFechar()
    } catch (e) {
      setErro(e instanceof ErroRpc || e instanceof Error ? e.message : 'Erro no servidor. Tente de novo')
      // A lista em tela pode ter ficado velha (uma troca já desfeita ou usada, ou parte delas desfeita antes do erro): relê.
      try {
        const restantes = await trocasAbertasDaVenda(vendaId)
        setTrocas(restantes)
        if (restantes.length === 0) aoConcluir?.() // o crédito já não está na venda: a venda relê o cupom
      } catch {
        /* sem conexão: fica a lista que havia e a mensagem do erro */
      }
    } finally {
      emVoo.current = false
      setDesfazendo(false)
    }
  }

  return (
    <SimNao
      aberta
      titulo="Desfazer a troca"
      pergunta={trocas.length === 0 ? 'Não há troca para desfazer' : 'Desfazer a troca?'}
      detalhe={
        <>
          {trocas.length > 0 && <span>O crédito de troca de {reais(total)} sai da venda e os produtos saem do estoque de novo.</span>}
          {erro && <span role="alert" className="mt-1 block text-erro">{erro}</span>}
        </>
      }
      rotuloSim={trocas.length === 0 ? 'Fechar' : 'Desfazer troca'}
      perigo
      aoSim={() => void sim()}
      aoNao={aoFechar}
    />
  )
}
