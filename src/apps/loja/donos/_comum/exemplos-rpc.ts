/*
  Respostas de exemplo das RPCs do painel dos donos, no formato do banco (supabase/migrations/0900_loja.sql), para os
  testes: Vitest (vi.mock de '@/lib/rpc') e Playwright (simularDonos em preparar-e2e.ts). Valores do mês de
  novembro de 2026, "hoje" = 30/11/2026 10:00 (fuso -03:00). A tela de verdade lê o banco.
*/
import type { DonosFinanceiro, DonosVisaoGeral, PedidoSite } from '@/lib/rpc'
import type { ColaboradorEquipe, CompromissoAgenda } from './dados'

export const HOJE_EXEMPLO = '2026-11-30'

function diasDoMes(): string[] {
  return Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`)
}

const PNZ_POR_DIA = [0, 280, 340, 0, 790, 500, 160, 210, 110, 30, 70, 0, 40, 190, 20, 0, 280, 190, 200, 70, 240, 0, 0, 60, 0, 0, 0, 0, 0, 604.15]
const LEM_POR_DIA = [0, 0, 210, 0, 0, 0, 260, 150, 0, 10, 170, 140, 0, 0, 0, 0, 130, 150, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 822.15]

export function visaoGeralExemplo(loja = 'ALL'): DonosVisaoGeral {
  const dias = diasDoMes()
  const todos = [
    ...dias.map((dia, i) => ({ dia, loja: 'PNZ', total: PNZ_POR_DIA[i] })),
    ...dias.map((dia, i) => ({ dia, loja: 'LEM', total: LEM_POR_DIA[i] })),
  ].filter((p) => p.total > 0 && (loja === 'ALL' || p.loja === loja))
  const lojas = [
    { codigo: 'LEM', total: 2042.15, vendas: 17 },
    { codigo: 'PNZ', total: 4384.15, vendas: 34 },
  ].filter((l) => loja === 'ALL' || l.codigo === loja)
  const faturamento = Math.round(lojas.reduce((a, l) => a + l.total, 0) * 100) / 100
  const vendas = lojas.reduce((a, l) => a + l.vendas, 0)
  return {
    de: '2026-11-01',
    ate: HOJE_EXEMPLO,
    faturamento,
    vendas,
    ticket_medio: vendas ? Math.round((faturamento / vendas) * 100) / 100 : 0,
    por_loja: lojas,
    por_origem:
      loja === 'ALL'
        ? [
            { origem: 'site', tipo: 'dav', total: 4412.4, vendas: 33 },
            { origem: 'caixa', tipo: 'dav', total: 2013.9, vendas: 18 },
          ]
        : [{ origem: 'site', tipo: 'dav', total: faturamento, vendas }],
    por_dia: todos,
    top_produtos: [
      { descricao: 'Caixa c/50 Seda Zomo KS Brown', quantidade: 36, total: 1080 },
      { descricao: 'Caixa c/25 Seda Zomo Monster KS', quantidade: 11, total: 550 },
      { descricao: 'Caixa c/50 Seda Zomo KS Branca', quantidade: 20, total: 500 },
      { descricao: 'Bandeja Raw média', quantidade: 7, total: 483 },
      { descricao: 'OCB King Size Slim Ultimate', quantidade: 31, total: 310 },
    ],
    pedidos_abertos: 9,
    proximos_eventos: [
      { id: 'ev-1', titulo: 'Black Friday (se aprovada)', tipo: 'campanha', data: '2026-12-04', hora: '08:00:00', responsavel: 'Todos' },
      { id: 'ev-2', titulo: 'Reunião de equipe', tipo: 'reuniao', data: '2026-12-07', hora: '08:30:00', responsavel: 'Todos' },
      { id: 'ev-3', titulo: 'Pagamento de comissões', tipo: 'pagamento', data: '2026-12-07', hora: '17:00:00', responsavel: 'Donos' },
    ],
  }
}

/** Contas ativas de cada loja (tabela contas), de onde sai o dinheiro de uma conta paga. */
export const CONTAS_EXEMPLO = [
  { id: 'conta-pnz-caixa', loja_id: 'loja-pnz', nome: 'Caixa PNZ', tipo: 'caixa' },
  { id: 'conta-pnz-banco', loja_id: 'loja-pnz', nome: 'Banco PNZ', tipo: 'banco' },
  { id: 'conta-lem-caixa', loja_id: 'loja-lem', nome: 'Caixa LEM', tipo: 'caixa' },
  { id: 'conta-lem-banco', loja_id: 'loja-lem', nome: 'Banco LEM', tipo: 'banco' },
]

export function financeiroExemplo(): DonosFinanceiro {
  return {
    de: '2026-11-01',
    ate: HOJE_EXEMPLO,
    receita_bruta: 6386,
    descontos: 70.7,
    receita: 6315.3,
    custo_produtos: 3473.42,
    despesas: 13201,
    despesas_por_categoria: [
      { categoria: 'Aluguel', total: 6700 },
      { categoria: 'Fornecedor', total: 3930 },
      { categoria: 'Energia', total: 1220 },
      { categoria: 'Marketing', total: 1076 },
      { categoria: 'Internet', total: 189 },
      { categoria: 'Manutenção', total: 86 },
    ],
    a_pagar: [
      { id: 'cp-1', descricao: 'Aluguel da loja', categoria: 'Aluguel', loja: 'PNZ', valor: 3500, vencimento: '2026-11-10' },
      { id: 'cp-2', descricao: 'Aluguel da loja', categoria: 'Aluguel', loja: 'LEM', valor: 3200, vencimento: '2026-11-10' },
      { id: 'cp-3', descricao: 'Reposição de sedas (distribuidor)', categoria: 'Fornecedor', loja: 'PNZ', valor: 2150, vencimento: '2026-11-10' },
      { id: 'cp-4', descricao: 'Reposição Tattoo Supply', categoria: 'Fornecedor', loja: 'LEM', valor: 1780, vencimento: '2026-11-12' },
      { id: 'cp-5', descricao: 'Energia', categoria: 'Energia', loja: 'PNZ', valor: 640, vencimento: '2026-11-15' },
      { id: 'cp-6', descricao: 'Energia', categoria: 'Energia', loja: 'LEM', valor: 580, vencimento: '2026-11-15' },
      { id: 'cp-7', descricao: 'Internet e sistema', categoria: 'Internet', loja: 'PNZ', valor: 189, vencimento: '2026-11-20' },
      { id: 'cp-8', descricao: 'Tráfego pago (Meta Ads)', categoria: 'Marketing', loja: 'PNZ', valor: 1076, vencimento: '2026-11-30' },
    ],
    a_pagar_total: 8,
    comissoes_a_pagar: 96.28,
  }
}

type Base = Omit<PedidoSite, 'itens' | 'eventos'> & Partial<Pick<PedidoSite, 'itens' | 'eventos'>>

function pedido(o: Partial<Base> & Pick<Base, 'id' | 'codigo' | 'loja' | 'cliente_nome' | 'total' | 'situacao' | 'criado_em'>): PedidoSite {
  const base: Base = {
    loja_id: o.loja === 'LEM' ? 'loja-lem' : 'loja-pnz',
    numero: Number(o.codigo.split('-')[1]),
    venda_id: `venda-${o.id}`,
    venda_numero: null,
    colaborador_id: null,
    colaborador: null,
    origem: 'site',
    cliente_whatsapp: '87988124410',
    tipo_entrega: 'retirada',
    horario: 'O quanto antes',
    bairro: null,
    rua: null,
    numero_endereco: null,
    complemento: null,
    referencia: null,
    taxa_entrega: 0,
    forma_pagamento: 'credito',
    parcelas: 1,
    troco_para: null,
    observacao: null,
    subtotal: o.total,
    desconto_promocao: 0,
    desconto_pix: 0,
    pago: false,
    concluido_em: null,
    ...o,
  }
  return {
    ...base,
    itens: o.itens ?? [{ produto_id: 'prod-1', descricao: 'Seda Smoking King Size Deluxe', quantidade: 1, preco_unitario: o.total, total: o.total }],
    eventos: o.eventos ?? [{ de: null, para: o.situacao, criado_em: o.criado_em, por: null }],
  }
}

export const PEDIDOS_EXEMPLO: PedidoSite[] = [
  pedido({
    id: 'p-1001',
    codigo: 'PNZ-1001',
    loja: 'PNZ',
    cliente_nome: 'Mariana Lima',
    total: 212,
    subtotal: 212,
    situacao: 'novo',
    criado_em: '2026-11-30T09:24:00-03:00',
    colaborador_id: 'c-carla',
    colaborador: 'Carla',
    forma_pagamento: 'credito',
    itens: [
      { produto_id: 'prod-1', descricao: 'Seda Smoking King Size Deluxe', quantidade: 3, preco_unitario: 8, total: 24 },
      { produto_id: 'prod-2', descricao: 'Bandeja Raw média', quantidade: 2, preco_unitario: 69, total: 138 },
      { produto_id: 'prod-3', descricao: 'Seda Raw King Size Classic', quantidade: 5, preco_unitario: 10, total: 50 },
    ],
  }),
  pedido({
    id: 'p-1028',
    codigo: 'PNZ-1028',
    loja: 'PNZ',
    cliente_nome: 'Rafael Souza',
    total: 149,
    situacao: 'confirmado',
    criado_em: '2026-11-30T07:54:00-03:00',
    colaborador_id: 'c-joao',
    colaborador: 'João',
    tipo_entrega: 'entrega',
    bairro: 'Areia Branca',
    rua: 'Rua Dr. Pacífico da Luz',
    numero_endereco: '214',
    taxa_entrega: 7,
    forma_pagamento: 'pix',
    desconto_pix: 7,
    eventos: [
      { de: null, para: 'novo', criado_em: '2026-11-30T07:54:00-03:00', por: null },
      { de: 'novo', para: 'confirmado', criado_em: '2026-11-30T08:02:00-03:00', por: 'João' },
    ],
  }),
  pedido({ id: 'l-1001', codigo: 'LEM-1001', loja: 'LEM', cliente_nome: 'Juliana Prado', total: 138, situacao: 'novo', criado_em: '2026-11-30T06:57:00-03:00', colaborador_id: 'c-bia', colaborador: 'Bia' }),
  pedido({ id: 'l-1002', codigo: 'LEM-1002', loja: 'LEM', cliente_nome: 'Diego Matos', total: 189, situacao: 'novo', criado_em: '2026-11-30T05:03:00-03:00' }),
  pedido({
    id: 'p-1035',
    codigo: 'PNZ-1035',
    loja: 'PNZ',
    cliente_nome: 'Larissa Melo',
    total: 30,
    situacao: 'concluido',
    criado_em: '2026-11-21T10:49:00-03:00',
    concluido_em: '2026-11-21T11:30:00-03:00',
    pago: true,
    colaborador_id: 'c-joao',
    colaborador: 'João',
    venda_numero: 4821,
  }),
  pedido({ id: 'l-1003', codigo: 'LEM-1003', loja: 'LEM', cliente_nome: 'Aline Costa', total: 28.5, situacao: 'separado', criado_em: '2026-11-18T06:40:00-03:00', colaborador_id: 'c-bia', colaborador: 'Bia' }),
  pedido({ id: 'p-1017', codigo: 'PNZ-1017', loja: 'PNZ', cliente_nome: 'Bruno Carvalho', total: 90.25, situacao: 'cancelado', criado_em: '2026-11-21T08:06:00-03:00', colaborador_id: 'c-carla', colaborador: 'Carla' }),
]

export function equipeExemplo(): ColaboradorEquipe[] {
  // mesma ordem do banco: loja e nome
  return [
    {
      id: 'c-bia',
      nome: 'Bia',
      slug: 'bia',
      loja: 'LEM',
      ativo: true,
      cor: '#c62f32',
      meta_mensal: 2500,
      comissao_pct: 5,
      usuario_id: null,
      vendido: 2042.15,
      pedidos: 17,
      comissao_a_pagar: 28.7,
      tarefas: [{ id: 't-2', texto: 'Fotografar a seleção de vinhos para o site', feita: false }],
    },
    {
      id: 'c-carla',
      nome: 'Carla',
      slug: 'carla',
      loja: 'PNZ',
      ativo: true,
      cor: '#34925e',
      meta_mensal: 2500,
      comissao_pct: 5,
      usuario_id: null,
      vendido: 1836.75,
      pedidos: 16,
      comissao_a_pagar: 38.01,
      tarefas: [
        { id: 't-3', texto: 'Conferir validade das pomadas Tattoo Supply', feita: false },
        { id: 't-4', texto: 'Repor vitrine de isqueiros', feita: true },
      ],
    },
    {
      id: 'c-joao',
      nome: 'João',
      slug: 'joao',
      loja: 'PNZ',
      ativo: true,
      cor: '#ffbe00',
      meta_mensal: 2500,
      comissao_pct: 5,
      usuario_id: null,
      vendido: 2547.4,
      pedidos: 18,
      comissao_a_pagar: 29.57,
      tarefas: [{ id: 't-1', texto: 'Receber o distribuidor de sedas e conferir a nota', feita: false }],
    },
  ]
}

/** Compromissos de novembro e começo de dezembro de 2026 (agenda_eventos), do jeito que o donos_agenda devolve. */
export function agendaExemplo(): CompromissoAgenda[] {
  const ev = (id: string, data: string, hora: string | null, titulo: string, tipo: string, loja: string, responsavel: string | null): CompromissoAgenda => ({ id, data, hora, titulo, tipo, loja, responsavel })
  return [
    ev('ag-01', '2026-11-02', '08:30:00', 'Reunião de equipe', 'reuniao', 'ALL', 'Todos'),
    ev('ag-02', '2026-11-09', '08:30:00', 'Reunião de equipe', 'reuniao', 'ALL', 'Todos'),
    ev('ag-03', '2026-11-10', '10:00:00', 'Captação de conteúdo da vitrine', 'captacao', 'PNZ', 'João'),
    ev('ag-04', '2026-11-12', '14:00:00', 'Entrega do distribuidor', 'fornecedor', 'PNZ', null),
    ev('ag-05', '2026-11-14', null, 'Folga · Carla', 'folga', 'PNZ', 'Carla'),
    ev('ag-06', '2026-11-16', '08:30:00', 'Reunião de equipe', 'reuniao', 'ALL', 'Todos'),
    ev('ag-07', '2026-11-18', '15:00:00', 'Captação Tattoo Supply', 'captacao', 'LEM', 'Bia'),
    ev('ag-08', '2026-11-20', '09:00:00', 'Dia da Consciência Negra', 'campanha', 'ALL', null),
    ev('ag-09', '2026-11-23', '08:30:00', 'Reunião de equipe', 'reuniao', 'ALL', 'Todos'),
    ev('ag-10', '2026-11-27', '08:00:00', 'Black Friday (se aprovada)', 'campanha', 'ALL', 'Donos'),
    ev('ag-11', '2026-11-30', '08:30:00', 'Reunião de equipe', 'reuniao', 'ALL', 'Todos'),
    ev('ag-12', '2026-11-30', '17:00:00', 'Pagamento de comissões', 'pagamento', 'ALL', 'Donos'),
    ev('ag-13', '2026-12-07', '08:30:00', 'Reunião de equipe', 'reuniao', 'ALL', 'Todos'),
    ev('ag-14', '2026-12-07', '17:00:00', 'Pagamento de comissões', 'pagamento', 'ALL', 'Donos'),
  ]
}

/** O mesmo recorte do banco (donos_agenda): do dia `p_de` ao `p_ate`, da loja pedida e das duas lojas; por data e hora (sem hora primeiro). */
export function filtrarAgenda(lista: CompromissoAgenda[], a: { p_de: string; p_ate: string; p_loja?: string }): CompromissoAgenda[] {
  const todas = !a.p_loja || a.p_loja === 'ALL'
  return lista
    .filter((e) => e.data >= a.p_de && e.data <= a.p_ate && (todas || e.loja === 'ALL' || e.loja === a.p_loja))
    .sort((x, y) => x.data.localeCompare(y.data) || (x.hora ?? '').localeCompare(y.hora ?? ''))
}

/** loja_config de cada loja, como a tabela devolve (valores iniciais do banco: horários e prazo do site atual, ainda provisórios na PNZ). */
export function configLojaExemplo(sigla: string) {
  return {
    comissao_pct: 5,
    margem_estimada_pct: 45,
    desconto_pix_pct: 5,
    promo_3por2: true,
    horarios: sigla === 'PNZ' ? { semana: [8, 23], domingo: [10, 22] } : { semana: [8, 24], domingo: [10, 22] },
    eta: sigla === 'PNZ' ? '20 a 60 min' : 'no mesmo dia',
    provisorio: sigla === 'PNZ',
  }
}

/** bairros_entrega da loja (a PNZ tem os do protótipo, provisórios; a LEM ainda não tem nenhum). */
export function bairrosExemplo(sigla: string) {
  if (sigla !== 'PNZ') return []
  const bairros: [string, number][] = [
    ['Areia Branca', 7],
    ['Centro', 5],
    ['Cidade Universitária', 8],
    ['Dom Avelar', 9],
    ['Gercino Coelho', 9],
    ['Jardim Maravilha', 8],
    ['João de Deus', 9],
    ['José e Maria', 8],
    ['Vila Eduardo', 6],
  ]
  return bairros.map(([nome, taxa], i) => ({ id: `b-${i + 1}`, nome, taxa, ativo: true, provisorio: true }))
}

/** Para o `vi.mock('@/lib/rpc', ...)` dos testes das telas dos donos: devolve as respostas de exemplo e registra o que foi chamado. */
export function rpcDonosExemplo() {
  const situacoes = new Map<string, string>()
  return {
    donosVisaoGeral: async (a?: { p_loja?: string }) => visaoGeralExemplo(a?.p_loja ?? 'ALL'),
    donosFinanceiro: async () => financeiroExemplo(),
    donosPedidos: async (a?: { p_loja?: string; p_situacao?: string; p_busca?: string }) => filtrarPedidos(PEDIDOS_EXEMPLO, a, situacoes),
    donosEquipe: async () => equipeExemplo(),
    donosAgenda: async (a: { p_de: string; p_ate: string; p_loja?: string }) => filtrarAgenda(agendaExemplo(), a),
    donosPedido: async (a: { p_pedido_id: string }) => pedidoAbertoExemplo(a.p_pedido_id, situacoes),
    situacoes,
  }
}

/** O que donos_pedido devolve: o pedido com itens, histórico e a mensagem do WhatsApp (a situação pode ter mudado no teste). */
export function pedidoAbertoExemplo(id: string, trocadas: Map<string, string> = new Map()): PedidoSite & { mensagem_whatsapp: string } {
  const p = PEDIDOS_EXEMPLO.find((x) => x.id === id)
  if (!p) throw new Error('Pedido não encontrado')
  return { ...p, situacao: (trocadas.get(id) as PedidoSite['situacao'] | undefined) ?? p.situacao, mensagem_whatsapp: `*Pedido ${p.codigo}* · Smoke House ${p.loja}` }
}

/** O mesmo filtro do banco: loja, situação (ou "ativos") e busca por código ou nome do cliente. */
export function filtrarPedidos(
  lista: PedidoSite[],
  a: { p_loja?: string; p_situacao?: string; p_busca?: string } = {},
  trocadas: Map<string, string> = new Map(),
): PedidoSite[] {
  const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const busca = norm((a.p_busca ?? '').trim())
  return lista
    .map((p) => (trocadas.has(p.id) ? { ...p, situacao: trocadas.get(p.id) as PedidoSite['situacao'] } : p))
    .filter((p) => !a.p_loja || a.p_loja === 'ALL' || p.loja === a.p_loja)
    .filter((p) => !a.p_situacao || p.situacao === a.p_situacao || (a.p_situacao === 'ativos' && p.situacao !== 'concluido' && p.situacao !== 'cancelado'))
    .filter((p) => !busca || norm(p.codigo).includes(busca) || norm(p.cliente_nome).includes(busca))
    .sort((x, y) => y.criado_em.localeCompare(x.criado_em))
}
