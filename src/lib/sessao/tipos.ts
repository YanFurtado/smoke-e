// Contrato da sessão no cliente (dono: pdv-retaguarda). As outras telas leem daqui, nunca do Auth direto.

/** Códigos dos perfis do banco (tabela perfis). */
export type CodigoPerfil = 'administrador' | 'gerente' | 'supervisor_caixa' | 'operador_caixa' | 'faturista' | (string & {})

export interface PerfilSessao {
  id: string
  codigo: CodigoPerfil
  /** Nome na tela: "Administrador", "Gerente", "Supervisor de caixa"… */
  nome: string
  /** Autoriza "senha do administrador". */
  ehAdministrador: boolean
  /** Autoriza "senha do supervisor" (Administrador, Gerente, Supervisor de caixa). */
  autorizaCaixa: boolean
  /** Limite de desconto sem senha, em %. */
  limiteDesconto: number
}

export interface UsuarioSessao {
  id: string
  nome: string
  login: string
  /** Administrador principal: tudo liberado sempre. */
  principal: boolean
  perfil: PerfilSessao
}

export interface LojaSessao {
  id: string
  /** Código de três letras: "PNZ", "LEM". */
  sigla: string
  /** Nome curto: "Smoke House PNZ". */
  nome: string
  uf: string
  /** Cidade da loja ("Petrolina"). null se a leitura de lojas falhou. */
  cidade: string | null
}

export interface TerminalSessao {
  id: string
  numero: number
  /** "Terminal 01" */
  nome: string
  lojaId: string
  serieNfce: number
}

export interface Sessao {
  usuario: UsuarioSessao
  /** Loja em que o usuário está trabalhando agora (a dele, ou a escolhida quando ele vê as duas). */
  loja: LojaSessao
  /** Lojas que o usuário pode ver (uma, ou as duas). */
  lojas: LojaSessao[]
  /** Terminal deste aparelho (ou o terminal fixo do usuário), na loja atual. null no navegador sem terminal. */
  terminal: TerminalSessao | null
  /** Permissões efetivas (perfil + ajustes do usuário; principal tem todas). */
  permissoes: ReadonlySet<string>
  /** Hora do servidor quando a sessão foi carregada (ISO 8601). Regra de data usa sempre a hora do banco. */
  agoraServidor: string
}

export type CodigoErroSessao =
  | 'usuario_vazio'
  | 'senha_vazia'
  | 'credenciais'
  | 'sem_conexao'
  | 'muitas_tentativas'
  | 'sem_cadastro'
  | 'usuario_inativo'
  | 'nao_autenticado'
  | 'sem_loja'
  | 'desconhecido'

export class ErroSessao extends Error {
  readonly codigo: CodigoErroSessao
  constructor(codigo: CodigoErroSessao, mensagem: string) {
    super(mensagem)
    this.name = 'ErroSessao'
    this.codigo = codigo
  }
}

export type EstadoSessao =
  | { situacao: 'carregando' }
  | { situacao: 'anonimo' }
  /** Entrou no Auth, mas o banco recusou (sem cadastro, inativo, sem loja). */
  | { situacao: 'erro'; erro: ErroSessao }
  | { situacao: 'pronta'; sessao: Sessao }

export interface DadosEntrar {
  /** Login do usuário (ex.: "lucas") ou o e-mail da conta. */
  usuario: string
  senha: string
}
