// Sessão do caixa: quem está no terminal, a loja e o terminal (de @/lib/sessao, dono pdv-retaguarda).
import { useSessao } from '@/lib/sessao'
import type { LojaSessao, TerminalSessao, UsuarioSessao } from '@/lib/sessao'

export interface SessaoCaixa {
  /** Quem está no caixa deste terminal: o "Usuário: nome" do topo e o "Operador nome" do Caixa livre. */
  usuario: UsuarioSessao | null
  loja: LojaSessao | null
  /** null no navegador sem terminal definido. */
  terminal: TerminalSessao | null
}

export function useSessaoCaixa(): SessaoCaixa {
  const { sessao } = useSessao()
  return { usuario: sessao?.usuario ?? null, loja: sessao?.loja ?? null, terminal: sessao?.terminal ?? null }
}

/** "Terminal 01" a partir do número do terminal. */
export function nomeDoTerminal(numero: number): string {
  return `Terminal ${String(numero).padStart(2, '0')}`
}
