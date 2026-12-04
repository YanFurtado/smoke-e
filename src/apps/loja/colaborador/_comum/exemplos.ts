/*
  Respostas de exemplo das RPCs da área do colaborador, para os testes (Vitest e Playwright) e as capturas.
  Os números espelham as prévias do FigCraft (Carla, loja PNZ, novembro de 2026): comissão de 5%, a receber
  R$ 38,01 (6 pedidos), prevista R$ 18,45 (3 pedidos), paga R$ 22,43 (4 pedidos). A tela de verdade lê o banco.

  O "agora" do servidor é 25/11/2026 17:30 em Recife. Quem usa o relógio do servidor (quando, nomeDoMes)
  precisa sincronizar com `AGORA_DO_SERVIDOR` (a C02 já faz isso ao receber o início).
*/
import type { ColaboradorComissoes, ColaboradorInicio, PedidoSite } from '@/lib/rpc'
import type { LinhaEstoque } from './dados'

export const AGORA_DO_SERVIDOR = '2026-11-25T17:30:00-03:00'
export const TOKEN_EXEMPLO = '5f0c2c9e-0000-4000-8000-0000000000a1'
export const ID_CARLA = '00000000-0000-4000-8000-00000000c001'

type Situacao = PedidoSite['situacao']

interface DadosDoPedido {
  codigo: string
  cliente: string
  total: number
  situacao: Situacao
  tipo?: 'entrega' | 'retirada'
  criado: string
  concluido?: string
  origem?: PedidoSite['origem']
  itens?: Array<[string, number, number]>
  forma?: PedidoSite['forma_pagamento']
  parcelas?: number
  colaborador?: boolean
  taxa?: number
  whatsapp?: string
  pago?: boolean
}

export function pedidoExemplo(d: DadosDoPedido): PedidoSite {
  const itens = (d.itens ?? [['Seda Zomo King Size Brown', 1, d.total - (d.taxa ?? 0)]]).map(([descricao, quantidade, total], i) => ({
    produto_id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    descricao,
    quantidade,
    preco_unitario: Math.round((total / quantidade) * 100) / 100,
    total,
  }))
  const subtotal = itens.reduce((s, i) => s + i.total, 0)
  const num = Number(d.codigo.split('-')[1])
  return {
    id: `00000000-0000-4000-8000-${String(num).padStart(12, '0')}`,
    loja_id: '00000000-0000-4000-8000-0000000000a1',
    loja: 'PNZ',
    numero: num,
    codigo: d.codigo,
    venda_id: `00000000-0000-4000-8000-${String(num + 9000).padStart(12, '0')}`,
    venda_numero: null,
    colaborador_id: d.colaborador === false ? null : ID_CARLA,
    colaborador: d.colaborador === false ? null : 'Carla',
    origem: d.origem ?? 'site',
    cliente_nome: d.cliente,
    cliente_whatsapp: d.whatsapp ?? '87988124470',
    tipo_entrega: d.tipo ?? 'retirada',
    horario: d.tipo === 'entrega' ? null : 'O quanto antes',
    bairro: d.tipo === 'entrega' ? 'Areia Branca' : null,
    rua: d.tipo === 'entrega' ? 'Rua Dr. Pacífico da Luz' : null,
    numero_endereco: d.tipo === 'entrega' ? '214' : null,
    complemento: null,
    referencia: null,
    taxa_entrega: d.taxa ?? 0,
    forma_pagamento: d.forma ?? 'pix',
    parcelas: d.parcelas ?? 1,
    troco_para: null,
    observacao: null,
    subtotal,
    desconto_promocao: 0,
    desconto_pix: 0,
    total: d.total,
    situacao: d.situacao,
    pago: d.pago ?? false,
    criado_em: d.criado,
    concluido_em: d.concluido ?? null,
    itens,
    eventos: [{ de: null, para: 'novo', criado_em: d.criado, por: null }],
  }
}

const ITENS_1048: Array<[string, number, number]> = [
  ['Dichavador de metal 4 partes 55 mm', 1, 79],
  ['Bandeja Raw média', 1, 69],
  ['Seda Raw KS Slim Organic Hemp', 4, 48],
  ['OCB King Size Slim Premium', 2, 16],
]

