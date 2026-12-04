// N01 · Venda no cupom fiscal (dono: pdv-fiscal; a tela é a D04 do pdv-venda em modo NFC-e, em /caixa/nfce). A D04 acha este arquivo por glob
// (venda/D04/encaixes.ts) e, no modo NFC-e, usa o que vem daqui. Este index NÃO importa Tela.tsx (a Tela importa a D04: seria um laço).
//
//   FaixaNfce            CPF na nota + "N vendas aguardando a SEFAZ" (retomar: abre a N02 para a nota)
//   JanelaEmitindoNfce   a N02: a D04 abre no lugar da pré-visualização do cupom DAV (D10) quando o finalizar_venda devolve a NFC-e
//   proximaDoTerminal    série e número que o terminal mostra no cupom ("próxima NFC-e"); o número de verdade sai no finalizar_venda
//   tituloDoCupom        "Cupom fiscal · próxima série 1 · nº 4.823"
//   documentoDaNota      CPF/CNPJ que vai na nota (o informado na venda ou o do cliente do F1): { rotulo: 'CPF na nota', texto }
//   definirCpf           grava (ou tira, com null) o CPF/CNPJ na venda aberta (definir_cpf_nota)
export { FaixaNfce, type FaixaNfceProps, type RetomadaNfce } from './FaixaNfce'
export { JanelaEmitindoNfce, type ComoFechou, type NfceEmitida } from '../N02'
export { definirCpf, proximaDoTerminal } from './dados'
export { documentoDaNota, tituloDoCupom, type ProximaNfce } from './regras'
