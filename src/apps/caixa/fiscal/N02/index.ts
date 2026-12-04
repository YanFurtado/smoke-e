// N02 · Emitindo e autorizada (dono: pdv-fiscal). A venda do Cupom fiscal (N01, que é a D04 em modo NFC-e) abre a janela quando o
// finalizar_venda devolve a NFC-e (tipo 'nfce', nfce_id) no lugar da pré-visualização do cupom DAV (D10):
//
//   import { JanelaEmitindoNfce } from '@/apps/caixa/fiscal/N02'
//   <JanelaEmitindoNfce
//     aberta={!!emitindo}
//     nfceId={emitindo.nfceId}
//     vendaId={emitindo.vendaId}
//     aoEmitida={({ serie, numero, situacao }) => …}   // o banco diz autorizada ou contingência (uma vez)
//     aoFechar={(como) => …}                            // 'emitida' | 'aguardando' | 'cancelada'
//   />
//
// A janela chama a função fiscal-emitir uma vez (trava síncrona por nota), mostra emitindo → autorizada (protocolo, chave, DANFE) ou
// contingência e, em QUALQUER outro desfecho (rejeitada, denegada, sem resposta, cadastro, sem certificado, transmissão desligada, 403,
// 502, resposta perdida), abre a N07 por cima com o motivo. Quem diz "autorizada" é o banco (a nota é relida depois da resposta).
// O DANFE sai sozinho pela N03 (encaixes.ts: imprimirDanfeNfce); se a N03 não estiver no pacote, só o PDF.
export { JanelaEmitindoNfce, type ComoFechou, type JanelaEmitindoNfceProps, type NfceEmitida } from './JanelaEmitindoNfce'
