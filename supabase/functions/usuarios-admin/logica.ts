// Lógica da função de borda usuarios-admin (sem dependência de Deno nem de npm, para testar com `node --test`).
// Contrato (H19, src/apps/host/acesso/H19/stub-rpc.ts):
//   POST /functions/v1/usuarios-admin   Authorization: Bearer <JWT de quem está logado>
//   { acao: 'criar_conta', usuario_id, email, senha, token? }   → 200 { auth_id }
//   { acao: 'trocar_senha_auth', usuario_id, senha, token? }     → 200 { auth_id }
//   4xx { codigo, mensagem }   (sem_permissao, senha_administrador, senha_supervisor, usuario_inexistente, ja_tem_conta, sem_conta,
//                               email_invalido, email_repetido, senha_curta, nao_autenticado, pedido_invalido, erro_auth)
// A permissão é conferida no banco (usuarios_admin_preparar, com o JWT de quem chama). A service role só é usada depois,
// no servidor, para criar ou atualizar a conta no Auth e ligar o auth_id.

export interface ErroRpcBanco {
  hint?: string | null
  message: string
  code?: string
}

export interface Dependencias {
  /** RPC com o JWT de quem chama (cliente com a chave anon + Authorization do pedido). */
  rpcComoUsuario: (nome: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: ErroRpcBanco | null }>
  /** RPC com a service role. */
  rpcServico: (nome: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: ErroRpcBanco | null }>
  criarUsuarioAuth: (p: { email: string; password: string; nome?: string }) => Promise<{ id: string } | { erro: string }>
  trocarSenhaAuth: (authId: string, senha: string) => Promise<{ ok: true } | { erro: string }>
}

export interface Resposta {
  status: number
  corpo: Record<string, unknown>
}

const falha = (status: number, codigo: string, mensagem: string): Resposta => ({ status, corpo: { codigo, mensagem } })

const STATUS: Record<string, number> = {
  sem_permissao: 403, senha_administrador: 403, senha_supervisor: 403, token_invalido: 403, token_usado: 403, token_expirado: 403,
  nao_autenticado: 401, sem_cadastro: 401, usuario_inativo: 401,
  usuario_inexistente: 404,
  ja_tem_conta: 409, email_repetido: 409,
}

function doBanco(e: ErroRpcBanco): Resposta {
  const codigo = e.hint || (e.code === 'PGRST301' ? 'nao_autenticado' : 'erro_banco')
  return falha(STATUS[codigo] ?? 400, codigo, e.message)
}

const ehUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)

export async function tratar(metodo: string, temAutorizacao: boolean, corpo: unknown, d: Dependencias): Promise<Resposta> {
  if (metodo !== 'POST') return falha(405, 'metodo_invalido', 'Use POST')
  if (!temAutorizacao) return falha(401, 'nao_autenticado', 'Entre no sistema para continuar')
  const c = (corpo ?? {}) as Record<string, unknown>
  const acao = c.acao
  if (acao !== 'criar_conta' && acao !== 'trocar_senha_auth') return falha(400, 'pedido_invalido', 'Ação desconhecida')
  if (!ehUuid(c.usuario_id)) return falha(400, 'pedido_invalido', 'usuario_id inválido')
  if (typeof c.senha !== 'string') return falha(400, 'senha_curta', 'Para entrar no sistema a senha precisa ter no mínimo 6 caracteres')
  if (c.token != null && !ehUuid(c.token)) return falha(400, 'pedido_invalido', 'token inválido')

  // 1. Permissão e validações no banco, como quem chama.
  const prep = await d.rpcComoUsuario('usuarios_admin_preparar', {
    p_acao: acao, p_usuario_id: c.usuario_id, p_email: typeof c.email === 'string' ? c.email : null, p_senha: c.senha, p_token: c.token ?? null,
  })
  if (prep.error) return doBanco(prep.error)
  const dados = (prep.data ?? {}) as { email?: string; nome?: string; auth_id?: string }

  // 2. Conta no Auth com a service role.
  if (acao === 'criar_conta') {
    const criado = await d.criarUsuarioAuth({ email: String(dados.email), password: c.senha, nome: dados.nome })
    if ('erro' in criado) {
      if (/already|registered|exists/i.test(criado.erro)) return falha(409, 'email_repetido', 'Este e-mail já é usado por outra conta')
      if (/password/i.test(criado.erro)) return falha(400, 'senha_curta', 'Para entrar no sistema a senha precisa ter no mínimo 6 caracteres')
      return falha(502, 'erro_auth', 'Não foi possível criar a conta no Auth')
    }
    const lig = await d.rpcServico('usuarios_admin_ligar_conta', { p_usuario_id: c.usuario_id, p_auth_id: criado.id, p_email: dados.email })
    if (lig.error) return doBanco(lig.error)
    return { status: 200, corpo: { auth_id: criado.id } }
  }
  const authId = String(dados.auth_id)
  const troca = await d.trocarSenhaAuth(authId, c.senha)
  if ('erro' in troca) {
    if (/password/i.test(troca.erro)) return falha(400, 'senha_curta', 'Para entrar no sistema a senha precisa ter no mínimo 6 caracteres')
    return falha(502, 'erro_auth', 'Não foi possível trocar a senha no Auth')
  }
  return { status: 200, corpo: { auth_id: authId } }
}
