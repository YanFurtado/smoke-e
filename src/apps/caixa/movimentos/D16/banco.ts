// D16 · o que DAVs emitidos pede ao banco (um lugar só, para os testes trocarem).
//   vendas_emitidas  lista do período (o banco começa hoje quando não vai data), busca por número, cliente ou produto
//   venda_detalhe    venda completa para o detalhe e a reimpressão
import { vendaDetalhe, vendasEmitidas, type VendaDetalhe } from '@/lib/rpc'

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

/** DAVs do período, todos os filtros (a contagem de cada filtro sai desta lista). */
export async function listarDavs(p: PedidoLista): Promise<DavEmitido[]> {
  const linhas = await vendasEmitidas({
    p_loja_id: p.lojaId,
    p_tipo: 'dav',
    p_filtro: 'todos',
    ...(p.de ? { p_de: p.de } : {}),
    ...(p.ate ? { p_ate: p.ate } : {}),
    ...(p.busca?.trim() ? { p_busca: p.busca.trim() } : {}),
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
