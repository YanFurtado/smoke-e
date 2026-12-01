// D19 · contas da tela de devolução. O banco refaz tudo em registrar_devolucao (valor pago de fato, abatimento das
// parcelas, reembolso, senha, prazo); aqui é para mostrar antes de confirmar o que vai acontecer.
import { arredondar } from '../D18/regras'

export { creditoDaTroca as valorDosItens, dataDoServidor } from '../D18/regras'

export interface Parcela {
  parcela: number
  total_parcelas: number
  vencimento: string
  principal_aberto: number
  situacao: string
}

export interface LinhaParcela {
  parcela: number
  totalParcelas: number
  vencimento: string
  emAberto: number
  depois: number
}

/**
 * P10: a devolução de venda a prazo abate a parcela em aberto mais nova (vencimento e parcela, do maior para o menor) e,
 * se passar do saldo dela, a anterior. Só o que passa de todo o saldo em aberto volta ao cliente. Mesma ordem de
 * interno.abater_parcelas (0600_prazo.sql); a tela mostra em ordem de parcela.
 */
export function abatimentoDasParcelas(titulos: Parcela[], valor: number): { linhas: LinhaParcela[]; abatido: number; volta: number } {
  const abertas = titulos.filter((t) => t.situacao === 'aberto')
  let resto = arredondar(Math.max(valor, 0))
  const depois = new Map<number, number>()
  const novaPrimeiro = [...abertas].sort((a, b) => (a.vencimento === b.vencimento ? b.parcela - a.parcela : a.vencimento < b.vencimento ? 1 : -1))
  for (const t of novaPrimeiro) {
    const a = Math.min(resto, t.principal_aberto)
    if (a <= 0) {
      depois.set(t.parcela, t.principal_aberto)
      continue
    }
    depois.set(t.parcela, arredondar(t.principal_aberto - a))
    resto = arredondar(resto - a)
  }
  const linhas = abertas
    .slice()
    .sort((a, b) => a.parcela - b.parcela)
    .map((t) => ({ parcela: t.parcela, totalParcelas: t.total_parcelas, vencimento: t.vencimento, emAberto: t.principal_aberto, depois: depois.get(t.parcela) ?? t.principal_aberto }))
  const abatido = arredondar(Math.max(valor, 0) - resto)
  return { linhas, abatido, volta: resto }
}

/** Passou do prazo de troca e devolução: o banco compara a data de hoje do servidor com a data limite. */
export function foraDoPrazo(hoje: string | null, dataLimite: string | null): boolean {
  return !!hoje && !!dataLimite && hoje.slice(0, 10) > dataLimite.slice(0, 10)
}

/** Chave da senha que o banco vai pedir: fora do prazo é sempre do supervisor; senão, só se Configurações pede senha na devolução. */
export function acaoDaSenha(fora: boolean, pedeSenha: boolean): string | undefined {
  return fora ? 'venda.troca_fora_prazo' : pedeSenha ? 'venda.devolucao_autorizar' : undefined
}

export interface OpcaoReembolso {
  /** Chave da opção na tela. */
  id: string
  rotulo: string
  forma: 'dinheiro' | 'credito_cliente' | 'forma'
  formaId?: string
}

export type ModoReembolso = 'escolher' | 'dinheiro' | 'credito_cliente' | 'forma_original'

interface PagamentoDaVenda {
  forma_id: string
  forma: string
  tipo: string
  ativo: boolean
}

const DINHEIRO: OpcaoReembolso = { id: 'dinheiro', rotulo: 'Dinheiro', forma: 'dinheiro' }
const CREDITO: OpcaoReembolso = { id: 'credito_cliente', rotulo: 'Crédito do cliente', forma: 'credito_cliente' }

/** As formas em que a venda foi paga (Pix, Débito, Crédito), cada uma uma vez; PRAZO e Crédito do cliente da venda não voltam por si. */
function formasPagas(pagamentos: PagamentoDaVenda[]): OpcaoReembolso[] {
  const vistas = new Set<string>()
  const formas: OpcaoReembolso[] = []
  for (const p of pagamentos) {
    if (!p.ativo || p.tipo === 'prazo' || p.tipo === 'credito_cliente' || p.tipo === 'dinheiro' || vistas.has(p.forma_id)) continue
    vistas.add(p.forma_id)
    formas.push({ id: `forma:${p.forma_id}`, rotulo: p.forma, forma: 'forma', formaId: p.forma_id })
  }
  return formas
}

/**
 * Configurações › Troca e devolução › Forma de reembolso decide o que a tela oferece:
 * - escolher: Dinheiro, as formas em que a venda foi paga e Crédito do cliente;
 * - dinheiro / credito_cliente: só essa;
 * - forma_original: só as formas em que a venda foi paga (dinheiro conta como a forma de quem pagou em dinheiro); venda sem
 *   forma de volta (toda a prazo ou em crédito) cai em Dinheiro, que é o que sobra para devolver.
 */
export function opcoesDeReembolso(pagamentos: PagamentoDaVenda[], modo: ModoReembolso = 'escolher'): OpcaoReembolso[] {
  if (modo === 'dinheiro') return [DINHEIRO]
  if (modo === 'credito_cliente') return [CREDITO]
  const formas = formasPagas(pagamentos)
  if (modo === 'forma_original') {
    const pagouEmDinheiro = pagamentos.some((p) => p.ativo && p.tipo === 'dinheiro')
    const originais = [...(pagouEmDinheiro ? [DINHEIRO] : []), ...formas]
    return originais.length > 0 ? originais : [DINHEIRO]
  }
  return [DINHEIRO, ...formas, CREDITO]
}

export interface DevolucaoDaVenda {
  id: string
  valorTotal: number
}

/** A devolução que uma tentativa sem resposta pode ter gravado: uma nova, do mesmo valor, que não existia antes. */
export function devolucaoGravada<T extends DevolucaoDaVenda>(antes: DevolucaoDaVenda[], depois: T[], valor: number): T | null {
  const ids = new Set(antes.map((d) => d.id))
  return depois.find((d) => !ids.has(d.id) && arredondar(d.valorTotal) === arredondar(valor)) ?? null
}

/** Erros em que não dá para saber se o banco gravou (sem resposta, erro do servidor depois de enviado). */
export const CODIGOS_INCERTOS = ['sem_conexao', 'erro_servidor']

export function motivoDaSenha(acao: string | undefined, numeroVenda: number): string {
  const dav = `DAV ${String(numeroVenda).padStart(6, '0')}`
  return acao === 'venda.troca_fora_prazo' ? `Devolução fora do prazo (${dav})` : `Devolução do ${dav}`
}

/** As duas contas (a da tela e a de parcelas relidas) abatem o mesmo em cada parcela e devolvem o mesmo ao cliente. */
export function mesmoAbatimento(a: { linhas: LinhaParcela[]; abatido: number; volta: number }, b: { linhas: LinhaParcela[]; abatido: number; volta: number }): boolean {
  return (
    a.abatido === b.abatido &&
    a.volta === b.volta &&
    a.linhas.length === b.linhas.length &&
    a.linhas.every((l, i) => l.parcela === b.linhas[i].parcela && l.emAberto === b.linhas[i].emAberto && l.depois === b.linhas[i].depois)
  )
}
