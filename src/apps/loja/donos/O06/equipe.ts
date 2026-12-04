/*
  Regras de apresentação e de conferência da Equipe (O06). Nenhum valor de dinheiro é calculado aqui: vendido, comissão a
  pagar e meta vêm do banco (donos_equipe). O que a tela faz é ordenar, mostrar o percentual da meta e, depois de uma
  resposta perdida, comparar a lista de antes com a de depois (as RPCs desta área não têm p_uuid_local).
*/
import { donosEquipe } from '@/lib/rpc'
import type { ColaboradorEquipe } from '../_comum/dados'

const ERRO = 'O banco devolveu a equipe incompleta. Tente de novo'
const numero = (v: unknown) => typeof v === 'number' && Number.isFinite(v)

/** Confere o que o banco devolveu: lista que não é lista, ou número que não é número, é erro de leitura, nunca equipe vazia ou R$ 0,00. */
export function validarEquipe(r: unknown): ColaboradorEquipe[] {
  if (!Array.isArray(r)) throw new Error(ERRO)
  for (const c of r as Partial<ColaboradorEquipe>[]) {
    const ok =
      c &&
      typeof c.id === 'string' &&
      typeof c.nome === 'string' &&
      typeof c.slug === 'string' &&
      typeof c.loja === 'string' &&
      typeof c.ativo === 'boolean' &&
      numero(c.meta_mensal) &&
      numero(c.comissao_pct) &&
      numero(c.vendido) &&
      numero(c.pedidos) &&
      numero(c.comissao_a_pagar) &&
      Array.isArray(c.tarefas)
    if (!ok) throw new Error(ERRO)
  }
  return r as ColaboradorEquipe[]
}

/** donos_equipe de um período (hoje, semana, mes, ano), conferido. Todas as lojas que quem pergunta enxerga. */
export async function lerEquipe(periodo: string): Promise<ColaboradorEquipe[]> {
  return validarEquipe(await donosEquipe({ p_periodo: periodo }))
}

export interface ColaboradorNaLista {
  colaborador: ColaboradorEquipe
  /** 1º, 2º… entre os ativos pelo vendido no período; null para inativo. */
  posicao: number | null
}

/** Ativos por vendido (maior primeiro; empate pelo nome), depois os inativos. */
export function ordenarPorVendas(lista: ColaboradorEquipe[]): ColaboradorNaLista[] {
  const porNome = (a: ColaboradorEquipe, b: ColaboradorEquipe) => a.nome.localeCompare(b.nome, 'pt-BR')
  const ativos = lista.filter((c) => c.ativo).sort((a, b) => Math.round(b.vendido * 100) - Math.round(a.vendido * 100) || porNome(a, b))
  const inativos = lista.filter((c) => !c.ativo).sort(porNome)
  return [...ativos.map((colaborador, i) => ({ colaborador, posicao: i + 1 })), ...inativos.map((colaborador) => ({ colaborador, posicao: null }))]
}

/** Quanto da meta o vendido do mês representa, em % inteiro (pode passar de 100). null quando não há meta. */
export function percentualDaMeta(vendidoNoMes: number, meta: number): number | null {
  if (!(meta > 0)) return null
  return Math.round((vendidoNoMes / meta) * 100)
}

/** 5 → "5" · 5.5 → "5,5" (percentual como o banco guarda, sem casas sobrando). */
export function formatarPercentual(n: number): string {
  return String(Math.round(n * 100) / 100).replace('.', ',')
}

/** Mesma regra do banco (salvar_colaborador): PIN de 4 a 6 números. */
export const PIN_VALIDO = /^\d{4,6}$/
export const TEXTO_PIN = 'PIN com 4 a 6 números'
/** Mesma regra do banco: link com 2 a 30 letras minúsculas, números ou traço. */
export const SLUG_VALIDO = /^[a-z0-9-]{2,30}$/
export const TEXTO_SLUG = 'Link com 2 a 30 letras, números ou traço'

/** O que o banco recebe em salvar_colaborador (p_dados). Chaves ausentes não mudam nada no banco. */
export interface DadosColaborador {
  nome: string
  /** Sigla da loja: PNZ ou LEM. */
  loja: string
  slug?: string
  pin?: string
  meta_mensal?: number
  /** null devolve a comissão da loja. */
  comissao_pct?: number | null
  cor?: string
  ativo?: boolean
}

/** Cores do círculo do colaborador (as três do protótipo, em hex como o banco guarda). */
export const CORES_COLABORADOR = [
  { valor: '#34925e', rotulo: 'Verde' },
  { valor: '#ffbe00', rotulo: 'Amarelo' },
  { valor: '#c62f32', rotulo: 'Vermelho' },
]

/** "5" · "5,5" → 5.5; vazio → undefined; fora de 0 a 50 ou ilegível → null (o banco recusa acima de 50). */
export function lerPercentual(texto: string): number | null | undefined {
  const t = texto.trim().replace('%', '').replace(',', '.')
  if (!t) return undefined
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  const n = Number(t)
  return n >= 0 && n <= 50 ? n : null
}

const cent = (n: number) => Math.round(n * 100)
const mesmo = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export type ConferenciaColaborador = 'gravado' | 'nao_gravou' | 'indefinida'

/** Colaborador novo, resposta perdida: gravou se agora há um com esse nome nessa loja que não estava na lista de antes. */
export function conferirColaboradorNovo(dados: Pick<DadosColaborador, 'nome' | 'loja'>, antes: ColaboradorEquipe[], depois: ColaboradorEquipe[] | null): ConferenciaColaborador {
  if (!depois) return 'indefinida'
  const jaHavia = new Set(antes.map((c) => c.id))
  return depois.some((c) => !jaHavia.has(c.id) && c.loja === dados.loja && mesmo(c.nome, dados.nome)) ? 'gravado' : 'nao_gravou'
}

export type ConferenciaComissao = 'paga' | 'nao_gravou' | 'indefinida'

/** Pagar comissões, resposta perdida: zerou, foi paga; igual, não foi; qualquer outro valor não prova nada. */
export function conferirComissao(antes: number, id: string, depois: ColaboradorEquipe[] | null): ConferenciaComissao {
  const c = depois?.find((x) => x.id === id)
  if (!c) return 'indefinida'
  if (cent(c.comissao_a_pagar) === 0 && cent(antes) > 0) return 'paga'
  return cent(c.comissao_a_pagar) === cent(antes) ? 'nao_gravou' : 'indefinida'
}

export type ConferenciaTarefa = 'gravada' | 'nao_gravou' | 'indefinida'

/** Tarefa nova, resposta perdida: gravou se agora há mais tarefas com esse texto para o colaborador do que antes. */
export function conferirTarefaNova(texto: string, colaboradorId: string, antes: ColaboradorEquipe[], depois: ColaboradorEquipe[] | null): ConferenciaTarefa {
  if (!depois) return 'indefinida'
  const n = (l: ColaboradorEquipe[]) => l.find((c) => c.id === colaboradorId)?.tarefas.filter((t) => mesmo(t.texto, texto)).length ?? 0
  return n(depois) > n(antes) ? 'gravada' : 'nao_gravou'
}
