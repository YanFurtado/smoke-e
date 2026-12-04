// N07 · leitura da NFC-e rejeitada (RLS por loja), reemissão pela função fiscal-emitir (P15: mesmo número)
// e abandono pela RPC abandonar_nfce_rejeitada (senha do supervisor: autorizadores + autorizar).
import { abandonarNfceRejeitada, autorizadores, autorizar, ErroRpc, paraErroRpc, tratarNfceDenegada } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'

export interface ItemRejeicao {
  nItem: number
  codigo: string
  descricao: string
  quantidade: number
  ncm: string | null
  cest: string | null
  cfop: string | null
  csosn: string | null
}

export interface NotaRejeitada {
  id: string
  vendaId: string
  serie: number
  numero: number
  situacao: string
  /** Sem chave a nota nunca chegou à SEFAZ (ou o serviço caiu antes de gravar): não há o que consultar. */
  chave: string | null
  vendaSituacao: string
  cstat: string | null
  xmotivo: string | null
  respondidaEm: string | null
  uf: string
  itens: ItemRejeicao[]
}

interface Linha {
  id: string
  venda_id: string
  serie: number
  numero: number
  situacao: string
  chave: string | null
  cstat: string | null
  xmotivo: string | null
  atualizado_em: string
  loja: { uf: string } | null
  venda: {
    situacao: string
    itens: { codigo: number; descricao: string; quantidade: number; cancelado: boolean; criado_em: string; produto: { ncm: string | null; cest: string | null; cfop: string | null; csosn: string | null } | null }[]
  } | null
}

export async function carregarNota(nfceId: string): Promise<NotaRejeitada> {
  const { data, error } = await supabase
    .from('nfce')
    .select(
      'id, venda_id, serie, numero, situacao, chave, cstat, xmotivo, atualizado_em, loja:lojas!nfce_loja_id_fkey(uf), venda:vendas!nfce_venda_id_fkey(situacao, itens:venda_itens(codigo, descricao, quantidade, cancelado, criado_em, produto:produtos(ncm, cest, cfop, csosn)))',
    )
    .eq('id', nfceId)
    .maybeSingle()
  if (error) throw paraErroRpc(error)
  const n = data as unknown as Linha | null
  if (!n) throw new ErroRpc('nfce_inexistente', 'NFC-e não encontrada')
  const itens = (n.venda?.itens ?? [])
    .filter((i) => !i.cancelado)
    .sort((a, b) => a.criado_em.localeCompare(b.criado_em))
    .map((i, k) => ({
      nItem: k + 1,
      codigo: String(i.codigo).padStart(6, '0'),
      descricao: i.descricao,
      quantidade: Number(i.quantidade),
      ncm: i.produto?.ncm ?? null,
      cest: i.produto?.cest ?? null,
      cfop: i.produto?.cfop ?? null,
      csosn: i.produto?.csosn ?? null,
    }))
  return {
    id: n.id,
    vendaId: n.venda_id,
    serie: n.serie,
    numero: n.numero,
    situacao: n.situacao,
    chave: n.chave,
    vendaSituacao: n.venda?.situacao ?? '',
    cstat: n.cstat,
    xmotivo: n.xmotivo,
    respondidaEm: n.atualizado_em,
    uf: n.loja?.uf ?? '',
    itens,
  }
}

export interface RespostaEmissao {
  status: number
  situacao?: string
  cstat?: string | null
  motivo?: string | null
  chave?: string | null
  danfe_path?: string | null
  erros?: string[]
  erro?: string
  codigo?: string
}

/** Chama uma função fiscal e devolve o status HTTP e o corpo, sem lançar em 4xx/5xx. */
async function invocar<T extends { status: number }>(funcao: string, corpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(funcao, { body: corpo })
  if (!error) return { status: 200, ...(data as object) } as T
  const ctx = (error as { context?: unknown }).context
  if (ctx instanceof Response) {
    const j = (await ctx.json().catch(() => ({}))) as object
    return { status: ctx.status, ...j } as T
  }
  return { status: 0, erro: 'Serviço fiscal indisponível' } as unknown as T
}

/** Emite de novo (mesmo número, P15). */
export function emitirDeNovo(nfceId: string): Promise<RespostaEmissao> {
  return invocar<RespostaEmissao>('fiscal-emitir', { nfce_id: nfceId })
}

/**
 * Emite em contingência offline (tpEmis 9, FS-06): o serviço assina o XML na hora e NÃO transmite; a nota entra na fila da N05 (24 h).
 * Só a N07 chama, e só com a flag da N05 ligada (padrão: desligada até o contador aprovar o roteiro fiscal).
 */
export function emitirEmContingencia(nfceId: string, motivo: string): Promise<RespostaEmissao> {
  return invocar<RespostaEmissao>('fiscal-emitir', { nfce_id: nfceId, contingencia: { motivo } })
}

export interface RespostaConsulta {
  status: number
  situacao?: 'autorizada' | 'cancelada' | 'denegada' | 'nao_encontrada' | 'outra' | 'sem_resposta'
  cstat?: string | null
  motivo?: string | null
  protocolo?: string | null
  erro?: string
  erros?: string[]
}

/** Pergunta à SEFAZ pela chave (fiscal-consultar): nota sem resposta pode ter sido autorizada. */
export function consultarNaSefaz(nfceId: string): Promise<RespostaConsulta> {
  return invocar<RespostaConsulta>('fiscal-consultar', { nfce_id: nfceId })
}

export const ACAO_ABANDONAR = 'venda.cancelar_finalizada'

export async function abandonar(vendaId: string, motivo: string, token: string | null): Promise<void> {
  await abandonarNfceRejeitada({ p_venda_id: vendaId, p_motivo: motivo, p_token: token ?? undefined })
}

export async function listarAutorizadores(lojaId: string) {
  return (await autorizadores({ p_acao: ACAO_ABANDONAR, p_loja_id: lojaId })) ?? []
}

export function pedirToken(autorizadorId: string, senha: string, motivo: string): Promise<string> {
  return autorizar({ p_acao: ACAO_ABANDONAR, p_autorizador_id: autorizadorId, p_senha: senha, p_motivo: motivo })
}

// NFC-e denegada (cStat 110, 301, 302, 303): saída PROVISÓRIA (aguarda o contador), senha do administrador (fiscal.tratar_denegada).
// tratar_nfce_denegada cancela a venda (estoque e crédito voltam), registra a denegação e NÃO inutiliza o número (usado pela SEFAZ).
export const ACAO_DENEGADA = 'fiscal.tratar_denegada'

export async function tratarDenegada(vendaId: string, motivo: string, token: string | null): Promise<void> {
  await tratarNfceDenegada({ p_venda_id: vendaId, p_motivo: motivo, p_token: token ?? undefined })
}

export async function listarAdministradores(lojaId: string) {
  return (await autorizadores({ p_acao: ACAO_DENEGADA, p_loja_id: lojaId })) ?? []
}

export function pedirTokenAdministrador(autorizadorId: string, senha: string, motivo: string): Promise<string> {
  return autorizar({ p_acao: ACAO_DENEGADA, p_autorizador_id: autorizadorId, p_senha: senha, p_motivo: motivo })
}
