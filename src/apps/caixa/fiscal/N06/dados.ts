// N06 · hora do servidor, quem autoriza (fiscal.cancelar_nfce), token da senha do supervisor e o cancelamento
// pela função fiscal-cancelar (que chama fiscal_preparar_evento como o usuário: prazo, justificativa, token).
import { agora, autorizadores, autorizar, fiscalPrepararEvento } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'

export const ACAO = 'fiscal.cancelar_nfce'

export async function agoraServidor(): Promise<string> {
  return await agora()
}

export interface PrazoDaNota {
  /** Até quando a SEFAZ aceita o cancelamento desta nota (ISO), pela regra da loja: prazo em minutos, contado da emissão ou da autorização. */
  cancelavelAte: string
  /** Hora do servidor na mesma resposta (ISO). */
  agora: string
  prazoMin: number
  base: 'emissao' | 'autorizacao'
}

/**
 * O prazo da própria nota, como o banco o confere no cancelamento: fiscal_preparar_evento (tipo 'consulta', sem efeito) devolve
 * cancelavel_ate e a hora do servidor, para o operador ver o que resta sem ter fiscal.configurar. Null se o banco não devolveu.
 */
export async function prazoDaNota(nfceId: string): Promise<PrazoDaNota | null> {
  const r = (await fiscalPrepararEvento({ p_nfce_id: nfceId, p_tipo: 'consulta' })) as unknown as {
    cancelavel_ate?: string | null
    agora?: string
    cancelamento_prazo_min?: number
    cancelamento_prazo_base?: 'emissao' | 'autorizacao'
  } | null
  if (!r?.cancelavel_ate || !r.agora) return null
  return { cancelavelAte: r.cancelavel_ate, agora: r.agora, prazoMin: Number(r.cancelamento_prazo_min ?? 0), base: r.cancelamento_prazo_base ?? 'emissao' }
}

export async function listarAutorizadores(lojaId: string): Promise<{ id: string; nome: string; perfil: string }[]> {
  return (await autorizadores({ p_acao: ACAO, p_loja_id: lojaId })) ?? []
}

export function pedirToken(autorizadorId: string, senha: string, motivo: string): Promise<string> {
  return autorizar({ p_acao: ACAO, p_autorizador_id: autorizadorId, p_senha: senha, p_motivo: motivo })
}

export interface RespostaCancelamento {
  status: number
  cancelada?: boolean
  tipo_evento?: string
  cstat?: string
  motivo?: string
  protocolo?: string | null
  erro?: string
  erros?: string[]
  /** 'sem_resposta' (504): o cancelamento pode ter sido registrado na SEFAZ. */
  codigo?: string
  /** cStat 573: já estava cancelada (o serviço confirmou pela consulta da chave). */
  ja_cancelada?: boolean
}

export async function cancelar(nfceId: string, justificativa: string, token: string | null): Promise<RespostaCancelamento> {
  const { data, error } = await supabase.functions.invoke('fiscal-cancelar', {
    body: { nfce_id: nfceId, justificativa, ...(token ? { token_autorizacao: token } : {}) },
  })
  if (!error) return { status: 200, ...(data as object) }
  const ctx = (error as { context?: unknown }).context
  if (ctx instanceof Response) return { status: ctx.status, ...((await ctx.json().catch(() => ({}))) as object) }
  return { status: 0, erro: 'Serviço fiscal indisponível. Tente de novo' }
}

export interface RespostaConsulta {
  status: number
  situacao?: 'autorizada' | 'cancelada' | 'denegada' | 'nao_encontrada' | 'outra' | 'sem_resposta'
  cstat?: string | null
  motivo?: string | null
  erro?: string
}

/** Consulta a NFC-e na SEFAZ pela chave (fiscal-consultar): depois de um cancelamento sem resposta, diz se o evento foi registrado. */
export async function consultarNaSefaz(nfceId: string): Promise<RespostaConsulta> {
  const { data, error } = await supabase.functions.invoke('fiscal-consultar', { body: { nfce_id: nfceId } })
  if (!error) return { status: 200, ...(data as object) }
  const ctx = (error as { context?: unknown }).context
  if (ctx instanceof Response) return { status: ctx.status, ...((await ctx.json().catch(() => ({}))) as object) }
  return { status: 0, erro: 'Serviço fiscal indisponível. Tente de novo' }
}
