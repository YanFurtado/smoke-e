// Onde a H19 lê e grava. A fonte real usa as tabelas liberadas por RLS e as RPCs do contrato (@/lib/rpc);
// testes e a vitrine trocam por uma fonte em memória (memoria.ts) com usarFonteH19().
import {
  autorizadores as rpcAutorizadores,
  autorizar as rpcAutorizar,
  definirSenhaUsuario as rpcDefinirSenha,
  salvarPermissoesPerfil as rpcSalvarPerfil,
  salvarPermissoesUsuario as rpcSalvarAjustes,
  salvarUsuario as rpcSalvarUsuario,
  ErroRpc,
  paraErroRpc,
} from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import { criarContaUsuario, type PedidoCriarConta } from './stub-rpc'
import type { AjustesUsuario, Autorizador, DadosH19, DadosUsuario, PerfilH19, PermissaoH19 } from './tipos'

export interface FonteH19 {
  carregar(): Promise<DadosH19>
  ajustesDoUsuario(usuarioId: string): Promise<AjustesUsuario>
  /** salvar_usuario: devolve o id (novo ou o mesmo). */
  salvarUsuario(d: DadosUsuario, token: string | null): Promise<string>
  /** definir_senha_usuario (contrato; hoje o banco responde nao_implementado). */
  definirSenha(usuarioId: string, senha: string, token: string | null): Promise<void>
  /** Função de borda usuarios-admin (stub): cria a conta no Auth para entrar na Retaguarda. */
  criarConta(p: PedidoCriarConta): Promise<void>
  salvarPermissoesPerfil(perfilId: string, chaves: string[], limite: number | null, token: string | null): Promise<void>
  /** {chave: true|false|null}; null volta ao padrão do perfil. */
  salvarAjustes(usuarioId: string, ajustes: Record<string, boolean | null>, token: string | null): Promise<void>
  autorizadores(acao: string): Promise<Autorizador[]>
  autorizar(acao: string, autorizadorId: string, senha: string, motivo?: string): Promise<string>
}

// senha_hash é coluna privada (0995): select * falharia. Só as colunas liberadas.
export const COLUNAS_USUARIO = 'id,nome,login,email,perfil_id,loja_id,terminal_fixo_id,principal,ativo,auth_id'

async function ler<T>(consulta: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await consulta
  if (error) throw paraErroRpc(error)
  return (data ?? []) as T[]
}

const nulo = <T,>(v: T | null | undefined) => (v ?? null) as unknown as T

export const fonteReal: FonteH19 = {
  async carregar() {
    const db = supabase as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          order: (c: string) => PromiseLike<{ data: unknown; error: unknown }>
          is: (c: string, v: null) => PromiseLike<{ data: unknown; error: unknown }>
        }
      }
    }
    const [usuarios, perfis, permissoes, pp, lojas, terminais, caixas] = await Promise.all([
      ler<DadosH19['usuarios'][number]>(db.from('usuarios').select(COLUNAS_USUARIO).order('nome')),
      ler<PerfilH19>(db.from('perfis').select('id,codigo,nome,eh_administrador,autoriza_caixa,limite_desconto,ordem').order('ordem')),
      ler<PermissaoH19>(db.from('permissoes').select('chave,area,descricao,tipo_senha,ordem').order('ordem')),
      ler<{ perfil_id: string; chave: string }>(db.from('perfil_permissoes').select('perfil_id,chave').order('chave')),
      ler<DadosH19['lojas'][number]>(db.from('lojas').select('id,codigo,nome').order('codigo')),
      ler<DadosH19['terminais'][number]>(db.from('terminais').select('id,loja_id,numero,nome,ativo').order('numero')),
      ler<{ usuario_id: string }>(db.from('caixas').select('usuario_id').is('fechado_em', null)),
    ])
    const perfilPermissoes: Record<string, string[]> = {}
    for (const p of perfis) perfilPermissoes[p.id] = []
    for (const r of pp) (perfilPermissoes[r.perfil_id] ??= []).push(r.chave)
    return {
      usuarios,
      perfis: perfis.map((p) => ({ ...p, limite_desconto: Number(p.limite_desconto) })),
      permissoes,
      perfilPermissoes,
      lojas,
      terminais,
      comCaixaAberto: [...new Set(caixas.map((c) => c.usuario_id))],
    }
  },

  async ajustesDoUsuario(usuarioId) {
    const db = supabase as unknown as {
      from: (t: string) => { select: (c: string) => { eq: (c: string, v: string) => PromiseLike<{ data: unknown; error: unknown }> } }
    }
    const linhas = await ler<{ chave: string; permitido: boolean }>(db.from('usuario_permissoes').select('chave,permitido').eq('usuario_id', usuarioId))
    return Object.fromEntries(linhas.map((l) => [l.chave, l.permitido]))
  },

  async salvarUsuario(d, token) {
    return await rpcSalvarUsuario({
      p_id: nulo<string>(d.id),
      p_nome: d.nome,
      p_login: d.login,
      p_perfil_id: d.perfilId,
      p_loja_id: nulo<string>(d.lojaId),
      p_terminal_fixo_id: nulo<string>(d.terminalId),
      p_ativo: d.ativo,
      p_email: nulo<string>(d.email.trim() || null),
      p_token: nulo<string>(token),
    })
  },

  async definirSenha(usuarioId, senha, token) {
    await rpcDefinirSenha({ p_usuario_id: usuarioId, p_senha: senha, p_token: nulo<string>(token) })
  },

  async criarConta(p) {
    await criarContaUsuario(p)
  },

  async salvarPermissoesPerfil(perfilId, chaves, limite, token) {
    await rpcSalvarPerfil({ p_perfil_id: perfilId, p_chaves: chaves, p_limite_desconto: nulo<number>(limite), p_token: nulo<string>(token) })
  },

  async salvarAjustes(usuarioId, ajustes, token) {
    await rpcSalvarAjustes({ p_usuario_id: usuarioId, p_ajustes: ajustes, p_token: nulo<string>(token) })
  },

  async autorizadores(acao) {
    return await rpcAutorizadores({ p_acao: acao })
  },

  async autorizar(acao, autorizadorId, senha, motivo) {
    return await rpcAutorizar({ p_acao: acao, p_autorizador_id: autorizadorId, p_senha: senha, p_motivo: nulo<string>(motivo) })
  },
}

let atual: FonteH19 = fonteReal

export function fonteH19(): FonteH19 {
  return atual
}

/** Testes e vitrine: troca a fonte (sem argumento volta à real). */
export function usarFonteH19(f?: FonteH19) {
  atual = f ?? fonteReal
}

export { ErroRpc }
