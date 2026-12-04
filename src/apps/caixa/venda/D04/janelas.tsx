// Janelas que a tela de venda (D02 Caixa livre e D04) abre por cima: cliente (F1 → D13, F2 dentro dele → D14, F4 → D15)
// e o menu principal (F11 e ☰ → D11). Um lugar só para as duas telas usarem igual.
import { useEffect, useState } from 'react'
import { useSituacaoNoPortao } from '@/apps/caixa/_moldura'
import { CadastroRapido } from '@/apps/caixa/clientes/D14'
import { HistoricoCliente } from '@/apps/caixa/clientes/D15'
import { JanelaTroca } from '@/apps/caixa/movimentos/D18'
import { JanelaDevolucao } from '@/apps/caixa/movimentos/D19'
import { JanelaSangria, JanelaSuprimento } from '@/apps/caixa/movimentos/D20'
import { JanelaCreditoCliente } from '@/apps/caixa/movimentos/D21'
import { reais } from '@/ui'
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

/** Itens do menu que abrem uma janela do caixa por cima da venda: Sangria e Suprimento (D20), Troca (D18), Devolução (D19), Crédito (D21). */
export type AcaoMovimento = 'sangria' | 'suprimento' | 'troca' | 'devolucao' | 'credito_cliente'
const MOVIMENTOS: AcaoMenu[] = ['sangria', 'suprimento', 'troca', 'devolucao', 'credito_cliente']
export const ehMovimento = (acao: AcaoMenu): acao is AcaoMovimento => MOVIMENTOS.includes(acao)

export interface JanelasDeMovimentoProps {
  acao: AcaoMovimento | null
  aoFechar: () => void
  /**
   * Venda aberta da tela de venda (D04): a Troca põe o Crédito de troca nela. No Caixa livre (D02) não há venda: a janela da
   * Troca usa a venda vazia do terminal (ou abre uma) e leva o operador à venda.
   */
  vendaId?: string | null
  /** Cliente da venda (F1): o Crédito do cliente vem preenchido. */
  cliente?: { id: string; nome: string; telefone?: string | null } | null
  /** Gravou e vale um aviso na tela ("Troca registrada…", "Devolução registrada…", "Crédito lançado…"). */
  aoAvisar?: (titulo: string) => void
  /** A troca mudou o cupom (crédito de troca entrou na venda): a tela relê. */
  aoMudarCupom?: () => void
}

/**
 * Janelas do menu principal que o caixa abre por cima da venda. Cada uma acha o caixa aberto do terminal sozinha:
 * Sangria e Suprimento (D20), Troca (D18, vendaDestinoId = a venda da tela), Devolução (D19: pede o número do DAV) e
 * Crédito do cliente (D21).
 */
export function JanelasDeMovimento({ acao, aoFechar, vendaId, cliente, aoAvisar, aoMudarCupom }: JanelasDeMovimentoProps) {
  return (
    <>
      <JanelaSangria aberta={acao === 'sangria'} aoFechar={aoFechar} />
      <JanelaSuprimento aberta={acao === 'suprimento'} aoFechar={aoFechar} />
      <JanelaTroca
        aberta={acao === 'troca'}
        aoFechar={aoFechar}
        vendaDestinoId={vendaId ?? null}
        aoTrocar={() => aoMudarCupom?.()}
        aoConcluir={(aviso) => aviso && aoAvisar?.(aviso)}
      />
      <JanelaDevolucao
        aberta={acao === 'devolucao'}
        aoFechar={aoFechar}
        aoConcluir={(aviso) => aviso && aoAvisar?.(aviso)}
      />
      <JanelaCreditoCliente
        aberta={acao === 'credito_cliente'}
        aoFechar={aoFechar}
        clienteInicial={cliente ? { id: cliente.id, nome: cliente.nome, telefone: cliente.telefone ?? null } : null}
        aoConcluir={(_id, c, valor) => aoAvisar?.(`Crédito de ${reais(valor)} lançado para ${c.nome}`)}
      />
    </>
  )
}

/** Aviso para as ações do menu sem tela no caixa (hoje só Configurações, que é do HOST). */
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

/**
 * F1 (D13) e, dentro dele, F2 Cadastro rápido (D14) e F4 Histórico completo (D15). Esc no cadastro volta para o F1 com o que foi
 * digitado; Esc no histórico volta para o F1 no mesmo cliente da lista.
 */
export function JanelasDeCliente({ aberta, aoFechar, clienteAtual, definir }: JanelasDeClienteProps) {
  const [cadastro, setCadastro] = useState<string | null>(null)
  const [historico, setHistorico] = useState<{ id: string; nome: string } | null>(null)
  const [textoF1, setTextoF1] = useState('')
  // o F1 fechou (escolheu, Esc): o histórico não fica esperando para reabrir sozinho no próximo F1
  useEffect(() => {
    if (!aberta) setHistorico(null)
  }, [aberta])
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
        aoVerHistorico={(c) => setHistorico({ id: c.id, nome: c.nome })}
      />
      <HistoricoCliente
        aberta={aberta && historico !== null}
        clienteId={historico?.id ?? ''}
        nome={historico?.nome}
        aoFechar={() => setHistorico(null)}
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
