// Dados falsos do D15 para Vitest e Playwright (respostas de ficha_cliente e historico_cliente), os do desenho.
// historicoFalso imita o período e a busca de public.historico_cliente (mesma regra do SQL, em miniatura).
import type { FichaCliente, HistoricoCliente } from '@/lib/rpc'
import { FICHAS } from '../D13/dados-teste'

export const SERVIDOR_EXEMPLO = '2026-11-24T17:42:08-03:00'

export const CPF_MARIANA = '12345678909'

export const FICHA_MARIANA: FichaCliente = {
  ...FICHAS['c-mariana'],
  email: 'mari.alb@gmail.com',
  nascimento: '1997-11-27',
  aniversario: { dias: 3, completa: 29 },
  credito_saldo: 12,
}

type Compra = HistoricoCliente['meses'][number]['compras'][number]
type Item = Compra['itens'][number]

const item = (codigo: number, descricao: string, quantidade: number, preco_unitario: number): Item => ({
  codigo,
  descricao,
  quantidade,
  preco_unitario,
  total: Math.round(quantidade * preco_unitario * 100) / 100,
})

const SEDA = item(6264, 'Seda Zomo King Size Brown', 2, 5)
const PAPELITO = item(4120, 'Papelito Marrom c/ Piteira + Bandeja', 1, 15)
const ISQUEIRO = item(2210, 'Isqueiro Clipper Largo Estampado', 1, 14)
const ESSENCIA = item(5514, 'Essência Zomo Love 66 50 g', 2, 18)
const PITEIRA = item(7702, 'Piteira de vidro Squadafum 6 mm', 1, 25)

const compra = (n: number, quando: string, total: number, pagamento: string, itens: Item[], desconto = 0, operador = 'Arthur'): Compra => ({
  venda_id: `v-${n}`,
  tipo: 'dav',
  numero: n,
  finalizada_em: quando,
  total,
  desconto,
  operador,
  pagamento,
  itens,
})

const m = (n: number, quando: string, total: number, pagamento: string) => compra(n, quando, total, pagamento, [item(6264, 'Seda Zomo King Size Brown', 1, total)])

export const COMPRAS: Compra[] = [
  compra(1431, '2026-11-21T17:12:00-03:00', 95, 'Pix + Dinheiro + Crédito do cliente', [SEDA, PAPELITO, ISQUEIRO, ESSENCIA, PITEIRA], 5),
  m(1302, '2026-11-14T10:40:00-03:00', 62, 'Pix'),
  m(1188, '2026-11-07T18:05:00-03:00', 118.4, 'Crédito'),
  m(1095, '2026-11-02T16:22:00-03:00', 37, 'Dinheiro'),
  m(1067, '2026-10-31T15:48:00-03:00', 45, 'Pix'),
  m(952, '2026-10-24T11:02:00-03:00', 87.5, 'Débito'),
  m(871, '2026-10-17T17:30:00-03:00', 79.9, 'Pix'),
  m(790, '2026-10-10T14:00:00-03:00', 120, 'Crédito'),
  m(702, '2026-10-03T10:15:00-03:00', 54.5, 'Pix'),
  m(310, '2025-03-14T09:30:00-03:00', 40, 'Dinheiro'),
]

const GASTO_POR_MES: HistoricoCliente['gasto_por_mes'] = [
  ['2025-12', 150],
  ['2026-01', 212],
  ['2026-02', 190],
  ['2026-03', 240],
  ['2026-04', 175],
  ['2026-05', 255],
  ['2026-06', 270],
  ['2026-07', 245],
  ['2026-08', 290],
  ['2026-09', 270],
  ['2026-10', 386.9],
  ['2026-11', 312.4],
].map(([mes, total]) => ({ mes: mes as string, total: total as number }))

