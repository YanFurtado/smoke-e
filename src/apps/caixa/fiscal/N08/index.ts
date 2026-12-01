// N08 · Importar DAV no NFC-e (dono: pdv-fiscal). Janela que abre por cima das Notas emitidas (N04), do Cupom
// fiscal e do menu ⋯ dos DAVs emitidos (D16, "Importar no NFC-e"):
//
//   import { JanelaImportarDav } from '@/apps/caixa/fiscal/N08'
//   <JanelaImportarDav
//     aberta={aberta}
//     vendaId={dav?.id}               // opcional: DAV já escolhido (D16). Sem ele, a janela lista os DAVs de hoje sem nota
//     aoFechar={() => setAberta(false)}
//     aoImportada={({ serie, numero, danfePath }) => …}   // NFC-e autorizada ou em contingência
//     aoConcluir={() => recarregar()}                       // DAV virou "Importado" (a SEFAZ pode ainda não ter autorizado)
//   />
//
// As props vendaId, aberta, aoFechar e aoConcluir têm a mesma forma de PropsJanelaVenda do D16: o D16 só
// precisa achar este index.ts por glob (como acha D17, D18 e D19) e ligar `JANELAS.importar`.
//
// Fluxo (P1, P12): "Emitir NFC-e" chama importar_dav_nfce (mesmo cliente, itens e pagamentos; o DAV passa a
// "Importado") e emite com fiscal-emitir. Rejeitada, denegada, sem resposta ou recusada por cadastro: abre a N07.
export { JanelaImportarDav, type JanelaImportarDavProps, type ResultadoImportacao } from './JanelaImportarDav'
export { desfechoDaEmissao, formatarDocumento, juntarPagamentos } from './regras'
