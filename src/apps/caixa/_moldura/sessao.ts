// Sessão do caixa: terminal, loja e quem abriu o caixa.
// Hoje lê o stub; na junção com o pdv-retaguarda passa a ler de '@/lib/sessao'.
import { sessaoDeExemplo, type SessaoCaixa } from './stub-sessao'

export type { SessaoCaixa }

export function useSessaoCaixa(): SessaoCaixa {
  return sessaoDeExemplo
}

/** "Terminal 01" a partir do número do terminal. */
export function nomeDoTerminal(numero: number): string {
  return `Terminal ${String(numero).padStart(2, '0')}`
}
