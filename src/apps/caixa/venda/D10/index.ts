// D10 · Pré-visualização do cupom DAV. A tela de venda (D04) mostra no lugar da venda, depois que o D07 finaliza o DAV:
//
//   <PreviaCupom vendaId={r.venda_id} avisos={r.avisoGaveta ? [r.avisoGaveta] : []}
//     aoFechar={({ impresso, falha, aviso }) => voltarAoCaixaLivre()} />
//
// Enter imprime (ou "Imprimir de novo" se a impressora falhar); Esc volta sem imprimir. A bobina da tela e a impressora usam o mesmo
// documento (documentoDoCupom do D07). Só vale para o DAV: a NFC-e imprime o DANFE pelo fiscal (N03).
export { PreviaCupom, type PreviaCupomProps, type ResultadoDaPrevia } from './PreviaCupom'
