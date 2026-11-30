// Funcionamento offline do caixa: fila de vendas, espelho da frente, situação da conexão e regras.
export {
  TEXTO_CONEXAO,
  configurarSonda,
  ehErroDeRede,
  estaOnline,
  estimarHoraServidor,
  marcarFalhaDeRede,
  marcarSucessoDeRede,
  ouvirConexao,
  sondar,
  useConexao,
  type Sonda,
} from './conexao'
export {
  ErroSemServidor,
  contarVendasNaoEnviadas,
  descartarDaFila,
  drenarFila,
  lerFilaVendas,
  novoUuid,
  reabilitarNaFila,
  registrarVenda,
  useFilaVendas,
  type EnviarVenda,
  type EnvioVenda,
  type ItemEstoque,
  type NovaVenda,
  type ResultadoRegistro,
  type ResumoDrenagem,
  type SituacaoNaFila,
  type VendaNaFila,
} from './fila-vendas'
export {
  acharPorCodigo,
  buscarPorNome,
  lerCatalogoFrente,
  saldoFrenteOffline,
  salvarCatalogoFrente,
  useCatalogoFrente,
  type CatalogoFrente,
  type ProdutoFrente,
} from './catalogo-frente'
export {
  FORMAS_QUE_EXIGEM_SERVIDOR,
  motivoBloqueioOffline,
  normalizarForma,
  podeOffline,
  vendaExigeServidor,
  type AcaoCaixa,
} from './regras'
export { apagarCacheOffline, fecharBancoLocal, offlineDisponivel } from './banco-local'
