// Dados de exemplo da H14 (os do desenho no FigCraft: Rafael Coelho Nunes), só para os testes e a vitrine.
// Hoje = 24/11/2026. As parcelas 3/3 do DAV 004517 e 2/3 do DAV 004702 estão vencidas: juntas devem
// R$ 318,76 hoje (113,56 + 205,20), o exemplo da especificação.
import type { ExtratoCliente, FichaPrazo } from '@/lib/rpc'
import type { Parcela, ReciboLinha } from './regras'

export const AGORA_EXEMPLO = '2026-11-24T14:40:00-03:00'
export const CLIENTE_ID = '00000000-0000-4000-8000-000000000101'

const v = (n: number) => `00000000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`
const t = (n: number) => `00000000-0000-4000-8000-0000000003${String(n).padStart(2, '0')}`

export const EXTRATO_EXEMPLO: ExtratoCliente = {
  cliente: { id: CLIENTE_ID, nome: 'Rafael Coelho Nunes', telefone: '87991027754', documento: '98765432100', limite: 1000, bloqueado: false },
  compras: [
    {
      loja_id: 'loja-pnz', venda_id: v(1), tipo: 'dav', numero: 4517, data: '2026-08-03T10:12:00-03:00', total: 330, cancelada: false,
      produtos: [
        { descricao: 'Isqueiro Zippo Classic Brushed Chrome', quantidade: 1, preco_unitario: 289, total: 289 },
        { descricao: 'Essência Zomo Love 66 50 g', quantidade: 2, preco_unitario: 18, total: 36 },
        { descricao: 'Seda Zomo King Size Brown', quantidade: 1, preco_unitario: 5, total: 5 },
      ],
      parcelas: [
        { titulo_id: t(1), loja_id: 'loja-pnz', parcela: 1, total_parcelas: 3, vencimento: '2026-08-18', valor: 110, principal_aberto: 0, situacao: 'quitado', dias_atraso: 0, multa: 0, juros: 0, total_hoje: 0 },
        { titulo_id: t(2), loja_id: 'loja-pnz', parcela: 2, total_parcelas: 3, vencimento: '2026-09-18', valor: 110, principal_aberto: 0, situacao: 'quitado', dias_atraso: 0, multa: 0, juros: 0, total_hoje: 0 },
        { titulo_id: t(3), loja_id: 'loja-pnz', parcela: 3, total_parcelas: 3, vencimento: '2026-10-18', valor: 110, principal_aberto: 110, situacao: 'aberto', dias_atraso: 37, multa: 2.2, juros: 1.36, total_hoje: 113.56 },
      ],
    },
    {
      loja_id: 'loja-pnz', venda_id: v(2), tipo: 'dav', numero: 4702, data: '2026-09-06T16:40:00-03:00', total: 600, cancelada: false,
      produtos: [
        { descricao: 'Caixa c/50 Seda Zomo KS Brown', quantidade: 3, preco_unitario: 120, total: 360 },
        { descricao: 'Dichavador metal 4 partes 50 mm', quantidade: 2, preco_unitario: 45, total: 90 },
        { descricao: 'Piteira de vidro Squadafum 6 mm', quantidade: 6, preco_unitario: 25, total: 150 },
      ],
      parcelas: [
        { titulo_id: t(4), loja_id: 'loja-pnz', parcela: 1, total_parcelas: 3, vencimento: '2026-10-06', valor: 200, principal_aberto: 0, situacao: 'quitado', dias_atraso: 0, multa: 0, juros: 0, total_hoje: 0 },
        { titulo_id: t(5), loja_id: 'loja-pnz', parcela: 2, total_parcelas: 3, vencimento: '2026-11-06', valor: 200, principal_aberto: 200, situacao: 'aberto', dias_atraso: 18, multa: 4, juros: 1.2, total_hoje: 205.2 },
        { titulo_id: t(6), loja_id: 'loja-pnz', parcela: 3, total_parcelas: 3, vencimento: '2026-12-06', valor: 200, principal_aberto: 200, situacao: 'aberto', dias_atraso: 0, multa: 0, juros: 0, total_hoje: 200 },
      ],
    },
    {
      loja_id: 'loja-pnz', venda_id: v(3), tipo: 'dav', numero: 4931, data: '2026-11-02T11:05:00-03:00', total: 39.9, cancelada: true,
      produtos: [{ descricao: 'Bandeja Bem Bolado média', quantidade: 1, preco_unitario: 39.9, total: 39.9 }],
      parcelas: [
        { titulo_id: t(7), loja_id: 'loja-pnz', parcela: 1, total_parcelas: 1, vencimento: '2026-12-02', valor: 39.9, principal_aberto: 0, situacao: 'cancelado', dias_atraso: 0, multa: 0, juros: 0, total_hoje: 0 },
      ],
    },
    {
      loja_id: 'loja-pnz', venda_id: v(4), tipo: 'dav', numero: 4988, data: '2026-11-10T18:22:00-03:00', total: 184.8, cancelada: false,
      produtos: [
        { descricao: 'Kit presente Smoke House', quantidade: 2, preco_unitario: 79.9, total: 159.8 },
        { descricao: 'Piteira de vidro Squadafum 6 mm', quantidade: 1, preco_unitario: 25, total: 25 },
      ],
      parcelas: [
        { titulo_id: t(8), loja_id: 'loja-pnz', parcela: 1, total_parcelas: 1, vencimento: '2026-12-10', valor: 184.8, principal_aberto: 184.8, situacao: 'aberto', dias_atraso: 0, multa: 0, juros: 0, total_hoje: 184.8 },
      ],
    },
  ],
  total_hoje: 703.56,
  agora: AGORA_EXEMPLO,
}

