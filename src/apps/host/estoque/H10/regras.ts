// H10 · Transferências: contas e textos puros (sem banco), testados à parte.
import type { ItemTransf, Transferencia } from './dados'

/** Número da transferência como aparece na tela e no romaneio: TR-000184. */
export const codigoTr = (numero: number) => `TR-${String(numero).padStart(6, '0')}`

export type SituacaoTransf = 'feita' | 'parcial' | 'desfeita'

/** Unidades, valor a custo e itens: só o que foi transferido de fato; o desfeito vai à parte. */
export function totais(t: Pick<Transferencia, 'itens'>) {
  const feitos = t.itens.filter((i) => !i.desfeito_em)
  const desfeitos = t.itens.filter((i) => i.desfeito_em)
  const soma = (l: ItemTransf[], f: (i: ItemTransf) => number) => l.reduce((s, i) => s + f(i), 0)
  return {
    feitos,
    desfeitos,
    unidades: soma(feitos, (i) => i.quantidade),
    valor: arredondar(soma(feitos, (i) => i.quantidade * i.custo_unitario)),
    unidadesDesfeitas: soma(desfeitos, (i) => i.quantidade),
    valorDesfeito: arredondar(soma(desfeitos, (i) => i.quantidade * i.custo_unitario)),
  }
}

/** Centavos exatos: 12 × 2,6 não pode virar 31,200000000000003. */
export const arredondar = (n: number) => Math.round(n * 100) / 100

export function situacaoDe(t: Pick<Transferencia, 'itens'>): SituacaoTransf {
  const { feitos, desfeitos } = totais(t)
  if (desfeitos.length === 0) return 'feita'
  return feitos.length === 0 ? 'desfeita' : 'parcial'
}

export const ROTULO_SITUACAO: Record<SituacaoTransf, string> = { feita: 'Feita', parcial: 'Desfeita em parte', desfeita: 'Desfeita' }

/** Soma do que foi desfeito na lista inteira (nota do quadro "Valor a custo"). */
export function somaDesfeitos(lista: Transferencia[]) {
  const t = lista.map(totais)
  return {
    unidades: t.reduce((s, x) => s + x.unidadesDesfeitas, 0),
    valor: arredondar(t.reduce((s, x) => s + x.valorDesfeito, 0)),
  }
}

export type Rota = 'todas' | 'fundo-frente' | 'frente-fundo'

export const daRota = (t: Pick<Transferencia, 'origem'>, r: Rota) => r === 'todas' || (r === 'fundo-frente' ? t.origem === 'fundo' : t.origem === 'frente')

/** Busca por número (TR-000184, 184), produto, código de barras, código ou usuário. */
export function combina(t: Transferencia, texto: string): boolean {
  const q = texto.trim().toLowerCase()
  if (!q) return true
  const numero = q.replace(/^tr-?/, '')
  if (/^\d+$/.test(numero) && String(t.numero).includes(numero.replace(/^0+/, '') || '0')) return true
  if ((t.usuario ?? '').toLowerCase().includes(q)) return true
  return t.itens.some((i) => i.descricao.toLowerCase().includes(q) || (i.codigo_barras ?? '').startsWith(q) || String(i.codigo).padStart(6, '0').includes(q))
}

export const MOTIVOS_DESFAZER = ['Quantidade errada', 'Produto errado', 'Lançado a mais', 'Contagem refeita', 'Outro'] as const

/** Texto que vai para o banco: motivo escolhido e, se houver, a observação. "Outro" exige observação. */
export function montarMotivo(motivo: string, observacao: string): { texto?: string; erro?: string } {
  const m = motivo.trim()
  const o = observacao.trim()
  if (!m) return { erro: 'Escolha o motivo' }
  if (m === 'Outro' && !o) return { erro: 'Conte o motivo na observação' }
  return { texto: o ? `${m} · ${o}` : m }
}

const DATA = /^\d{4}-\d{2}-\d{2}$/

/** Período da URL: fim nunca depois de hoje, início nunca depois do fim, data torta vira hoje. */
export function periodoDaUrl(de: string | null, ate: string | null, hoje: string): { de: string; ate: string } {
  const a0 = ate && DATA.test(ate) ? ate : hoje
  const fim = a0 > hoje ? hoje : a0
  const d0 = de && DATA.test(de) ? de : hoje
  return { de: d0 > fim ? fim : d0, ate: fim }
}
