// Onde a H20 lê e grava. Real: meus_chamados, abrir_chamado e atualizar_chamado (RPCs) e a leitura de usuarios e
// perfis (RLS) para escolher o destino. Testes e vitrine trocam por memória com usarFonteH20().
import { abrirChamado, atualizarChamado, meusChamados, paraErroRpc } from '@/lib/rpc'
import { agoraServidor } from '@/lib/sessao'
import { supabase } from '@/lib/supabase/cliente'
import type { Chamado, PerfilH20, PessoaH20, SituacaoChamado } from './regras'

export interface NovoChamado {
  categoria: string
  titulo: string
  descricao: string | null
  paraUsuario: string | null
  paraPerfil: string | null
}

export interface FonteH20 {
  /** Hora do servidor (ISO). */
  agora(): Promise<string>
  abertos(): Promise<Chamado[]>
  concluidos(de: string, ate: string): Promise<Chamado[]>
  pessoasEPerfis(): Promise<{ pessoas: PessoaH20[]; perfis: PerfilH20[] }>
  abrir(lojaId: string | null, n: NovoChamado): Promise<string>
  atualizar(id: string, situacao: SituacaoChamado, resposta: string | null): Promise<void>
}

type Consulta = PromiseLike<{ data: unknown; error: unknown }>
interface Db {
  from: (t: string) => { select: (c: string) => Consulta & { order: (c: string) => Consulta } }
}

async function ler<T>(c: Consulta): Promise<T[]> {
  const { data, error } = await c
  if (error) throw paraErroRpc(error)
  return (data ?? []) as T[]
}

function linha(r: Record<string, unknown>): Chamado {
  return {
    id: String(r.id),
    categoria: String(r.categoria),
    titulo: String(r.titulo),
    descricao: (r.descricao as string | null) ?? null,
    situacao: r.situacao as SituacaoChamado,
    aberto_por: String(r.aberto_por ?? ''),
    para: String(r.para ?? ''),
    criado_em: String(r.criado_em),
    concluido_em: (r.concluido_em as string | null) ?? null,
    resposta: (r.resposta as string | null) ?? null,
  }
}

export const fonteReal: FonteH20 = {
  agora: () => agoraServidor(),
  async abertos() {
    const r = await meusChamados({ p_aba: 'abertos' })
    return (r as unknown as Record<string, unknown>[]).map(linha)
  },
  async concluidos(de, ate) {
    const r = await meusChamados({ p_aba: 'concluidos', p_de: de, p_ate: ate })
    return (r as unknown as Record<string, unknown>[]).map(linha)
  },
  async pessoasEPerfis() {
    const db = supabase as unknown as Db
    const [pessoas, perfis] = await Promise.all([
      ler<PessoaH20>(db.from('usuarios').select('id,nome,perfil_id,ativo').order('nome')),
      ler<PerfilH20>(db.from('perfis').select('id,codigo,nome').order('ordem')),
    ])
    return { pessoas, perfis }
  },
  async abrir(lojaId, n) {
    return await abrirChamado({
      p_categoria: n.categoria,
      p_titulo: n.titulo,
      ...(n.descricao ? { p_descricao: n.descricao } : {}),
      ...(n.paraUsuario ? { p_para_usuario: n.paraUsuario } : {}),
      ...(n.paraPerfil ? { p_para_perfil: n.paraPerfil } : {}),
      ...(lojaId ? { p_loja_id: lojaId } : {}),
    })
  },
  async atualizar(id, situacao, resposta) {
    await atualizarChamado({ p_chamado_id: id, p_situacao: situacao, ...(resposta ? { p_resposta: resposta } : {}) })
  },
}

let atual: FonteH20 = fonteReal
export const fonteH20 = (): FonteH20 => atual
export function usarFonteH20(f?: FonteH20) {
  atual = f ?? fonteReal
}
