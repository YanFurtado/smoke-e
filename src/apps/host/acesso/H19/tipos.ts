// Tipos da H19 Usuários e permissões (colunas lidas do banco, sem senha_hash, que é privada).

export interface UsuarioH19 {
  id: string
  nome: string
  login: string
  email: string | null
  perfil_id: string
  /** null = as duas lojas */
  loja_id: string | null
  terminal_fixo_id: string | null
  principal: boolean
  ativo: boolean
  /** Tem conta no Auth (entra na Retaguarda pelo login). */
  auth_id: string | null
}

export interface PerfilH19 {
  id: string
  codigo: string
  nome: string
  eh_administrador: boolean
  autoriza_caixa: boolean
  limite_desconto: number
  ordem: number
}

export interface PermissaoH19 {
  chave: string
  area: string
  descricao: string
  tipo_senha: 'supervisor' | 'administrador'
  ordem: number
}

export interface LojaH19 {
  id: string
  codigo: string
  nome: string
}

export interface TerminalH19 {
  id: string
  loja_id: string
  numero: number
  nome: string
  ativo: boolean
}

export interface DadosH19 {
  usuarios: UsuarioH19[]
  perfis: PerfilH19[]
  permissoes: PermissaoH19[]
  /** perfil_id → chaves liberadas */
  perfilPermissoes: Record<string, string[]>
  lojas: LojaH19[]
  terminais: TerminalH19[]
  /** Quem está com caixa aberto agora (não pode ser desativado). */
  comCaixaAberto: string[]
}

/** Ajustes próprios do usuário: chave → true (libera além do perfil) ou false (tira do perfil). */
export type AjustesUsuario = Record<string, boolean>

export interface DadosUsuario {
  id: string | null
  nome: string
  login: string
  email: string
  perfilId: string
  lojaId: string | null
  terminalId: string | null
  ativo: boolean
}

export interface Autorizador {
  id: string
  nome: string
  perfil: string
}
