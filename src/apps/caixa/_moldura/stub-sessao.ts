// Stub até o pdv-retaguarda publicar src/lib/sessao/ (branch onda0/host-moldura).
// Mesma forma combinada com o orquestrador. Na junção, sessao.ts passa a ler de '@/lib/sessao'.

export interface SessaoCaixa {
  /** Quem abriu o caixa deste terminal (o usuário fixo). É o "Usuário: nome" do topo e o "Operador nome" do Caixa livre. */
  usuario: { id: string; nome: string }
  loja: { id: string; sigla: string }
  terminal: { id: string; numero: number }
}

export const sessaoDeExemplo: SessaoCaixa = {
  usuario: { id: '00000000-0000-0000-0000-00000000a001', nome: 'Arthur' },
  loja: { id: '00000000-0000-0000-0000-0000000000b1', sigla: 'PNZ' },
  terminal: { id: '00000000-0000-0000-0000-0000000000c1', numero: 1 },
}
