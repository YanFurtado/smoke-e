// N01 · leituras da venda no Cupom fiscal. A próxima NFC-e vem da RPC proxima_nfce (só mostra: o número é tirado no finalizar_venda).
// As vendas aguardando a SEFAZ vêm da tabela nfce (RLS por loja) filtrada pelo terminal. Nada aqui grava dinheiro, número ou estoque.
import { definirCpfNota, paraErroRpc, proximaNfce } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import type { ProximaNfce, VendaAguardando } from './regras'

export async function proximaDoTerminal(terminalId: string): Promise<ProximaNfce | null> {
  const p = await proximaNfce({ p_terminal_id: terminalId })
  if (!p) return null
  return { serie: Number(p.serie), numero: Number(p.numero) }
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
  valor_total: number
  atualizado_em: string | null
  venda: { situacao: string; terminal_id: string | null; cliente: { nome: string } | null } | null
}

/**
 * Vendas deste terminal com a NFC-e fora do ar: o finalizar_venda já fechou a venda (número da série do terminal) e a SEFAZ ainda não
 * autorizou. O caixa não fecha com elas (D22). Mais antigas primeiro: é a ordem em que vão virar número na SEFAZ.
 */
export async function listarAguardando(terminalId: string): Promise<VendaAguardando[]> {
  const { data, error } = await supabase
    .from('nfce')
    .select(
      'id, venda_id, serie, numero, situacao, chave, cstat, xmotivo, valor_total, atualizado_em, venda:vendas!nfce_venda_id_fkey!inner(situacao, terminal_id, cliente:clientes!vendas_cliente_fk(nome))',
    )
    .eq('venda.situacao', 'aguardando_autorizacao')
    .eq('venda.terminal_id', terminalId)
    .order('numero', { ascending: true })
    .limit(50)
  if (error) throw paraErroRpc(error)
  return ((data ?? []) as unknown as Linha[])
    .filter((l) => l.venda?.situacao === 'aguardando_autorizacao')
    .map((l) => ({
      vendaId: l.venda_id,
      nfceId: l.id,
      serie: l.serie,
      numero: l.numero,
      total: Number(l.valor_total),
      situacao: l.situacao,
      chave: l.chave,
      cstat: l.cstat,
      xmotivo: l.xmotivo,
      atualizadoEm: l.atualizado_em,
      cliente: l.venda?.cliente?.nome ?? null,
    }))
}

/** CPF ou CNPJ na nota (venda aberta). `null` tira. O banco confere os dígitos e responde documento_invalido. */
export async function definirCpf(vendaId: string, documento: string | null): Promise<void> {
  await definirCpfNota({ p_venda_id: vendaId, p_documento: documento ?? '' })
}
