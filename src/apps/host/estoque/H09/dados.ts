// H09 · leituras e gravações: busca do produto, saldo, entrada/saída (RPC em transação) e senha do supervisor.
import { autorizadores, autorizar, buscarProdutos, estoqueEntrada, estoqueSaida, produtoDetalhe } from '@/lib/rpc'
import type { LocalEstoque, TipoMovimento } from './regras'

/** O que a tela precisa do produto: nome, códigos, saldos dos dois locais e custo atual. */
export interface ProdutoMov {
  id: string
  descricao: string
  codigo_formatado: string
  codigo_barras: string | null
  unidade: string
  frente: number
  fundo: number
  /** Custo atual (só vem pelo cadastro; a busca não traz). */
  custo: number | null
}

export async function buscar(lojaId: string, texto: string): Promise<ProdutoMov[]> {
  const linhas = await buscarProdutos({ p_loja_id: lojaId, p_texto: texto.trim(), p_limite: 8 })
  return linhas.map((l) => ({
    id: l.id,
    descricao: l.descricao,
    codigo_formatado: l.codigo_formatado,
    codigo_barras: l.codigo_barras,
    unidade: l.unidade,
    frente: Number(l.frente),
    fundo: Number(l.fundo),
    custo: null,
  }))
}

/** Produto com os saldos atuais da loja (produto_detalhe). */
export async function carregar(lojaId: string, produtoId: string): Promise<ProdutoMov> {
  const p = await produtoDetalhe({ p_loja_id: lojaId, p_produto_id: produtoId })
  return {
    id: p.id,
    descricao: p.descricao,
    codigo_formatado: p.codigo_formatado,
    codigo_barras: p.codigo_barras,
    unidade: p.unidade,
    frente: Number(p.frente),
    fundo: Number(p.fundo),
    custo: Number(p.custo),
  }
}

export interface Lancamento {
  lojaId: string
  produtoId: string
  local: LocalEstoque
  quantidade: number
  motivo: string
  observacao: string
  custo: number | null
}

/** Entrada ou saída manual. `token` = autorização de quem tem a permissão (senha do supervisor). */
export async function lancar(tipo: TipoMovimento, l: Lancamento, token: string | null): Promise<string> {
  const base = {
    p_loja_id: l.lojaId,
    p_produto_id: l.produtoId,
    p_local: l.local,
    p_quantidade: l.quantidade,
    p_motivo: l.motivo,
    p_observacao: l.observacao.trim() || undefined,
    p_token: token ?? undefined,
  }
  if (tipo === 'entrada') return await estoqueEntrada({ ...base, p_custo_unitario: l.custo ?? undefined })
  return await estoqueSaida(base)
}

export interface QuemAutoriza {
  id: string
  nome: string
  perfil: string
}

export async function listarAutorizadores(acao: string, lojaId: string): Promise<QuemAutoriza[]> {
  return await autorizadores({ p_acao: acao, p_loja_id: lojaId })
}

export async function pedirToken(acao: string, autorizadorId: string, senha: string, motivo: string): Promise<string> {
  return await autorizar({ p_acao: acao, p_autorizador_id: autorizadorId, p_senha: senha, p_motivo: motivo })
}
