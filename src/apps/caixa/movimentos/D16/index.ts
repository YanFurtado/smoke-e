// D16 · DAVs emitidos (dono: pdv-caixa). Aba da moldura: caminhoDaTela('D16') = /caixa/davs.
//
// As janelas da Onda 2 entram no menu ⋯ sozinhas quando a pasta existir (glob em Tela.tsx), exportando
// pelo index.ts da própria pasta um componente com as props PropsJanelaVenda:
//   D17  export { JanelaCancelarVenda }   Cancelar cupom (venda finalizada)
//   D18  export { JanelaTroca }           Troca
//   D19  export { JanelaDevolucao }       Devolução
//   props: { vendaId: string; aberta: boolean; aoFechar(): void; aoConcluir?(): void }
export type { PropsJanelaVenda } from './Tela'
export { acoesDoDav, cupomDoDetalhe, type AcaoDav } from './regras'