/** Os pedidos da Carla: 3 em andamento, 10 concluídos (4 já pagos) e 1 cancelado. */
export const PEDIDOS_EXEMPLO: PedidoSite[] = [
  pedidoExemplo({ codigo: 'PNZ-1048', cliente: 'Mariana Alves', total: 212, situacao: 'novo', criado: '2026-11-25T16:24:00-03:00', itens: ITENS_1048, forma: 'credito', parcelas: 2 }),
  pedidoExemplo({ codigo: 'PNZ-1047', cliente: 'Rafael Souza', total: 57, situacao: 'confirmado', tipo: 'entrega', taxa: 7, criado: '2026-11-25T09:52:00-03:00', itens: [['Seda Zomo King Size Brown', 10, 50]], whatsapp: '87991230001' }),
  pedidoExemplo({ codigo: 'PNZ-1039', cliente: 'Juliana Costa', total: 100, situacao: 'separado', criado: '2026-11-23T09:56:00-03:00', origem: 'link', itens: [['Lion Rolling Circus KS Alfafa', 2, 100]] }),
  pedidoExemplo({ codigo: 'PNZ-1045', cliente: 'Carlos Menezes', total: 40, situacao: 'cancelado', criado: '2026-11-22T11:00:00-03:00' }),
  pedidoExemplo({ codigo: 'PNZ-1044', cliente: 'Thiago Ramos', total: 90.25, situacao: 'concluido', criado: '2026-11-21T10:00:00-03:00', concluido: '2026-11-21T11:00:00-03:00' }),
  pedidoExemplo({ codigo: 'PNZ-1043', cliente: 'Beatriz Lima', total: 100, situacao: 'concluido', criado: '2026-11-20T10:00:00-03:00', concluido: '2026-11-20T11:00:00-03:00' }),
  pedidoExemplo({ codigo: 'PNZ-1041', cliente: 'Pedro Henrique Matos', total: 209, situacao: 'concluido', criado: '2026-11-19T10:00:00-03:00', concluido: '2026-11-19T12:00:00-03:00' }),
  pedidoExemplo({ codigo: 'PNZ-1036', cliente: 'Larissa Melo', total: 133, situacao: 'concluido', criado: '2026-11-16T10:00:00-03:00', concluido: '2026-11-16T11:00:00-03:00' }),
  pedidoExemplo({ codigo: 'PNZ-1034', cliente: 'Gustavo Nunes', total: 172, situacao: 'concluido', criado: '2026-11-14T10:00:00-03:00', concluido: '2026-11-14T11:00:00-03:00' }),
  pedidoExemplo({ codigo: 'PNZ-1031', cliente: 'Camila Rocha', total: 56, situacao: 'concluido', criado: '2026-11-13T10:00:00-03:00', concluido: '2026-11-13T11:00:00-03:00' }),
  pedidoExemplo({ codigo: 'PNZ-1027', cliente: 'Diego Ferreira', total: 93, situacao: 'concluido', criado: '2026-11-10T10:00:00-03:00', concluido: '2026-11-10T11:00:00-03:00', pago: true }),
  pedidoExemplo({ codigo: 'PNZ-1024', cliente: 'Ana Paula Dias', total: 54, situacao: 'concluido', criado: '2026-11-07T10:00:00-03:00', concluido: '2026-11-07T11:00:00-03:00', pago: true }),
  pedidoExemplo({ codigo: 'PNZ-1022', cliente: 'Felipe Barros', total: 158.65, situacao: 'concluido', criado: '2026-11-06T10:00:00-03:00', concluido: '2026-11-06T11:00:00-03:00', pago: true }),
  pedidoExemplo({ codigo: 'PNZ-1019', cliente: 'Renata Cruz', total: 143, situacao: 'concluido', criado: '2026-11-03T10:00:00-03:00', concluido: '2026-11-03T11:00:00-03:00', pago: true }),
]

/** Pedido da loja que ninguém assumiu ainda. */
export const PEDIDO_SEM_DONO: PedidoSite = pedidoExemplo({
  codigo: 'PNZ-1049',
  cliente: 'Lucas Andrade',
  total: 65,
  situacao: 'novo',
  criado: '2026-11-25T17:10:00-03:00',
  colaborador: false,
  whatsapp: '87981112222',
})

/** Vendas concluídas em novembro: 10 pedidos, R$ 1.208,90. */
export const VENDIDO_NO_MES = 1208.9

export function inicioExemplo(sobrescrever: Partial<ColaboradorInicio> = {}): ColaboradorInicio {
  return {
    colaborador: { id: ID_CARLA, nome: 'Carla', slug: 'carla', meta_mensal: 2500, cor: null },
    loja: { codigo: 'PNZ', nome: 'Smoke House PNZ', whatsapp: '5587988257595' },
    vendido_mes: VENDIDO_NO_MES,
    comissao_mes: 60.44,
    pedidos_ativos: 3,
    pedidos_sem_dono: 0,
    tarefas: [
      { id: '00000000-0000-4000-8000-0000000007a1', texto: 'Conferir validade das pomadas Tattoo Supply', feita: false },
      { id: '00000000-0000-4000-8000-0000000007a2', texto: 'Repor vitrine de isqueiros', feita: true },
    ],
    agora: AGORA_DO_SERVIDOR,
    ...sobrescrever,
  }
}