/** ficha_prazo do cliente: limite 1.000,00, em aberto 694,80 (todas as lojas), vencido 310,00, disponível 305,20. */
export const FICHA_PRAZO_EXEMPLO: FichaPrazo = {
  cliente_id: CLIENTE_ID, nome: 'Rafael Coelho Nunes', limite: 1000, em_aberto: 694.8, vencido: 310,
  bloqueado_prazo: false, bloqueado_vendas: false, bloqueado: false, disponivel: 305.2, situacao: 'em_atraso', agora: AGORA_EXEMPLO,
}

const TODAS: Parcela[] = EXTRATO_EXEMPLO.compras.flatMap((c) =>
  c.parcelas.map((p) => ({
    titulo_id: p.titulo_id, loja_id: p.loja_id, venda_id: c.venda_id, venda_numero: c.numero, venda_tipo: c.tipo, compra_em: c.data,
    parcela: p.parcela, total_parcelas: p.total_parcelas, vencimento: p.vencimento, dias_atraso: p.dias_atraso,
    valor: p.valor, pago: p.situacao === 'cancelado' ? 0 : p.valor - p.principal_aberto, multa: p.multa, juros: p.juros,
    total_hoje: p.total_hoje, situacao: p.situacao, venda_cancelada: c.cancelada,
  })),
).sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.parcela - b.parcela)

/** Resposta de parcelas_cliente para { p_filtro } (mesma regra do SQL). */
export function respostaParcelas(corpo: unknown): Parcela[] {
  const f = ((corpo ?? {}) as { p_filtro?: string }).p_filtro ?? 'aberto'
  return TODAS.filter((p) =>
    f === 'aberto' ? p.situacao === 'aberto' : f === 'vencidas' ? p.situacao === 'aberto' && p.dias_atraso > 0 : f === 'quitadas' ? p.situacao === 'quitado' : true,
  )
}

/** simular_baixa sem valor: total devido das parcelas marcadas (os números do banco no exemplo). */
export function respostaSimulacao(corpo: unknown) {
  const ids = ((corpo ?? {}) as { p_titulo_ids?: string[] }).p_titulo_ids ?? []
  const marcadas = TODAS.filter((p) => ids.includes(p.titulo_id) && p.situacao === 'aberto')
  const r2 = (n: number) => Math.round(n * 100) / 100
  const principal = r2(marcadas.reduce((s, p) => s + p.valor - p.pago, 0))
  const multa = r2(marcadas.reduce((s, p) => s + p.multa, 0))
  const juros = r2(marcadas.reduce((s, p) => s + p.juros, 0))
  const total = r2(principal + multa + juros)
  return { parcelas: [], valor_parcelas: principal, multa, juros, desconto: 0, total_devido: total, valor_pago: total, sobra: 0, desconto_sobra: 0, fica_em_aberto: 0 }
}

export const RECIBOS_EXEMPLO: ReciboLinha[] = [
  { recibo_id: 'r143', baixa_id: 'b143', numero: 143, criado_em: '2026-11-24T14:32:00-03:00', valor_pago: 300, formas: 'PIX + Dinheiro', parcelas: '3/3, 2/3', usuario: 'Lucas', desfeito: false, pode_desfazer: true, substitui_numero: 142, substituido_por_numero: null as unknown as number, loja_id: 'loja-pnz', substitui_recibo_id: 'r142', desfeito_em: null as unknown as string },
  { recibo_id: 'r142', baixa_id: 'b142', numero: 142, criado_em: '2026-11-24T14:05:00-03:00', valor_pago: 300, formas: 'Dinheiro', parcelas: '3/3, 2/3', usuario: 'Lucas', desfeito: true, pode_desfazer: false, substitui_numero: null as unknown as number, substituido_por_numero: 143, loja_id: 'loja-pnz', substitui_recibo_id: null as unknown as string, desfeito_em: '2026-11-24T14:28:00-03:00' },
  { recibo_id: 'r128', baixa_id: 'b128', numero: 128, criado_em: '2026-10-06T10:14:00-03:00', valor_pago: 200, formas: 'PIX', parcelas: '1/3', usuario: 'Carla', desfeito: false, pode_desfazer: false, substitui_numero: null as unknown as number, substituido_por_numero: null as unknown as number, loja_id: 'loja-pnz', substitui_recibo_id: null as unknown as string, desfeito_em: null as unknown as string },
  { recibo_id: 'r117', baixa_id: 'b117', numero: 117, criado_em: '2026-09-18T17:40:00-03:00', valor_pago: 110, formas: 'Débito', parcelas: '2/3', usuario: 'Carla', desfeito: false, pode_desfazer: false, substitui_numero: null as unknown as number, substituido_por_numero: null as unknown as number, loja_id: 'loja-pnz', substitui_recibo_id: null as unknown as string, desfeito_em: null as unknown as string },
  { recibo_id: 'r098', baixa_id: 'b098', numero: 98, criado_em: '2026-08-19T09:52:00-03:00', valor_pago: 110, formas: 'Dinheiro', parcelas: '1/3', usuario: 'Lucas', desfeito: false, pode_desfazer: false, substitui_numero: null as unknown as number, substituido_por_numero: null as unknown as number, loja_id: 'loja-pnz', substitui_recibo_id: null as unknown as string, desfeito_em: null as unknown as string },
]

export const AUTORIZADORES_EXEMPLO = [{ id: '00000000-0000-4000-8000-000000000901', nome: 'Lucas', perfil: 'Administrador' }]
