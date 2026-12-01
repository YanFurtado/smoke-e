// D17 · Cancelar venda finalizada (dono: pdv-caixa). O D16 (DAVs emitidos) acha esta janela sozinho pelo glob
// e liga o item "Cancelar cupom" do menu ⋯:
//
//   <JanelaCancelarVenda vendaId={id} aberta aoFechar={fechar} aoConcluir={(aviso) => …} />
//
// Passo 1 motivo + "o que acontece" (previa_cancelamento); passo 2 senha do supervisor (autorizar → token em
// p_token de cancelar_venda_finalizada). Quem tem venda.cancelar_finalizada não digita senha: confirma e cancela.
export { JanelaCancelarVenda } from './JanelaCancelarVenda'
export { efeitosDoCancelamento, MOTIVOS, rotuloDoEstorno, type Motivo } from './regras'
