// Sessão no cliente (dono: pdv-retaguarda). Ver README.md desta pasta.
export { useSessao, temPermissao, ExigeLogin, ExigePermissao, caminhoEntrar, type UsoSessao } from './componentes'
export { entrar, sair, recarregar, trocarLoja, definirTerminal, lerEstado } from './estado'
export { registrarAcesso } from './acessos'
export {
  useAutorizacao,
  fonteAutorizacaoReal,
  autorizacaoCancelada,
  pedeSenha,
  AUTORIZACAO_CANCELADA,
  type AutorizadorSenha,
  type FonteAutorizacao,
  type OpcoesAutorizacao,
  type UsoAutorizacao,
} from './autorizacao'
export { temPermissaoEm } from './montar'
export { usuariosLembrados, ultimaLoja, terminalDoAparelho, type UsuarioLembrado, type UltimaLoja } from './aparelho'
export { agoraServidor } from './stub-rpc'
export {
  ErroSessao,
  type CodigoErroSessao,
  type CodigoPerfil,
  type DadosEntrar,
  type EstadoSessao,
  type LojaSessao,
  type PerfilSessao,
  type Sessao,
  type TerminalSessao,
  type UsuarioSessao,
} from './tipos'