export function comissoesExemplo(): ColaboradorComissoes {
  const extrato: ColaboradorComissoes['extrato'] = [
    ['2026-11-25T16:24:00-03:00', 'PNZ-1048', 'Mariana Alves', 212, 10.6, 'prevista'],
    ['2026-11-25T09:52:00-03:00', 'PNZ-1047', 'Rafael Souza', 57, 2.85, 'prevista'],
    ['2026-11-23T09:56:00-03:00', 'PNZ-1039', 'Juliana Costa', 100, 5, 'prevista'],
    ['2026-11-21T10:00:00-03:00', 'PNZ-1044', 'Thiago Ramos', 90.25, 4.51, 'a_receber'],
    ['2026-11-20T10:00:00-03:00', 'PNZ-1043', 'Beatriz Lima', 100, 5, 'a_receber'],
    ['2026-11-19T10:00:00-03:00', 'PNZ-1041', 'Pedro Henrique Matos', 209, 10.45, 'a_receber'],
    ['2026-11-16T10:00:00-03:00', 'PNZ-1036', 'Larissa Melo', 133, 6.65, 'a_receber'],
    ['2026-11-14T10:00:00-03:00', 'PNZ-1034', 'Gustavo Nunes', 172, 8.6, 'a_receber'],
    ['2026-11-13T10:00:00-03:00', 'PNZ-1031', 'Camila Rocha', 56, 2.8, 'a_receber'],
    ['2026-11-10T10:00:00-03:00', 'PNZ-1027', 'Diego Ferreira', 93, 4.65, 'paga'],
    ['2026-11-07T10:00:00-03:00', 'PNZ-1024', 'Ana Paula Dias', 54, 2.7, 'paga'],
    ['2026-11-06T10:00:00-03:00', 'PNZ-1022', 'Felipe Barros', 158.65, 7.93, 'paga'],
    ['2026-11-03T10:00:00-03:00', 'PNZ-1019', 'Renata Cruz', 143, 7.15, 'paga'],
  ].map(([data, pedido, cliente, valor, comissao, situacao]) => ({ data, pedido, cliente, valor, comissao, situacao }) as ColaboradorComissoes['extrato'][number])
  return { taxa_pct: 5, a_receber: 38.01, qtd_a_receber: 6, paga: 22.43, qtd_paga: 4, prevista: 18.45, qtd_prevista: 3, total_mes: 60.44, extrato }
}

const linha = (n: number, descricao: string, categoria: string, preco: number, frente: number, reservado: number, minimo: number): LinhaEstoque => ({
  id: `00000000-0000-4000-8000-${String(5000 + n).padStart(12, '0')}`,
  codigo: 6000 + n,
  descricao,
  categoria,
  preco,
  frente,
  reservado,
  disponivel: Math.max(frente - reservado, 0),
  minimo,
})

/** Estoque da Frente da PNZ: 3 esgotados, 2 baixos, 1 sem estoque nunca e o resto em dia. */
export const ESTOQUE_EXEMPLO: LinhaEstoque[] = [
  linha(1, 'Isqueiro Zippo Clássico', 'Isqueiros', 189, 0, 0, 5),
  linha(2, 'Vinho tinto seco 750 ml', 'Vinhos', 59, 0, 0, 5),
  linha(3, 'Vinho branco suave 750 ml', 'Vinhos', 59, 0, 0, 5),
  linha(4, 'Bandeja Raw média', 'Acessórios', 69, 2, 0, 5),
  linha(5, 'Papelito Marrom c/ Piteira + Bandeja', 'Sedas', 15, 3, 0, 5),
  linha(6, 'Seda Zomo King Size Brown', 'Sedas', 5, 9, 0, 5),
  linha(7, 'Seda Zomo King Size Rosa', 'Sedas', 5, 16, 3, 5),
  linha(8, 'Seda Aleda KS Clássica Vermelha', 'Sedas', 6, 6, 0, 5),
  linha(9, 'OCB King Size Slim Premium', 'Sedas', 8, 17, 0, 5),
  linha(10, 'Caixa de fósforos Fiat Lux', 'Acessórios', 3, 0, 0, 0),
]
