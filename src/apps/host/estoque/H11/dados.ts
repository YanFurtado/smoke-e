// H11 · Rastrear produto: cabeçalho do produto (RPC produto_detalhe) e linha do tempo (RPC rastrear_produto).
import { hoje, produtoDetalhe, rastrearProduto } from '@/lib/rpc'
import type { LocalEstoque } from '../_comum/locais'
import type { Movimento } from './regras'

export interface ProdutoRastreio {
  id: string
  codigo_formatado: string
  descricao: string
  codigo_barras: string | null
  categoria: string | null
  marca: string | null
  foto_path: string | null
  criado_em: string
  frente: number
  fundo: number
  minimo_frente: number
  minimo_fundo: number
}

/** Data do servidor (hora da loja): o fim do período nunca passa dela. */
export async function dataDeHoje(): Promise<string> {
  return String(await hoje()).slice(0, 10)
}

export async function carregarProduto(lojaId: string, produtoId: string): Promise<ProdutoRastreio> {
  const p = await produtoDetalhe({ p_loja_id: lojaId, p_produto_id: produtoId })
  return {
    id: p.id,
    codigo_formatado: p.codigo_formatado,
    descricao: p.descricao,
    codigo_barras: p.codigo_barras,
    categoria: p.categoria,
    marca: p.marca,
    foto_path: p.foto_path,
    criado_em: p.criado_em,
    frente: Number(p.frente),
    fundo: Number(p.fundo),
    minimo_frente: Number(p.minimo_frente),
    minimo_fundo: Number(p.minimo_fundo),
  }
}

/** Tudo o que movimentou o produto na loja entre as datas (hora da loja), do mais novo ao mais velho. */
export async function rastrear(lojaId: string, produtoId: string, de: string, ate: string): Promise<Movimento[]> {
  const linhas = await rastrearProduto({ p_loja_id: lojaId, p_produto_id: produtoId, p_de: de, p_ate: ate })
  return linhas.map((l) => ({
    id: l.id,
    criado_em: l.criado_em,
    tipo: l.tipo,
    local: l.local as LocalEstoque,
    quantidade: Number(l.quantidade),
    saldo_antes: Number(l.saldo_antes),
    saldo_depois: Number(l.saldo_depois),
    motivo: l.motivo || null,
    observacao: l.observacao || null,
    documento: l.documento || null,
    origem_tabela: l.origem_tabela || null,
    origem_id: l.origem_id || null,
    usuario: l.usuario || null,
    // coluna sequencial do banco (pedida ao pdv-banco); enquanto não vier, undefined e a conferência usa o horário
    seq: (l as { seq?: number | string | null }).seq != null ? Number((l as { seq?: number | string }).seq) : null,
  }))
}
