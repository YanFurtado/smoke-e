// Leituras e gravações da H04, todas pelo contrato do banco (src/lib/rpc). Nada de valor é calculado na tela.
import {
  agora,
  clientesContagens,
  clientesLista,
  clientesQuadros,
  fichaCliente,
  salvarRegrasEtiquetas,
  type FichaCliente,
} from '@/lib/rpc'
import { lerContagens, lerLinha, lerQuadros, type Contagens, type FiltroCliente, type LinhaCliente, type Quadros, type RegrasEtiquetas } from './regras'

export const TAMANHO_PAGINA = 100

export interface Resumo {
  quadros: Quadros
  contagens: Contagens
  agora: string
}

/** Quadros do topo, contagem de cada filtro e a hora do servidor. */
export async function carregarResumo(lojaId: string): Promise<Resumo> {
  const [q, c, a] = await Promise.all([clientesQuadros({ p_loja_id: lojaId }), clientesContagens(), agora()])
  return { quadros: lerQuadros(q), contagens: lerContagens(c as unknown as Record<FiltroCliente, unknown>), agora: String(a) }
}

/** Uma página da tabela. A resposta cheia (tamanho = limite) diz que pode haver mais. */
export async function carregarPagina(filtro: FiltroCliente, busca: string, deslocamento: number): Promise<LinhaCliente[]> {
  const b = busca.trim()
  const linhas = await clientesLista({ p_filtro: filtro, ...(b ? { p_busca: b } : {}), p_limite: TAMANHO_PAGINA, p_offset: deslocamento })
  return (linhas ?? []).map(lerLinha)
}

export async function carregarFicha(clienteId: string): Promise<FichaCliente> {
  return await fichaCliente({ p_cliente_id: clienteId })
}

/** Salva as regras das etiquetas; o banco recalcula todos os clientes. */
export async function gravarRegras(regras: RegrasEtiquetas, token: string | null): Promise<void> {
  await salvarRegrasEtiquetas({ p_dados: { ...regras }, ...(token ? { p_token: token } : {}) })
}
