// N08 · o que Importar DAV no NFC-e pede ao banco e às funções fiscais (um lugar só, para os testes trocarem).
//   vendas_emitidas     DAVs finalizados de hoje no terminal (sem nota), com busca por número ou cliente
//   venda_detalhe       cliente, CPF na nota, itens e pagamentos do escolhido (e o nfce.id da cópia depois de importar)
//   proxima_nfce        série e número que a NFC-e vai receber (só mostra; o número é tirado em importar_dav_nfce)
//   importar_dav_nfce   DAV vira NFC-e na série do terminal; o DAV passa a "Importado"
//   fiscal-emitir       emite a NFC-e importada (mesma função da N07); fiscal-arquivo abre o DANFE
import { importarDavNfce, proximaNfce, vendaDetalhe, vendasEmitidas, type VendaDetalhe } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import { ErroRpc } from '@/lib/rpc'
import { emitirDeNovo, type RespostaEmissao } from '../N07/dados'

export type { RespostaEmissao, VendaDetalhe }

export interface DavSemNota {
  id: string
  numero: number
  finalizadaEm: string
  cliente: string | null
  pagamento: string | null
  total: number
}

/** DAVs finalizados de hoje (data do servidor) deste terminal, que ainda não viraram nota. Mais novos primeiro. */
export async function listarDavsSemNota(lojaId: string, terminalId: string, busca: string): Promise<DavSemNota[]> {
  const linhas = await vendasEmitidas({
    p_loja_id: lojaId,
    p_tipo: 'dav',
    p_filtro: 'finalizados',
    p_terminal_id: terminalId,
    ...(busca.trim() ? { p_busca: busca.trim() } : {}),
  })
  return (linhas ?? []).map((l) => ({
    id: l.id,
    numero: Number(l.numero),
    finalizadaEm: l.finalizada_em,
    cliente: l.cliente,
    pagamento: l.pagamento,
    total: Number(l.total ?? 0),
  }))
}

export function lerDav(vendaId: string): Promise<VendaDetalhe> {
  return vendaDetalhe({ p_venda_id: vendaId })
}

export async function proximaDoTerminal(terminalId: string): Promise<{ serie: number; numero: number }> {
  const p = await proximaNfce({ p_terminal_id: terminalId })
  return { serie: Number(p.serie), numero: Number(p.numero) }
}

/** Importa e devolve o id da venda da NFC-e (a cópia do DAV). */
export function importar(vendaId: string, terminalId: string): Promise<string> {
  return importarDavNfce({ p_venda_id: vendaId, p_terminal_id: terminalId })
}

/** A NFC-e (public.nfce) da venda importada, com a situação dela, para emitir ou abrir a N07. */
export async function nfceDaVenda(vendaIdDaNfce: string): Promise<{ id: string; serie: number; numero: number; situacao: string }> {
  const v = await vendaDetalhe({ p_venda_id: vendaIdDaNfce })
  if (!v.nfce) throw new ErroRpc('nfce_inexistente', 'A NFC-e do DAV importado não foi encontrada')
  return { id: v.nfce.id, serie: v.nfce.serie, numero: v.nfce.numero, situacao: v.nfce.situacao }
}

export function emitir(nfceId: string): Promise<RespostaEmissao> {
  return emitirDeNovo(nfceId)
}

/** URL assinada (2 min) do DANFE, pela função fiscal-arquivo (o bucket é privado). */
export async function urlDanfe(nfceId: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('fiscal-arquivo', { body: { nfce_id: nfceId, tipo: 'danfe' } })
  if (error || !(data as { url?: string } | null)?.url) throw new ErroRpc('danfe_indisponivel', 'DANFE indisponível agora. Tente de novo')
  return (data as { url: string }).url
}
