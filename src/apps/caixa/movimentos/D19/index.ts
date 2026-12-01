// D19 · Devolução (dono: pdv-caixa). Duas portas de entrada:
//
// 1) Menu principal › Devolução (D11, na tela de venda ou no caixa livre): pede o número do DAV de origem.
//
//   import { JanelaDevolucao } from '@/apps/caixa/movimentos/D19'
//   <JanelaDevolucao aberta={acao === 'devolucao'} aoFechar={() => setAcao(null)} />
//
// 2) DAVs emitidos › ⋯ › Devolução (D16): o D16 acha a janela sozinho pelo glob e passa { vendaId, aberta, aoFechar,
//    aoConcluir }: a venda de origem já vem escolhida.
//
// Regras no banco (registrar_devolucao): valor pago de fato, abatimento das parcelas a prazo (a mais nova primeiro, P10),
// reembolso (dinheiro, na forma ou crédito do cliente, que pede cliente), senha e prazo, estoque e rastreio.
export { JanelaDevolucao, type PropsJanelaDevolucao, type ResultadoDevolucao } from './JanelaDevolucao'
export { abatimentoDasParcelas, opcoesDeReembolso } from './regras'
