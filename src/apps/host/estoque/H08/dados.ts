// H08 · leituras e gravações da tela. Gravação só por RPC (src/lib/rpc); leitura direta só de tabela com RLS.
import { gerarCodigoBarras, paraErroRpc, produtoDetalhe, salvarCategoria, salvarMarca, salvarProduto } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import type { ProdutoDetalhe } from '@/lib/rpc/tipos-retorno'
import type { Json } from '@/lib/supabase/tipos'
import type { CategoriaFiscal } from './regras'

export type { ProdutoDetalhe }

export interface Opcao {
  id: string
  nome: string
}

export interface CodigoRtc {
  codigo: string
  descricao: string | null
}

export interface Cadastros {
  categorias: CategoriaFiscal[]
  marcas: Opcao[]
  fornecedores: Opcao[]
  cst: CodigoRtc[]
  cclass: CodigoRtc[]
}

export interface RegistroPreco {
  criado_em: string
  de: number | null
  para: number
  usuario: string | null
}

async function lista<T>(promessa: PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const { data, error } = await promessa
  if (error) throw paraErroRpc(error)
  return data ?? []
}

/** Categorias (com os padrões fiscais), marcas, fornecedores e as tabelas da reforma (CST e cClassTrib). */
export async function carregarCadastros(): Promise<Cadastros> {
  const [categorias, marcas, fornecedores, rtc] = await Promise.all([
    lista(
      supabase
        .from('categorias')
        .select('id, nome, ncm_sugerido, cest_sugerido, cfop_padrao, csosn_padrao, ativa')
        .eq('ativa', true)
        .order('nome'),
    ),
    lista(supabase.from('marcas').select('id, nome').order('nome')),
    lista(supabase.from('fornecedores').select('id, razao_social').is('excluido_em', null).order('razao_social')),
    // A tabela da reforma pode ainda não ter sido carregada (H25): sem ela, os campos aceitam o código digitado.
    lista(supabase.from('tabelas_rtc').select('tabela, codigo, descricao').in('tabela', ['cst', 'cclass_trib']).order('codigo')).catch(
      () => [] as { tabela: string; codigo: string; descricao: string | null }[],
    ),
  ])
  return {
    categorias: categorias.map((c) => ({
      id: c.id,
      nome: c.nome,
      ncm_sugerido: c.ncm_sugerido,
      cest_sugerido: c.cest_sugerido,
      cfop_padrao: c.cfop_padrao,
      csosn_padrao: c.csosn_padrao,
    })),
    marcas: marcas.map((m) => ({ id: m.id, nome: m.nome })),
    fornecedores: fornecedores.map((f) => ({ id: f.id, nome: f.razao_social })),
    cst: rtc.filter((r) => r.tabela === 'cst').map((r) => ({ codigo: r.codigo, descricao: r.descricao })),
    cclass: rtc.filter((r) => r.tabela === 'cclass_trib').map((r) => ({ codigo: r.codigo, descricao: r.descricao })),
  }
}

export async function carregarProduto(produtoId: string, lojaId: string): Promise<ProdutoDetalhe> {
  return await produtoDetalhe({ p_produto_id: produtoId, p_loja_id: lojaId })
}

/** Histórico de preço (toda mudança do preço de venda: data, de, para, usuário), mais novo primeiro. */
export async function carregarHistoricoPreco(produtoId: string): Promise<RegistroPreco[]> {
  const linhas = await lista(
    supabase
      .from('historico_preco')
      .select('criado_em, de, para, usuario:usuarios(nome)')
      .eq('produto_id', produtoId)
      .order('criado_em', { ascending: false })
      .limit(24),
  )
  return linhas.map((l) => {
    const u = (l as { usuario?: { nome: string } | { nome: string }[] | null }).usuario
    const nome = Array.isArray(u) ? u[0]?.nome : u?.nome
    return { criado_em: l.criado_em, de: l.de, para: l.para, usuario: nome ?? null }
  })
}

export async function gerarCodigo(): Promise<string> {
  return await gerarCodigoBarras()
}

/** Acha a marca pelo nome; se não existe, cadastra (salvar_marca recusa nome repetido). */
export async function idDaMarca(nome: string, marcas: Opcao[]): Promise<string | null> {
  const n = nome.trim()
  if (!n) return null
  const existente = marcas.find((m) => m.nome.toLocaleLowerCase('pt-BR') === n.toLocaleLowerCase('pt-BR'))
  if (existente) return existente.id
  return await salvarMarca({ p_id: null as unknown as string, p_nome: n })
}

export async function gravarProduto(id: string | null, dados: Record<string, unknown>, lojaId: string): Promise<string> {
  return await salvarProduto({ p_id: id as unknown as string, p_dados: dados as Json, p_loja_id: lojaId })
}

export interface NovaCategoria {
  id: string | null
  nome: string
  ncm: string
  cest: string
  cfop: string
  csosn: string
}

export async function gravarCategoria(c: NovaCategoria): Promise<string> {
  const vazioNulo = (s: string) => (s.replace(/\D/g, '') ? s.replace(/\D/g, '') : undefined)
  return await salvarCategoria({
    p_id: c.id as unknown as string,
    p_nome: c.nome.trim(),
    p_ncm_sugerido: vazioNulo(c.ncm),
    p_cest_sugerido: vazioNulo(c.cest),
    p_cfop_padrao: vazioNulo(c.cfop),
    p_csosn_padrao: vazioNulo(c.csosn),
  })
}
