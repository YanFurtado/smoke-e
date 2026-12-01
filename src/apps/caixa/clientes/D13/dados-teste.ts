// Dados falsos do D13 para Vitest e Playwright (respostas de buscar_clientes e ficha_cliente).
// O documento, o e-mail, a cidade e o nascimento vêm na ficha, como no banco, para provar que a tela não os mostra.
import type { FichaCliente } from '@/lib/rpc'

export const CPF_MARIANA = '12345678909'

export interface LinhaBusca {
  id: string
  nome: string
  telefone: string
  tipo_busca: string
  documento_confere: boolean
  aniversario_dias: number | null
  bloqueado: boolean
  etiquetas: string[]
}

const linha = (id: string, nome: string, telefone: string, extra: Partial<LinhaBusca> = {}): LinhaBusca => ({
  id,
  nome,
  telefone,
  tipo_busca: 'nome',
  documento_confere: false,
  aniversario_dias: null,
  bloqueado: false,
  etiquetas: [],
  ...extra,
})

export const MARIANA = linha('c-mariana', 'Mariana Albuquerque', '87988412207', { aniversario_dias: 3, etiquetas: ['aniversario', 'recorrente'] })
export const MARIA_CLARA = linha('c-maria', 'Maria Clara Torres', '87981073345')
export const MARINA = linha('c-marina', 'Marina Gonçalves Lima', '77998120034', { etiquetas: ['vip'] })
export const MARIO = linha('c-mario', 'Mário Sérgio Pacheco', '87996302218', { etiquetas: ['sumido'] })
export const RAFAEL = linha('c-rafael', 'Rafael Coelho Nunes', '87991027754', { bloqueado: true, etiquetas: ['recorrente'] })
export const RAQUEL = linha('c-raquel', 'Raquel Duarte Moura', '87991045521')

const compras = (lista: [string, number, number][]) =>
  lista.map(([quando, numero, total], i) => ({ venda_id: `v${i}`, tipo: 'dav', numero, finalizada_em: quando, total }))

export const FICHAS: Record<string, FichaCliente> = {
  'c-mariana': {
    id: 'c-mariana',
    nome: 'Mariana Albuquerque',
    telefone: '87988412207',
    documento: CPF_MARIANA,
    email: 'mariana.alb@exemplo.com',
    nascimento: '1997-12-03',
    cidade: 'Petrolina',
    uf: 'PE',
    aceita_ofertas: true,
    observacao: 'Prefere seda brown. Avisar quando chegar a Zomo Love 66',
    sempre_vip: false,
    bloqueado: false,
    cliente_desde: '2024-03-12',
    etiquetas: ['aniversario', 'recorrente'],
    compras: 46,
    total_gasto: 3482.4,
    ticket_medio: 75.7,
    ultima_compra: '2026-11-21T14:10:00-03:00',
    ultimas_compras: compras([
      ['2026-11-21T14:10:00-03:00', 1431, 95],
      ['2026-11-14T10:02:00-03:00', 1302, 62],
      ['2026-11-07T18:40:00-03:00', 1188, 118.4],
      ['2026-11-02T09:15:00-03:00', 1095, 37],
      ['2026-10-31T21:30:00-03:00', 1067, 45],
    ]),
    top_produtos: [
      { produto_id: 'p1', descricao: 'Seda Zomo King Size Brown', quantidade: 38 },
      { produto_id: 'p2', descricao: 'Essência Zomo Love 66 50 g', quantidade: 21 },
      { produto_id: 'p3', descricao: 'Carvão de coco Zomo 1 kg', quantidade: 12 },
      { produto_id: 'p4', descricao: 'Papelito Marrom c/ Piteira', quantidade: 9 },
      { produto_id: 'p5', descricao: 'Isqueiro Clipper Largo', quantidade: 6 },
    ],
    credito_saldo: 12,
    prazo: { limite: 500, em_aberto: 162, disponivel: 338, bloqueado: false, vencido: false },
    aniversario: { dias: 3, completa: 29 },
  },
  'c-rafael': {
    id: 'c-rafael',
    nome: 'Rafael Coelho Nunes',
    telefone: '87991027754',
    documento: '98765432100',
    email: null,
    nascimento: '1990-05-20',
    cidade: 'Juazeiro',
    uf: 'BA',
    aceita_ofertas: false,
    observacao: null,
    sempre_vip: false,
    bloqueado: true,
    cliente_desde: '2023-08-05',
    etiquetas: ['recorrente'],
    compras: 23,
    total_gasto: 1204.6,
    ticket_medio: 52.37,
    ultima_compra: '2026-11-20T10:00:00-03:00',
    ultimas_compras: compras([['2026-11-20T10:00:00-03:00', 1420, 52]]),
    top_produtos: [{ produto_id: 'p1', descricao: 'Seda Zomo King Size Brown', quantidade: 10 }],
    credito_saldo: 0,
    prazo: { limite: 300, em_aberto: 300, disponivel: 0, bloqueado: false, vencido: true },
    aniversario: { dias: 172, completa: 37 },
  },
}

function fichaSimples(l: LinhaBusca): FichaCliente {
  return {
    ...FICHAS['c-mariana'],
    id: l.id,
    nome: l.nome,
    telefone: l.telefone,
    documento: null,
    etiquetas: l.etiquetas as FichaCliente['etiquetas'],
    bloqueado: l.bloqueado,
    observacao: null,
    aniversario: null,
    compras: 4,
    total_gasto: 210,
    ticket_medio: 52.5,
    prazo: { limite: 0, em_aberto: 0, disponivel: 0, bloqueado: false, vencido: false },
  }
}

export function fichaDe(id: string): FichaCliente {
  const l = [MARIANA, MARIA_CLARA, MARINA, MARIO, RAFAEL, RAQUEL].find((x) => x.id === id)
  return FICHAS[id] ?? fichaSimples(l ?? MARIA_CLARA)
}

/** Imita buscar_clientes: vazio = últimos atendidos; documento só "confere". */
export function buscaFalsa(texto: string): LinhaBusca[] {
  const t = texto.trim()
  const d = t.replace(/\D/g, '')
  if (!t) return [MARIANA, RAFAEL, MARINA, MARIO].map((l) => ({ ...l, tipo_busca: 'recentes' }))
  if (/^[\d\s().\-/]+$/.test(t)) {
    if (d === CPF_MARIANA) return [{ ...MARIANA, tipo_busca: 'cpf', documento_confere: true }]
    if (d.length === 11 || d.length === 14) return []
    return [MARIANA, MARIA_CLARA, MARINA, MARIO, RAFAEL, RAQUEL]
      .filter((l) => l.telefone.includes(d))
      .map((l) => ({ ...l, tipo_busca: 'telefone' }))
  }
  const n = t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  return [MARIANA, MARIA_CLARA, MARINA, MARIO, RAFAEL, RAQUEL].filter((l) =>
    l.nome.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().includes(n),
  )
}
