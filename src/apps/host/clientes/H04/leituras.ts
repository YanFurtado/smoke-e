// Leituras diretas de tabela da H04 (liberadas por RLS, tipadas por src/lib/supabase/tipos.ts). Tudo o mais passa
// pelas RPCs de src/lib/rpc.
import { paraErroRpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import { lerRegras, type RegrasEtiquetas } from './regras'

/** Regras das etiquetas (config_geral, uma linha só; qualquer usuário logado lê). */
export async function lerRegrasEtiquetas(): Promise<RegrasEtiquetas> {
  const { data, error } = await supabase
    .from('config_geral')
    .select('etiqueta_vip_valor, etiqueta_vip_dias, etiqueta_recorrente_semanas, etiqueta_sumido_dias, etiqueta_inativo_dias, etiqueta_aniversario_dias')
    .limit(1)
  if (error) throw paraErroRpc(error)
  return lerRegras(data?.[0])
}

export interface Exclusao {
  id: string
  excluido_em: string
  quem: string
  motivo: string
  descricao: string | null
}

/** Registro de exclusões: só quem excluiu, quando e o motivo (RLS: quem tem clientes.excluir). */
export async function lerExclusoes(): Promise<Exclusao[]> {
  const { data, error } = await supabase
    .from('clientes_excluidos')
    .select('id, excluido_em, excluido_por, motivo, descricao')
    .order('excluido_em', { ascending: false })
    .limit(200)
  if (error) throw paraErroRpc(error)
  const linhas = data ?? []
  const ids = [...new Set(linhas.map((l) => l.excluido_por))]
  const nomes = new Map<string, string>()
  if (ids.length) {
    const { data: us, error: e2 } = await supabase.from('usuarios').select('id, nome').in('id', ids)
    if (e2) throw paraErroRpc(e2)
    for (const u of us ?? []) nomes.set(u.id, u.nome)
  }
  return linhas.map((l) => ({ id: l.id, excluido_em: l.excluido_em, quem: nomes.get(l.excluido_por) ?? '—', motivo: l.motivo, descricao: l.descricao }))
}
