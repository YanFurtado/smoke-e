// N04 · leituras (tabelas com RLS por loja) e as Edge Functions fiscal-arquivo e fiscal-consultar.
import { agora, ErroRpc, paraErroRpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import type { DetalheNota, NotaLista, SituacaoNfce } from './regras'

export interface TributoItem {
  vCbs: number | null
  vIbs: number | null
  pCbs: number | null
  pIbsUf: number | null
}

/** CBS e IBS por item gravados na emissão (nfce_itens_tributos, 0810). */
export async function tributosDosItens(nfceId: string): Promise<Map<number, TributoItem>> {
  const { data, error } = await supabase.from('nfce_itens_tributos').select('n_item, v_cbs, v_ibs, p_cbs, p_ibs_uf').eq('nfce_id', nfceId)
  if (error) throw paraErroRpc(error)
  const num = (v: number | null) => (v == null ? null : Number(v))
  return new Map((data ?? []).map((l) => [Number(l.n_item), { vCbs: num(l.v_cbs), vIbs: num(l.v_ibs), pCbs: num(l.p_cbs), pIbsUf: num(l.p_ibs_uf) }]))
}

export async function hojeNoServidor(): Promise<string> {
  const iso = await agora()
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
}

interface LinhaNfce {
  id: string
  serie: number
  numero: number
  situacao: SituacaoNfce
  chave: string | null
  dh_emi: string | null
  dh_cont: string | null
  valor_total: number
  xml_path: string | null
  danfe_path: string | null
  venda: { cpf_na_nota: string | null; cliente: { nome: string; documento: string | null } | null } | null
}

/** Notas da loja no período (dias no fuso da loja), mais novas primeiro. */
export async function listarNotas(lojaId: string, de: string, ate: string): Promise<NotaLista[]> {
  const { data, error } = await supabase
    .from('nfce')
    .select('id, serie, numero, situacao, chave, dh_emi, dh_cont, valor_total, xml_path, danfe_path, venda:vendas!nfce_venda_id_fkey(cpf_na_nota, cliente:clientes!vendas_cliente_fk(nome, documento))')
    .eq('loja_id', lojaId)
    .gte('criado_em', `${de}T00:00:00-03:00`)
    .lte('criado_em', `${ate}T23:59:59.999-03:00`)
    .order('criado_em', { ascending: false })
    .limit(500)
  if (error) throw paraErroRpc(error)
  return ((data ?? []) as unknown as LinhaNfce[]).map((n) => ({
    id: n.id,
    serie: n.serie,
    numero: n.numero,
    situacao: n.situacao,
    chave: n.chave,
    dhEmi: n.dh_emi,
    dhCont: n.dh_cont ?? null,
    total: Number(n.valor_total),
    cliente: n.venda?.cliente?.nome ?? null,
    cpf: n.venda?.cpf_na_nota ?? n.venda?.cliente?.documento ?? null,
    temXml: !!n.xml_path,
    temDanfe: !!n.danfe_path,
  }))
}

interface LinhaDetalhe {
  protocolo: string | null
  xmotivo: string | null
  tributos_aprox: number | null
  venda: {
    id: string
    desconto_valor: number
    terminal: { nome: string } | null
    operador: { nome: string } | null
    itens: { id: string; descricao: string; quantidade: number; preco_unitario: number; total: number; cancelado: boolean; criado_em: string }[]
    pagamentos: { valor: number; ativo: boolean; forma: { nome: string } | null }[]
  } | null
}

export async function detalheNota(nfceId: string): Promise<DetalheNota> {
  const { data, error } = await supabase
    .from('nfce')
    .select(
      'protocolo, xmotivo, tributos_aprox, venda:vendas!nfce_venda_id_fkey(id, desconto_valor, terminal:terminais!vendas_terminal_id_fkey(nome), operador:usuarios!vendas_usuario_id_fkey(nome), itens:venda_itens(id, descricao, quantidade, preco_unitario, total, cancelado, criado_em), pagamentos:venda_pagamentos(valor, ativo, forma:formas_pagamento(nome)))',
    )
    .eq('id', nfceId)
    .maybeSingle()
  if (error) throw paraErroRpc(error)
  const d = data as unknown as LinhaDetalhe | null
  if (!d) throw new ErroRpc('nfce_inexistente', 'NFC-e não encontrada')
  const tributos = await tributosDosItens(nfceId).catch(() => new Map())
  const itens = (d.venda?.itens ?? [])
    .filter((i) => !i.cancelado)
    .sort((a, b) => a.criado_em.localeCompare(b.criado_em))
    .map((i, k) => {
      const t = tributos.get(k + 1)
      return {
        nItem: k + 1,
        descricao: i.descricao,
        quantidade: Number(i.quantidade),
        precoUnitario: Number(i.preco_unitario),
        total: Number(i.total),
        vCbs: t?.vCbs ?? null,
        vIbs: t?.vIbs ?? null,
        pCbs: t?.pCbs ?? null,
        pIbsUf: t?.pIbsUf ?? null,
      }
    })
  return {
    protocolo: d.protocolo,
    motivo: d.xmotivo,
    operador: d.venda?.operador?.nome ?? null,
    terminal: d.venda?.terminal?.nome ?? null,
    desconto: Number(d.venda?.desconto_valor ?? 0),
    tributosAprox: d.tributos_aprox != null ? Number(d.tributos_aprox) : null,
    pagamentos: (d.venda?.pagamentos ?? []).filter((p) => p.ativo).map((p) => ({ forma: p.forma?.nome ?? 'Pagamento', valor: Number(p.valor) })),
    itens,
  }
}

async function chamarFuncao<T>(nome: string, corpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(nome, { body: corpo })
  if (!error) return data as T
  let mensagem = 'Serviço fiscal indisponível. Tente de novo'
  const ctx = (error as { context?: unknown }).context
  if (ctx instanceof Response) {
    const j = (await ctx.json().catch(() => null)) as { erro?: string } | null
    if (j?.erro) mensagem = j.erro
  }
  throw new ErroRpc(`funcao_${nome}`, mensagem, error.message)
}

/** URL assinada (2 min) do XML ou do DANFE; o bucket é privado. */
export async function urlArquivo(nfceId: string, tipo: 'xml' | 'danfe'): Promise<string> {
  const r = await chamarFuncao<{ url: string }>('fiscal-arquivo', { nfce_id: nfceId, tipo })
  return r.url
}

export async function consultarSefaz(nfceId: string): Promise<{ situacao: string; motivo: string }> {
  return await chamarFuncao('fiscal-consultar', { nfce_id: nfceId })
}
