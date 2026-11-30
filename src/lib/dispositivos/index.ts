// API pública dos dispositivos (pdv-dispositivos). Ver README.md nesta pasta.

// ambiente
export { ehAppInstalado, ErroDispositivo } from './ambiente'

// documento 80 mm
export {
  COLUNAS_80MM,
  criarDocumento,
  juntarDocumentos,
  ErroDocumento,
  MontadorDocumento,
  type Alinhamento,
  type Bloco,
  type CorrecaoQr,
  type Documento,
  type FormatoBarras,
  type Tamanho,
} from './documento/documento'
export { comoTexto, normalizarTexto } from './documento/diagramar'
export { paraLinhasBobina } from './documento/para-bobina'

// destinos
// gerarPulsoGaveta fica de fora de propósito: gaveta só por abrirGavetaSeDinheiro
export { gerarEscPos, emHex, type OpcoesEscPos } from './escpos/gerar-escpos'
export type { Codificacao } from './escpos/codificacao'
export { gerarHtml, gerarBobinaHtml, estilosBobina, type OpcoesHtml } from './html/gerar-html'

// impressão e gaveta
export {
  imprimir,
  abrirGavetaSeDinheiro,
  deveAbrirGaveta,
  resolverDestino,
  escolherSaida,
  usarSaida,
  type PagamentoDaVenda,
  type ResultadoGaveta,
  type ResultadoImpressao,
} from './impressora'
export type { Saida, TipoSaida, TrabalhoImpressao } from './saida/tipos'
export { criarSaidaMemoria, type SaidaMemoria } from './saida/memoria'
export { imprimirHtml } from './saida/navegador'
export { listarImpressorasDoWindows } from './saida/app'
export { parearImpressoraUsb, webUsbDisponivel } from './saida/webusb'
export { parearImpressoraSerial, webSerialDisponivel } from './saida/webserial'

// configuração deste aparelho
export {
  CONFIG_PADRAO,
  aplicarEquipamentosDaLoja,
  carregarConfig,
  configAtual,
  interpretarEquipamento,
  interpretarGaveta,
  salvarConfig,
  terminalDoAparelho,
  type ConfigDispositivos,
  type ConfigGaveta,
  type DestinoFisico,
  type PapelImpressora,
} from './config'

// modelos
export { montarCupomDav, type DadosCupomDav, type ItemCupom } from './modelos/cupom-dav'
export { montarTesteImpressora } from './modelos/teste-impressora'
export * as formatar from './modelos/formatar'

// leitor de código de barras
export { DetectorLeitor, type OpcoesDetector } from './leitor/detector'
export {
  useLeitorCodigo,
  instalarLeitor,
  focarComTextoSelecionado,
  definirValorCampo,
  type LeituraCodigo,
  type OpcoesLeitor,
} from './leitor/use-leitor-codigo'

// teclas no app instalado
export { bloquearAtalhosDoNavegador, ehAtalhoDoNavegador } from './teclas-app'
