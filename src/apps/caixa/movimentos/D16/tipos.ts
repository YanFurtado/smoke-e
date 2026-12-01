// Forma das janelas que abrem por cima dos DAVs emitidos (menu ⋯): as da Onda 2 (D17, D18, D19) e as do
// próprio D16 (WhatsApp, Alterar forma de pagamento).
export interface PropsJanelaVenda {
  vendaId: string
  aberta: boolean
  aoFechar: () => void
  /** Gravou: a lista e o detalhe são relidos. `aviso` (opcional) aparece em cima da lista. */
  aoConcluir?: (aviso?: string) => void
}
