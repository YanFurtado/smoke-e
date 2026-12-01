// N07 · leitura da NFC-e rejeitada (RLS por loja), reemissão pela função fiscal-emitir (P15: mesmo número)
// e abandono pela RPC abandonar_nfce_rejeitada (senha do supervisor: autorizadores + autorizar).
import { abandonarNfceRejeitada, autorizadores, autorizar, ErroRpc, paraErroRpc } from '@/lib/rpc'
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
      'id, venda_id, serie, numero, situacao, cstat, xmotivo, atualizado_em, loja:lojas!nfce_loja_id_fkey(uf), venda:vendas!nfce_venda_id_fkey(situacao, itens:venda_itens(codigo, descricao, quantidade, cancelado, criado_em, produto:produtos(ncm, cest, cfop, csosn)))',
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

/** Emite de novo (mesmo número, P15). Devolve o status HTTP e o corpo, sem lançar em 4xx/5xx. */
export async function emitirDeNovo(nfceId: string): Promise<RespostaEmissao> {
  const { data, error } = await supabase.functions.invoke('fiscal-emitir', { body: { nfce_id: nfceId } })
  if (!error) return { status: 200, ...(data as object) }
  const ctx = (error as { context?: unknown }).context
  if (ctx instanceof Response) {
    const j = (await ctx.json().catch(() => ({}))) as Omit<RespostaEmissao, 'status'>
    return { status: ctx.status, ...j }
  }
  return { status: 0, erro: 'Serviço fiscal indisponível' }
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
