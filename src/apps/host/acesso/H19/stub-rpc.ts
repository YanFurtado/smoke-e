// Stub da H19 até o pdv-banco entregar a função de borda `usuarios-admin` (pedido no relatório da H19).
//
// Criar a conta no Auth (para o usuário entrar na Retaguarda com o login) exige a service role, que nunca
// vem para o front. A função de borda confere no servidor se quem chama tem `usuarios.gerenciar` (ou um token
// de autorizar('usuarios.gerenciar')) e só então chama auth.admin.createUser.
//
// Contrato pedido:
//   POST /functions/v1/usuarios-admin   (Authorization: Bearer <JWT de quem está logado>)
//   corpo   { acao: 'criar_conta', usuario_id: uuid, email: string, senha: string, token?: uuid }
//   200     { auth_id: uuid }
//   4xx     { codigo: 'sem_permissao' | 'senha_administrador' | 'usuario_inexistente' | 'ja_tem_conta'
//                     | 'email_invalido' | 'email_repetido' | 'senha_curta', mensagem: string }
//
// Enquanto a função não existe no servidor, a chamada falha e a tela mostra que a conta ainda não foi criada.
import { ErroRpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'

export interface PedidoCriarConta {
  usuario_id: string
  email: string
  senha: string
  token?: string | null
}

export const FUNCAO_USUARIOS_ADMIN = 'usuarios-admin'
export const MENSAGEM_SEM_FUNCAO = 'A conta para entrar na Retaguarda ainda não pode ser criada: falta a função usuarios-admin no servidor'

interface RespostaErro {
  codigo?: string
  mensagem?: string
}

export async function criarContaUsuario(p: PedidoCriarConta): Promise<{ auth_id: string }> {
  const funcoes = (supabase as unknown as { functions?: { invoke: (n: string, o: object) => Promise<{ data: unknown; error: unknown }> } }).functions
  if (!funcoes) throw new ErroRpc('nao_implementado', MENSAGEM_SEM_FUNCAO)
  let r: { data: unknown; error: unknown }
  try {
    r = await funcoes.invoke(FUNCAO_USUARIOS_ADMIN, { body: { acao: 'criar_conta', ...p } })
  } catch {
    throw new ErroRpc('nao_implementado', MENSAGEM_SEM_FUNCAO)
  }
  if (r.error) {
    // FunctionsHttpError traz a resposta: lê { codigo, mensagem } quando a função existe e recusou.
    const ctx = (r.error as { context?: Response }).context
    let corpo: RespostaErro | null = null
    if (ctx && typeof ctx.json === 'function' && ctx.status !== 404) {
      try {
        corpo = (await ctx.json()) as RespostaErro
      } catch {
        corpo = null
      }
    }
    if (corpo?.codigo && corpo.mensagem) throw new ErroRpc(corpo.codigo, corpo.mensagem)
    throw new ErroRpc('nao_implementado', MENSAGEM_SEM_FUNCAO)
  }
  return r.data as { auth_id: string }
}
