// N07 · Rejeição da SEFAZ (dono: pdv-fiscal). A venda do Cupom fiscal (N01/N02, pdv-venda) abre a janela
// quando a função fiscal-emitir volta "rejeitada" ou 422 com codigo "cadastro":
//
//   import { JanelaRejeicao } from '@/apps/caixa/fiscal/N07'
//   <JanelaRejeicao
//     aberta={!!rejeitada}
//     nfceId={rejeitada?.nfce_id ?? null}
//     recusaLocal={rejeitada?.erros}          // só na recusa antes da SEFAZ (422)
//     aoFechar={() => setRejeitada(null)}     // Voltar à venda: continua aguardando, mesmo número
//     aoAutorizada={(r) => imprimirDanfe(r.danfe_path)}
//     aoAbandonada={({ serie, numero }) => …}  // venda cancelada; o número vai para a inutilização
//   />
//
// P15 (0320): a venda fica 'aguardando_autorizacao'; "Emitir de novo" chama fiscal-emitir com o mesmo
// nfce_id (fiscal_preparar_emissao reemite com o mesmo número); "Abandonar" chama abandonar_nfce_rejeitada
// com a senha do supervisor (venda.cancelar_finalizada). O caixa não fecha enquanto houver NFC-e aguardando.
export { JanelaRejeicao, type JanelaRejeicaoProps } from './JanelaRejeicao'
export { explicar, itemDoMotivo, motivoLimpo } from './explicacao'
