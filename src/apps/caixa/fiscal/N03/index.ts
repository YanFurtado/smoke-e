// N03 · DANFE NFC-e 80 mm (dono: pdv-fiscal). O DANFE sai do XML da nota e vira um Documento da bobina: a tela e a impressora usam o mesmo.
//
//   imprimirDanfeNfce(nfceId)   o encaixe da N02: imprime o DANFE da nota sozinho depois de autorizar (impressora "danfe", ou a do cupom)
//   PreviaDanfe                 a tela (bobina + resumo + Enviar XML + Reimprimir): a N04 abre por dentro, a rota abre pelo endereço
//   documentoDanfe / montarDanfe  o Documento do DANFE (uma via, ou as duas da contingência offline)
//   lerNfce                     o XML da NFC-e como dados
export { imprimirDanfeNfce, carregarDanfe, nomeDaImpressora, type DanfePronto } from './carregar'
export { PreviaDanfe, type PreviaDanfeProps } from './PreviaDanfe'
export { documentoDanfe, montarDanfe, viasDoDanfe, MARCA_CONTINGENCIA, MARCA_HOMOLOGACAO, type ViaDoDanfe } from './danfe'
export { lerNfce, ErroXml, type NfceDoXml } from './xml'
