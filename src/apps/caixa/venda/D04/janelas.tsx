// Janelas que a tela de venda (D02 Caixa livre e D04) abre por cima: cliente (F1 → D13, F2 dentro dele → D14)
// e o menu principal (F11 e ☰ → D11). Um lugar só para as duas telas usarem igual.
import { useState } from 'react'
import { useSituacaoNoPortao } from '@/apps/caixa/_moldura'
import { CadastroRapido } from '@/apps/caixa/clientes/D14'
import { JanelaSangria, JanelaSuprimento } from '@/apps/caixa/movimentos/D20'
import { IdentificarCliente } from '@/apps/caixa/clientes/D13'
import { GRUPOS_MENU, type AcaoMenu } from '@/apps/caixa/venda/D11'

export type { AcaoMenu }

/** Pedem caixa aberto: com o caixa fechado ficam apagadas no menu. */
export const ACOES_COM_CAIXA_ABERTO: AcaoMenu[] = ['suprimento', 'sangria', 'troca', 'devolucao', 'credito_cliente']

/** Itens do menu que dependem do caixa aberto, apagados quando o portão sabe que o caixa não está aberto. */
export function useDesativadasPeloCaixa(): AcaoMenu[] {
  const situacao = useSituacaoNoPortao()
  return situacao === 'fechado' || situacao === 'sem_caixa' || situacao === 'sem_terminal' || situacao === 'carregando'
    ? ACOES_COM_CAIXA_ABERTO
    : []
}

const ROTULOS = Object.fromEntries(GRUPOS_MENU.flat().map((i) => [i.acao, i.rotulo])) as Record<AcaoMenu, string>

/** Itens do menu que abrem uma janela de movimento do caixa (D20). */
export type AcaoMovimento = 'sangria' | 'suprimento'
export const ehMovimento = (acao: AcaoMenu): acao is AcaoMovimento => acao === 'sangria' || acao === 'suprimento'

/** Sangria e Suprimento (D20, pdv-caixa): a janela acha o caixa aberto do terminal e o dinheiro na gaveta. */
export function JanelasDeMovimento({ acao, aoFechar }: { acao: AcaoMovimento | null; aoFechar: () => void }) {
  return (
    <>
      <JanelaSangria aberta={acao === 'sangria'} aoFechar={aoFechar} />
      <JanelaSuprimento aberta={acao === 'suprimento'} aoFechar={aoFechar} />
    </>
  )
}

/** Aviso para as ações do menu cuja tela ainda não chegou (Troca D18, Devolução D19, Crédito D21, D12…). */
export function avisoSemTela(acao: AcaoMenu): string {
  return `${ROTULOS[acao] ?? 'Esta função'} ainda não disponível neste caixa`
}

export interface JanelasDeClienteProps {
  aberta: boolean
  aoFechar: () => void
  clienteAtual?: { id: string; nome: string } | null
  /** Põe (ou tira, com null) o cliente na venda. Um ErroRpc lançado aparece na janela, que fica aberta. */
  definir: (clienteId: string | null) => Promise<void>
}

/** F1 (D13) e, dentro dele, F2 Cadastro rápido (D14). Esc no cadastro volta para o F1 com o que foi digitado. */
export function JanelasDeCliente({ aberta, aoFechar, clienteAtual, definir }: JanelasDeClienteProps) {
  const [cadastro, setCadastro] = useState<string | null>(null)
  const [textoF1, setTextoF1] = useState('')
  return (
    <>
      <IdentificarCliente
        aberta={aberta && cadastro === null}
        clienteAtual={clienteAtual ?? null}
        textoInicial={textoF1}
        aoEscolher={async (c) => {
          await definir(c?.id ?? null)
          setTextoF1('')
          aoFechar()
        }}
        aoFechar={() => {
          setTextoF1('')
          aoFechar()
        }}
        aoCadastrar={(texto) => {
          setTextoF1(texto)
          setCadastro(texto)
        }}
      />
      <CadastroRapido
        aberta={aberta && cadastro !== null}
        textoInicial={cadastro ?? ''}
        aoSalvar={async (c) => {
          await definir(c.id)
          setCadastro(null)
          setTextoF1('')
          aoFechar()
        }}
        aoFechar={() => setCadastro(null)}
      />
    </>
  )
}
