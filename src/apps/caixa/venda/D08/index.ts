// D08 · Venda a prazo (forma PRAZO dentro do pagamento, F3). Não tem janela própria: a D07 (Formas de pagamento) usa
//
//   const prazo = usePrazo({ ativo, lojaId, cliente, valor, liberaVencido, pedirSenha })
//   <PainelPrazo uso={prazo} cliente={cliente} valor={valor} aoIdentificarCliente={…} aoLancar={…} jaLancado={…} />
//   prazo.paraLancar()  → { parcelas, primeiroVencimento } do p_prazo, ou null se o banco diria não (a razão está no painel)
//   prazo.token         → token do supervisor (parcela vencida) para p_token_prazo
//
// O painel mostra o limite, o que está em aberto e o disponível do cliente (ficha_cliente), as parcelas (Único, 2x, 3x), o 1º vencimento
// (depois de hoje, até 120 dias; hoje() do servidor) e a tabela de parcelas. Quem confere e grava é finalizar_venda.
export { PainelPrazo, type PainelPrazoProps } from './PainelPrazo'
export { usePrazo, type DadosDoPrazo, type OpcoesPrazo, type UsoPrazo } from './usePrazo'
export {
  DIAS_MAXIMOS_DO_PRIMEIRO_VENCIMENTO,
  lerData,
  mascaraData,
  mostrarData,
  parcelasDoPrazo,
  recusaDoCliente,
  recusaDoVencimento,
  rotuloDasParcelas,
  somarDias,
  somarMeses,
  type ParcelaPrazo,
  type PrazoDoCliente,
} from './calculo'
