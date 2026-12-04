// N05 · Contingência offline (dono: pdv-fiscal). A nota que saiu em contingência (tpEmis 9) entra numa fila de transmissão de 24 h.
//
//   JanelaContingencia   a janela que a N02 abre quando a nota sai em contingência (fila, prazo, DANFE ao lado, Transmitir agora)
//   FilaTransmissao      a tabela da fila (a N04 usa o prazo para destacar a nota perto do fim)
//   regras               prazo de 24 h na hora do servidor, destaque e situação da linha (tudo "a confirmar" com o contador)
//   emissaoOffline       a flag: emitir em contingência está DESLIGADO até o contador aprovar o roteiro, com o motivo para a tela
//   transmitirAgora      FS-06: função fiscal-transmitir (consulta a chave antes de transmitir o XML guardado)
export { JanelaContingencia, type JanelaContingenciaProps, type ImpressaoDoDanfe } from './JanelaContingencia'
export { FilaTransmissao, linhasDaFila, type FilaTransmissaoProps } from './FilaTransmissao'
export { useFila, type Fila, type Resumo } from './useFila'
export { listarFila, transmitirAgora, type NotaDaFila, type ResultadoTransmissao } from './dados'
export { emissaoOffline, MOTIVO_DESLIGADA, MOTIVO_LIGADA, type EmissaoOffline } from './flags'
export {
  PRAZO_HORAS,
  ATENCAO_MIN,
  URGENTE_MIN,
  inicioDaContingencia,
  prazoDaContingencia,
  textoDoPrazo,
  ordemDaFila,
  rotuloDaSituacao,
  situacaoDoBanco,
  contarUrgentes,
  type NivelPrazo,
  type Prazo,
  type SituacaoDaLinha,
} from './regras'
