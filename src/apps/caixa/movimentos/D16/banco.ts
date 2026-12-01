// D16 · o que DAVs emitidos pede ao banco (um lugar só, para os testes trocarem).
//   vendas_emitidas  lista do período (o banco começa hoje quando não vai data), busca por número, cliente ou produto
//   venda_detalhe    venda completa para o detalhe e a reimpressão
//   ticket_troca     ticket sem preços: T + número e data limite da troca
//   importar_dav_nfce  DAV finalizado vira NFC-e (P1/P12); o DAV passa a Importado
//   formas_pagamento_caixa + alterar_forma_pagamento  Alterar forma de pagamento (supervisor, mesmo total)
import { alterarFormaPagamento, formasPagamentoCaixa, importarDavNfce, ticketTroca, vendaDetalhe, vendasEmitidas, type VendaDetalhe } from '@/lib/rpc'

export type { VendaDetalhe }

export interface DavEmitido {
  id: string
  numero: number
  finalizadaEm: string
  cliente: string | null
  pagamento: string | null
  vendedor: string | null
  desconto: number
  total: number
  situacao: string
  devolvido: boolean
  terminal: number | null
}

export interface PedidoLista {
  lojaId: string
  /** 'AAAA-MM-DD'. Sem data, o banco usa o dia de hoje do servidor. */
  de?: string | null
  ate?: string | null
  busca?: string
}

/**
 * O banco compara a busca com o número da venda escrito como texto ("1479"), então "001479" (como o número
 * aparece na tela e no cupom) não achava nada: busca só de dígitos perde os zeros à esquerda.
 */
export function normalizarBusca(busca?: string | null): string | undefined {
  const t = busca?.trim()
  if (!t) return undefined
  return /^\d+$/.test(t) ? t.replace(/^0+(?=\d)/, '') : t
}

/** DAVs do período, todos os filtros (a contagem de cada filtro sai desta lista). */
export async function listarDavs(p: PedidoLista): Promise<DavEmitido[]> {
  const linhas = await vendasEmitidas({
    p_loja_id: p.lojaId,
    p_tipo: 'dav',
    p_filtro: 'todos',
    ...(p.de ? { p_de: p.de } : {}),
    ...(p.ate ? { p_ate: p.ate } : {}),
    ...(normalizarBusca(p.busca) ? { p_busca: normalizarBusca(p.busca) as string } : {}),
  })
  return (linhas ?? []).map((l) => ({
    id: l.id,
    numero: Number(l.numero),
    finalizadaEm: l.finalizada_em,
    cliente: l.cliente,
    pagamento: l.pagamento,
    vendedor: l.vendedor,
    desconto: Number(l.desconto ?? 0),
    total: Number(l.total ?? 0),
    situacao: l.situacao,
    devolvido: !!l.devolvido,
    terminal: l.terminal ?? null,
  }))
}

export function lerDetalhe(vendaId: string): Promise<VendaDetalhe> {
  return vendaDetalhe({ p_venda_id: vendaId })
}

export interface TicketTroca {
  /** "T1479" */
  codigo: string
  numero: number
  /** 'AAAA-MM-DD' (dia da venda, no fuso da loja) */
  dataVenda: string
  /** 'AAAA-MM-DD': venda + prazo de Configurações › Troca e devolução */
  dataLimite: string
  itens: { descricao: string; quantidade: number }[]
}

export async function lerTicketTroca(vendaId: string): Promise<TicketTroca> {
  const t = await ticketTroca({ p_venda_id: vendaId })
  const itens = Array.isArray(t.itens) ? (t.itens as { descricao: string; quantidade: number }[]) : []
  return { codigo: t.codigo, numero: Number(t.numero), dataVenda: t.data_venda, dataLimite: t.data_limite, itens: itens.map((i) => ({ descricao: i.descricao, quantidade: Number(i.quantidade) })) }
}

/** P1/P12: transforma o DAV finalizado em NFC-e na série do terminal. Devolve o id da NFC-e. */
export function importarNoNfce(vendaId: string, terminalId: string): Promise<string> {
  return importarDavNfce({ p_venda_id: vendaId, p_terminal_id: terminalId })
}

export interface FormaDoCaixa {
  id: string
  nome: string
  tipo: string
  ordem: number
  aceitaTroco: boolean
  /** Cartão de crédito e afins: a forma nova pergunta em quantas parcelas. */
  permiteParcelar: boolean
  maxParcelas: number
}

/** Formas em que o caixa recebe (as que podem entrar numa troca de forma: sem PRAZO e sem Crédito do cliente). */
export async function lerFormas(lojaId: string): Promise<FormaDoCaixa[]> {
  const formas = (await formasPagamentoCaixa({ p_loja_id: lojaId })) ?? []
  return formas
    .filter((f) => f.tipo !== 'prazo' && f.tipo !== 'credito_cliente')
    .sort((a, b) => a.ordem - b.ordem)
    .map((f) => ({ id: f.id, nome: f.nome, tipo: f.tipo, ordem: f.ordem, aceitaTroco: f.aceita_troco, permiteParcelar: f.permite_parcelar, maxParcelas: f.max_parcelas }))
}

export function alterarPagamento(vendaId: string, pagamentos: { forma_id: string; valor: number; parcelas: number }[], token?: string | null): Promise<void> {
  return alterarFormaPagamento({ p_venda_id: vendaId, p_pagamentos: pagamentos, ...(token ? { p_token: token } : {}) }) as Promise<void>
}
