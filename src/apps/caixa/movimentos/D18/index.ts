// D18 · Troca (dono: pdv-caixa). Duas portas de entrada:
//
// 1) Menu principal › Troca (D11, dentro da venda): a venda aberta recebe o crédito.
//
//   import { JanelaTroca } from '@/apps/caixa/movimentos/D18'
//   <JanelaTroca aberta={acao === 'troca'} aoFechar={() => setAcao(null)}
//     vendaDestinoId={venda.id}                       // venda aberta que recebe o Crédito de troca
//     aoTrocar={({ valor }) => relerCupom()} />       // gravou: o crédito aparece no F3
//
// 2) DAVs emitidos › ⋯ › Troca (D16): o D16 acha a janela sozinho pelo glob e passa só { vendaId, aberta, aoFechar,
//    aoConcluir }; sem vendaDestinoId a janela usa a venda vazia do terminal (ou abre uma) e leva à venda.
//
// F6 sem produto novo (a venda tem credito_troca > 0 e nenhum item): o D04 abre o Sim/Não de desfazer:
//
//   import { JanelaDesfazerTroca } from '@/apps/caixa/movimentos/D18'
//   <JanelaDesfazerTroca aberta={desfazer} vendaId={venda.id} aoFechar={fechar} aoConcluir={relerCupom} />
//
// Regras no banco (registrar_troca): valor pago de fato, ticket, prazo, senha, estoque, rastreio e numeração.
export { JanelaTroca, type PropsJanelaTroca, type ResultadoTroca } from './JanelaTroca'
export { JanelaDesfazerTroca, type PropsJanelaDesfazerTroca } from './JanelaDesfazerTroca'
export { creditoDaTroca, numeroDoTicket } from './regras'
