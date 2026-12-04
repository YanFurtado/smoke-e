// D07 · Formas de pagamento (pdv-venda). A tela de venda (D04, N01) abre pelo F3:
//
//   import { FormasPagamento } from '@/apps/caixa/venda/D07'
//   <FormasPagamento aberta={f3} venda={{ id, total, creditoTroca, cliente }} aoFechar={…}
//     aoIdentificarCliente={() => abrirF1()} aoFinalizando={(noAr) => …}
//     aoFinalizar={(r) => { fechar(); abrirPrevia(r.venda_id) }} />   // D10 (só DAV); r.avisoGaveta: "A gaveta não abriu…"
//
// A janela chama finalizar_venda (com a senha do supervisor quando o desconto passa do limite, ou o cliente tem parcela
// vencida no PRAZO, D08) e abre a gaveta se houve dinheiro. Imprimir e voltar à venda seguinte ficam com quem abriu.
export { FormasPagamento, type FormasPagamentoProps, type VendaFinalizada, type VendaParaPagar } from './FormasPagamento'
export { imprimirCupom, dadosDoCupom, documentoDoCupom } from './impressao'
export { lerDinheiro, resumir, recusaDoPagamento, type PagamentoLancado, type FormaCaixa } from './calculo'