const TOP: HistoricoCliente['top_produtos'] = [
  ['Seda Zomo King Size Brown', 38],
  ['Essência Zomo Love 66 50 g', 21],
  ['Carvão de coco Zomo 1 kg', 12],
  ['Papelito Marrom c/ Piteira', 9],
  ['Isqueiro Clipper Largo', 6],
  ['Piteira de vidro Squadafum', 5],
  ['OCB King Size Slim Premium', 5],
  ['Seda Zomo King Size Rosa', 4],
  ['Bandeja Bem Bolado média', 2],
  ['Dichavador metal 4 partes', 2],
].map(([descricao, quantidade]) => ({ descricao: descricao as string, quantidade: quantidade as number, total: (quantidade as number) * 10 }))

const COMO_PAGA: HistoricoCliente['como_paga'] = [
  { forma: 'Pix', valor: 1671.6 },
  { forma: 'Crédito', valor: 766.1 },
  { forma: 'Dinheiro', valor: 557.2 },
  { forma: 'Débito', valor: 348.2 },
  { forma: 'Crédito do cliente', valor: 139.3 },
]

const normalizar = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const DIAS: Record<string, number | null> = { '30d': 30, '90d': 90, '12m': 365, tudo: null }

/** Resposta de historico_cliente para { p_periodo, p_busca }, com "hoje" = 24/11/2026. */
export function historicoFalso(corpo: unknown): HistoricoCliente {
  const { p_periodo = 'tudo', p_busca = '' } = (corpo ?? {}) as { p_periodo?: string; p_busca?: string }
  const dias = DIAS[p_periodo] ?? null
  const hoje = Date.parse('2026-11-24T12:00:00-03:00')
  const b = normalizar(p_busca.trim())
  const filtradas = COMPRAS.filter((c) => dias == null || Date.parse(c.finalizada_em) > hoje - dias * 86400000).filter(
    (c) => !b || String(c.numero) === b || c.itens.some((i) => normalizar(i.descricao).includes(b)),
  )
  const total = filtradas.reduce((s, c) => s + c.total, 0)
  const meses = [...new Set(filtradas.map((c) => c.finalizada_em.slice(0, 7)))].sort().reverse().map((mes) => {
    const compras = filtradas.filter((c) => c.finalizada_em.startsWith(mes))
    return { mes, total: compras.reduce((s, c) => s + c.total, 0), compras }
  })
  return {
    compras: filtradas.length,
    total_gasto: Math.round(total * 100) / 100,
    ticket_medio: filtradas.length ? Math.round((total / filtradas.length) * 100) / 100 : 0,
    itens_comprados: filtradas.reduce((s, c) => s + c.itens.reduce((q, i) => q + i.quantidade, 0), 0),
    compra_a_cada_dias: 13,
    ultima_compra: '2026-11-21T17:12:00-03:00',
    meses,
    top_produtos: TOP,
    gasto_por_mes: GASTO_POR_MES,
    como_paga: COMO_PAGA,
  }
}

/** Cliente sem nenhuma compra. */
export const FICHA_NOVO: FichaCliente = {
  ...FICHA_MARIANA,
  id: 'c-novo',
  nome: 'Bruno Cavalcanti',
  documento: null,
  email: null,
  nascimento: null,
  aniversario: null,
  cidade: null,
  uf: null,
  credito_saldo: 0,
  compras: 0,
  total_gasto: 0,
  ticket_medio: 0,
  ultima_compra: null,
  ultimas_compras: [],
  top_produtos: [],
}

export const HISTORICO_VAZIO: HistoricoCliente = {
  compras: 0,
  total_gasto: 0,
  ticket_medio: 0,
  itens_comprados: 0,
  compra_a_cada_dias: null,
  ultima_compra: null,
  meses: [],
  top_produtos: [],
  gasto_por_mes: GASTO_POR_MES.map((g) => ({ ...g, total: 0 })),
  como_paga: [],
}

export function fichaDe(id: string): FichaCliente {
  return id === 'c-novo' ? FICHA_NOVO : FICHA_MARIANA
}

export function historicoDe(corpo: unknown): HistoricoCliente {
  return (corpo as { p_cliente_id?: string })?.p_cliente_id === 'c-novo' ? HISTORICO_VAZIO : historicoFalso(corpo)
}
