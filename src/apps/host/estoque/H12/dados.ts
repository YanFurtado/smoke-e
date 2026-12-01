// H12 · leitura do arquivo, RPCs de ler e dar entrada na nota, busca de produto e cadastro de produto novo.
// Quem lê o XML é o banco (ler_xml_compra) e quem grava é o banco (importar_xml_compra, uma transação só).
import { hoje, importarXmlCompra, lerXmlCompra, salvarProduto } from '@/lib/rpc'
import type { XmlCompraLido } from '@/lib/rpc/tipos-retorno'
import { buscar, type ProdutoMov } from '../H09/dados'
import type { LocalEstoque } from '../_comum/locais'

export type { ProdutoMov, XmlCompraLido }

export const TAMANHO_MAXIMO = 5 * 1024 * 1024

/** Data do servidor (hora da loja): base do vencimento quando a nota não traz emissão. */
export async function dataDeHoje(): Promise<string> {
  return String(await hoje()).slice(0, 10)
}

/**
 * Texto do arquivo XML. NF-e costuma ser UTF-8, mas pode declarar ISO-8859-1: lê os bytes e decodifica pelo que o
 * próprio arquivo declara, senão os acentos do fornecedor e dos produtos saem trocados.
 */
export async function lerArquivoXml(arquivo: File): Promise<string> {
  if (arquivo.size > TAMANHO_MAXIMO) throw new Error('Arquivo grande demais para uma nota (máximo 5 MB)')
  const bytes = new Uint8Array(await arquivo.arrayBuffer())
  const inicio = new TextDecoder('latin1').decode(bytes.slice(0, 200))
  const declarado = /<\?xml[^>]*encoding\s*=\s*["']([\w-]+)["']/i.exec(inicio)?.[1]?.toLowerCase()
  let texto: string
  try {
    texto = new TextDecoder(declarado && declarado !== 'utf-8' ? declarado : 'utf-8').decode(bytes)
  } catch {
    texto = new TextDecoder('utf-8').decode(bytes)
  }
  // O texto já está decodificado: a declaração do arquivo (ISO-8859-1, por exemplo) não vale mais e o banco leria errado.
  return texto.replace(/^\uFEFF/, '').replace(/^(\s*<\?xml[^>]*?\bencoding\s*=\s*)(["'])[\w.-]+\2/i, '$1$2UTF-8$2')
}

export async function lerNota(lojaId: string, xml: string): Promise<XmlCompraLido> {
  return await lerXmlCompra({ p_loja_id: lojaId, p_xml: xml })
}

export async function procurarProdutos(lojaId: string, texto: string): Promise<ProdutoMov[]> {
  return await buscar(lojaId, texto)
}

export interface DadosEntrada {
  lojaId: string
  xml: string
  itens: { n_item: number; produto_id: string | null }[]
  destino: LocalEstoque
  vencimento: string
}

/** Dá entrada na nota (id da nota). Número + CNPJ repetido, item fracionado ou local inválido voltam como erro do banco. */
export async function darEntrada(d: DadosEntrada): Promise<string> {
  return await importarXmlCompra({ p_loja_id: d.lojaId, p_xml: d.xml, p_itens: d.itens, p_destino: d.destino, p_vencimento: d.vencimento })
}

export interface ProdutoNovo {
  descricao: string
  codigo_barras: string
  unidade: string
  custo: number
  preco_venda: number
  ncm?: string
  cest?: string
  origem?: number | null
}

/**
 * Cadastra o produto que veio na nota, fora do site (`visivel_site: false`) até alguém completar os dados fiscais
 * no cadastro (H08). NCM, CEST e origem vão se vierem preenchidos; CSOSN, CFOP e o resto ficam para o H08.
 */
export async function cadastrarProduto(lojaId: string, p: ProdutoNovo, token: string | null): Promise<string> {
  return await salvarProduto({
    p_id: null as unknown as string,
    p_loja_id: lojaId,
    p_token: token ?? undefined,
    p_dados: {
      descricao: p.descricao.trim(),
      codigo_barras: p.codigo_barras.trim() || null,
      unidade: p.unidade,
      custo: p.custo,
      preco_venda: p.preco_venda,
      visivel_site: false,
      ...(p.ncm ? { ncm: p.ncm } : {}),
      ...(p.cest ? { cest: p.cest } : {}),
      ...(p.origem != null ? { origem: p.origem } : {}),
    },
  })
}
