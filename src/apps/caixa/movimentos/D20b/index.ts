// D20b · Sangria para pagar fornecedor (dono: pdv-caixa). Não é uma janela à parte: é o destino "Pagamento a
// fornecedor" da janela Sangria da D20 (ver ../D20/JanelaMovimento.tsx), que usa as peças daqui:
//   <SeletorDestino valor={destino} aoMudar={setDestino} />        Conta do banco | Pagamento a fornecedor
//   <ContasAPagar contas selecionada aoEscolher … />               as contas a pagar em aberto da loja
//   lancarSangriaFornecedor(caixaId, contaId, valor, justificativa, token)
// A sangria dá baixa na conta a pagar dentro da mesma transação do banco (P9). A RPC não aceita p_uuid_local:
// quem chama trava o duplo envio e confere o banco depois de resposta perdida.
export { ContasAPagar, type ContasAPagarProps } from './ContasAPagar'
export { SeletorDestino, type SeletorDestinoProps } from './SeletorDestino'
export { lancarSangriaFornecedor, listarContasAPagar, type ContaAPagar } from './banco'
export {
  CONTAS_PARA_BUSCAR,
  dataDoVencimento,
  erroDoValorNaConta,
  filtrarContas,
  gavetaDepois,
  nomeDaConta,
  textoParcial,
  valorSugerido,
  type DestinoSangria,
} from './regras'
